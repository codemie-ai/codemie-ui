// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import Spinner from '@/components/Spinner'
import { ButtonSize } from '@/constants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { PROJECTS_MANAGEMENT_DETAIL } from '@/constants/routes'
import {
  useFeatureFlag,
  useBudgetManagementEnabled,
  useProjectChargebackEnabled,
} from '@/hooks/useFeatureFlags'
import { useVueRouter } from '@/hooks/useVueRouter'
import ProjectModal, {
  ProjectFormData,
} from '@/pages/settings/administration/projectsManagement/ProjectModal'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { projectBudgetsStore } from '@/store/projectBudgets'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { projectsStore } from '@/store/projects'
import { saveProjectWithCodeMinions } from '@/store/saveProjectWithCodeMinions'
import { userStore } from '@/store/user'
import { ProjectType } from '@/types/entity/project'
import { ProjectBudget } from '@/types/entity/projectBudget'
import { ProjectDetail } from '@/types/entity/projectManagement'
import { getProjectDisplayName } from '@/utils/projectDisplayName'
import toaster from '@/utils/toaster'
import { cn } from '@/utils/utils'

import ProjectAuditSection from './projectsManagement/ProjectAuditSection'
import ProjectBudgetsSection, {
  ProjectBudgetsAccess,
} from './projectsManagement/ProjectBudgetsSection'
import ProjectDetailsNavigation, {
  getProjectDetailsTab,
  ProjectDetailsTab,
} from './projectsManagement/ProjectDetailsNavigation'
import ProjectIntegrationsSection from './projectsManagement/ProjectIntegrationsSection'
import ProjectMembersManager from './projectsManagement/ProjectMembersManager'
import ProjectModelsSection from './projectsManagement/ProjectModelsSection'
import ProjectOverviewSection from './projectsManagement/ProjectOverviewSection'
import { goBackProjectDetails } from './utils/goBackAdministration'

/** Tabs a viewer can open; each section enforces its own finer-grained actions. */
const getVisibleTabs = ({
  isPersonalProject,
  canManageProject,
  canViewBudgets,
  isModelsConfigEnabled,
  canViewAudit,
}: {
  isPersonalProject: boolean
  canManageProject: boolean
  canViewBudgets: boolean
  isModelsConfigEnabled: boolean
  canViewAudit: boolean
}): ProjectDetailsTab[] => [
  ProjectDetailsTab.Overview,
  ...(isPersonalProject ? [] : [ProjectDetailsTab.Members]),
  ...(canManageProject && isModelsConfigEnabled ? [ProjectDetailsTab.Models] : []),
  ...(canViewBudgets ? [ProjectDetailsTab.Budgets] : []),
  ...(canManageProject ? [ProjectDetailsTab.Integrations] : []),
  ...(canViewAudit ? [ProjectDetailsTab.Audit] : []),
]

const resolveBudgetsAccess = ({
  isMaintainer,
  isAdmin,
  isProjectAdmin,
}: {
  isMaintainer: boolean
  isAdmin: boolean
  isProjectAdmin: boolean
}): ProjectBudgetsAccess => {
  if (isMaintainer) return 'full'
  if (isAdmin || isProjectAdmin) return 'distribution'
  return 'view'
}

const ProjectDetailsPage = () => {
  const router = useVueRouter()
  const { user: currentUser } = useSnapshot(userStore)
  const projectName = router.params.projectName as string
  const activeTab = getProjectDetailsTab(router.name)
  const [isCostCentersEnabled] = useFeatureFlag(FEATURE_FLAGS.COST_CENTERS)
  const [isChargebackFeatureEnabled] = useProjectChargebackEnabled()
  const [isBudgetManagementEnabled] = useBudgetManagementEnabled()
  const [isModelsConfigEnabled] = useFeatureFlag(FEATURE_FLAGS.PROJECT_MODEL_OVERRIDE)
  const [isUserModelOverrideEnabled] = useFeatureFlag(FEATURE_FLAGS.USER_MODEL_OVERRIDE)
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [isEditPopupVisible, setIsEditPopupVisible] = useState(false)
  const [budgets, setBudgets] = useState<ProjectBudget[]>([])
  // 'ready' only after a successful budget load in the current Members visit: `budgets` can still
  // hold the previous visit's list while the reload is in flight.
  const [budgetStatus, setBudgetStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const budgetsRequestId = useRef(0)
  // Bumped after each successful save so the mounted Audit tab reloads its events.
  const [auditRefreshKey, setAuditRefreshKey] = useState(0)

  const isPersonalProject = project?.project_type === ProjectType.PERSONAL
  const isAdmin = currentUser?.isAdmin ?? false
  const isMaintainer = currentUser?.isMaintainer ?? false
  const isAuditor = currentUser?.isAuditor ?? false
  const isProjectAdmin = currentUser?.applicationsAdmin?.includes(project?.name ?? '') ?? false
  const canManageProject = !isPersonalProject && (isAdmin || isProjectAdmin)
  const canViewBudgets =
    isBudgetManagementEnabled &&
    !isPersonalProject &&
    (isAdmin || isMaintainer || isAuditor || isProjectAdmin)
  const canViewAudit =
    !isPersonalProject &&
    !!project?.project_instance_id &&
    (isAdmin || isMaintainer || isProjectAdmin)
  // Maintainers get full budget control; admins and project admins keep the reduced
  // "distribution" capability (redistribute an existing budget's member split, EPMCDME-13962)
  // instead of losing budget management entirely — resolveBudgetsAccess is the single source
  // for this tier, used identically on Overview and the Budgets tab.
  const budgetsAccess: ProjectBudgetsAccess = isBudgetManagementEnabled
    ? resolveBudgetsAccess({ isMaintainer, isAdmin, isProjectAdmin })
    : 'view'
  const visibleTabs = getVisibleTabs({
    isPersonalProject,
    canManageProject,
    canViewBudgets,
    isModelsConfigEnabled,
    canViewAudit,
  })
  const canOpenActiveTab = visibleTabs.includes(activeTab)

  // `guard` is only set by the mount/projectName-change effect below, so a manual refresh call
  // (e.g. after saving the project or a members/budgets change) always applies its result.
  const loadProject = useCallback(
    async (guard?: { cancelled: boolean }) => {
      setLoading(true)
      try {
        const data = await projectsStore.getProject(projectName, true)
        if (!guard?.cancelled) setProject(data)
      } catch (error) {
        console.error('Failed to load project:', error)
        if (!guard?.cancelled) setProject(null)
      } finally {
        if (!guard?.cancelled) setLoading(false)
      }
    },
    [projectName]
  )

  useEffect(() => {
    const guard = { cancelled: false }
    // Route changed to another project: drop stale data so the initial-load spinner shows.
    setProject(null)
    loadProject(guard)
    return () => {
      guard.cancelled = true
    }
  }, [loadProject])

  const loadBudgets = useCallback(async () => {
    budgetsRequestId.current += 1
    const requestId = budgetsRequestId.current
    // Every load, in-place refreshes included, hides the item until it succeeds; `budgets` keeps
    // the old list meanwhile for the budget column.
    setBudgetStatus('loading')
    try {
      const list = await projectBudgetsStore.listProjectBudgets({ projectName })
      if (requestId !== budgetsRequestId.current) return
      setBudgets(list)
      setBudgetStatus('ready')
    } catch (error) {
      console.error('Failed to load project budgets for members:', error)
      if (requestId === budgetsRequestId.current) setBudgetStatus('error')
    }
  }, [projectName])

  useEffect(() => {
    if (activeTab === ProjectDetailsTab.Members && canViewBudgets && projectName) {
      loadBudgets()
    }
    // Leaving the Members visit drops its status and any response still in flight
    return () => {
      budgetsRequestId.current += 1
      setBudgetStatus('loading')
    }
  }, [activeTab, canViewBudgets, projectName, loadBudgets])

  const handleBack = useCallback(() => {
    goBackProjectDetails()
  }, [])

  const handleCostCenterOpen = useCallback(() => {
    if (!project?.cost_center_id) return

    router.push({
      name: 'cost-centers-management-detail',
      params: { costCenterId: project.cost_center_id },
    })
  }, [project?.cost_center_id, router])

  const handleSaveProject = async (payload: ProjectFormData): Promise<boolean | void> => {
    if (!project) return false

    try {
      const { ok, savedProject: updatedProject } = await saveProjectWithCodeMinions(
        project.name,
        payload
      )
      if (!ok) {
        // Saved under the new name: the modal stays open and a retry targets that name
        setProject((current) => current && { ...current, name: updatedProject.name })
        return false
      }
      toaster.info(`Project ${updatedProject.name} updated successfully`)
      setAuditRefreshKey((key) => key + 1)
      setIsEditPopupVisible(false)

      projectDisplayNamesStore.invalidate(project.name)
      projectDisplayNamesStore.invalidate(updatedProject.name)
      await userStore.getCurrentUser()

      if (updatedProject.name !== project.name) {
        router.push({
          name: PROJECTS_MANAGEMENT_DETAIL,
          params: { projectName: updatedProject.name },
        })
      } else {
        await loadProject().catch((error) => console.error('Failed to reload project', error))
      }
      return true
    } catch (error: any) {
      const errorMessage =
        error?.parsedError?.message || error?.message || 'Failed to update project'
      toaster.error(errorMessage)
      throw error
    }
  }

  // Spinner only on initial load; background refreshes keep sections (and their state) mounted.
  if (loading && !project) {
    return (
      <SettingsLayout
        contentTitle="Project details"
        onBack={handleBack}
        content={
          <div className="flex justify-center items-center h-64">
            <Spinner />
          </div>
        }
      />
    )
  }

  if (!project) {
    return (
      <SettingsLayout
        contentTitle="Project details"
        onBack={handleBack}
        content={<div className="pt-6 text-text-quaternary">Project not found</div>}
      />
    )
  }

  const isMembersView = activeTab === ProjectDetailsTab.Members && canOpenActiveTab
  const isAuditView = activeTab === ProjectDetailsTab.Audit && canOpenActiveTab

  const tabContent = (
    <>
      <ProjectDetailsNavigation
        projectName={project.name}
        activeTab={activeTab}
        visibleTabs={visibleTabs}
      />
      {activeTab === ProjectDetailsTab.Overview && (
        <ProjectOverviewSection
          project={project}
          onCostCenterOpen={handleCostCenterOpen}
          budgetsAccess={budgetsAccess}
          isChargebackFeatureEnabled={isChargebackFeatureEnabled}
          costCentersEnabled={isCostCentersEnabled}
          canViewBudgets={canViewBudgets}
          spendingRows={canViewBudgets ? project.spending_widget?.data?.rows : undefined}
          onProjectChanged={loadProject}
        />
      )}
      {activeTab === ProjectDetailsTab.Models && canOpenActiveTab && (
        <ProjectModelsSection projectName={project.name} />
      )}
      {activeTab === ProjectDetailsTab.Integrations && canOpenActiveTab && (
        <ProjectIntegrationsSection projectName={project.name} />
      )}
      {isMembersView && (
        <div className="flex min-h-0 flex-1 flex-col pt-5 pb-8">
          <ProjectMembersManager
            project={project}
            onMembersChanged={loadProject}
            budgets={isMaintainer || isProjectAdmin ? budgets : undefined}
            hasAssignedBudget={budgetStatus === 'ready' && budgets.length > 0}
            onBudgetsChanged={isMaintainer || isProjectAdmin ? loadBudgets : undefined}
            isUserModelOverrideEnabled={isUserModelOverrideEnabled}
          />
        </div>
      )}
      {activeTab === ProjectDetailsTab.Budgets && canOpenActiveTab && (
        <div className="pt-5 pb-8">
          <ProjectBudgetsSection
            projectName={project.name}
            project={project}
            access={budgetsAccess}
            onProjectChanged={loadProject}
            spendingRows={project.spending_widget?.data?.rows}
            onBudgetsChanged={isMaintainer || isProjectAdmin ? setBudgets : undefined}
            spending={project.spending}
          />
        </div>
      )}
      {activeTab === ProjectDetailsTab.Audit && canOpenActiveTab && project.project_instance_id && (
        // Fill the remaining height so only the audit table rows scroll, not the page.
        <div className="flex min-h-0 flex-1 flex-col">
          <ProjectAuditSection
            projectInstanceId={project.project_instance_id}
            refreshKey={auditRefreshKey}
          />
        </div>
      )}
      {!canOpenActiveTab && (
        <div className="pt-6 text-sm text-text-quaternary">
          {isPersonalProject
            ? 'This section is not available for personal projects.'
            : 'You do not have access to this section.'}
        </div>
      )}
    </>
  )

  return (
    <>
      <SettingsLayout
        contentTitle={getProjectDisplayName(project)}
        onBack={handleBack}
        rightContent={
          <div className="flex gap-2">
            {canManageProject && (
              <Button size={ButtonSize.MEDIUM} onClick={() => setIsEditPopupVisible(true)}>
                Edit Project
              </Button>
            )}
          </div>
        }
        content={
          <div className={cn((isMembersView || isAuditView) && 'flex h-full flex-col')}>
            {tabContent}
          </div>
        }
      />

      <ProjectModal
        visible={isEditPopupVisible}
        project={project}
        onHide={() => setIsEditPopupVisible(false)}
        onSubmit={handleSaveProject}
      />
    </>
  )
}

export default ProjectDetailsPage
