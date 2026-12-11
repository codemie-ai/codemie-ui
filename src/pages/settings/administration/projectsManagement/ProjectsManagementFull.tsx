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
//

import { FC, useMemo, useCallback, useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Cross18Svg from '@/assets/icons/cross.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import PlusFilledSvg from '@/assets/icons/plus-filled.svg?react'
import SearchIcon from '@/assets/icons/search.svg?react'
import ShareSvg from '@/assets/icons/share.svg?react'
import UserSvg from '@/assets/icons/user-outline.svg?react'
import ViewSvg from '@/assets/icons/view.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import Input from '@/components/form/Input'
import Select from '@/components/form/Select'
import InfoWarning from '@/components/InfoWarning'
import NavigationMore, { NavigationItem } from '@/components/NavigationMore/NavigationMore'
import Table from '@/components/Table'
import {
  ButtonSize,
  DECIMAL_PAGINATION_OPTIONS,
  ButtonType,
  FEATURE_FLAGS,
  InfoWarningType,
} from '@/constants'
import { PROJECTS_MANAGEMENT_MEMBERS } from '@/constants/routes'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useFeatureFlag, useBudgetManagementEnabled } from '@/hooks/useFeatureFlags'
import { useVueRouter } from '@/hooks/useVueRouter'
import BudgetSpendCell from '@/pages/settings/administration/components/BudgetSpendCell'
import NameLinkCell from '@/pages/settings/administration/components/NameLinkCell'
import ChangeOwnershipModal from '@/pages/settings/administration/components/projectsManagement/ChangeOwnershipModal'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { appInfoStore } from '@/store/appInfo'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import { BudgetCategoryFilter, BUDGET_CATEGORY_OPTIONS } from '@/types/entity/budget'
import { AiAttributionFilter, Project, ProjectCounters, ProjectType } from '@/types/entity/project'
import { ProjectDetail } from '@/types/entity/projectManagement'
import { ColumnDefinition, DefinitionTypes, SortState } from '@/types/table'
import { formatCurrency, formatSpend } from '@/utils/currency'
import { canFilterProjectsByCostCenter, canViewAiAttribution } from '@/utils/permissions'
import { getProjectDisplayName } from '@/utils/projectDisplayName'
import toaster from '@/utils/toaster'
import { displayValue } from '@/utils/utils'

import CostCenterFilter from './components/CostCenterFilter'
import { useProjectsFilters } from './hooks/useProjectsFilters'
import ProjectModal, { ProjectFormData } from './ProjectModal'
import ProjectResourceCounters from './ProjectResourceCounters'
import ResourceCounterBadge from './ResourceCounterBadge'
import { submitProjectForm } from './submitProjectForm'

const ERROR_MESSAGES = {
  DELETE_NO_COUNT_DATA: 'Cannot delete project: assignment count data unavailable',
}

const WARNING_MESSAGES = {
  DELETE_WITH_ASSIGNMENTS: 'This project has assigned entities. Deleting it may affect them.',
  DELETE_PERMANENT: 'This action cannot be undone. The project will be permanently removed.',
}

const FEATURE_FLAG_PROJECT_CREATION = 'features:userAbilityToCreateProject'
const FEATURE_FLAG_COST_CENTERS = 'features:costCenters'
const COST_CENTER_COLUMN_KEY = 'cost_center_name'
const BUDGETS_COLUMN_KEY = 'budgets'
const USERS_COLUMN_KEY = 'users'
const AI_ATTRIBUTION_COLUMN_KEY = 'cli_analytics_enabled'
const AI_ATTRIBUTION_NO_ACCESS_TOOLTIP = "You don't have access to this setting"

const aiAttributionFilterOptions = [
  { label: 'All projects', value: AiAttributionFilter.ALL },
  { label: 'AI Attribution enabled', value: AiAttributionFilter.ENABLED },
]

const budgetAssignmentFilterOptions = [
  { label: 'All projects', value: 'all' },
  { label: 'With assigned budgets', value: 'assigned' },
]

const budgetCategoryFilterOptions = [
  { label: 'All categories', value: 'all' },
  ...BUDGET_CATEGORY_OPTIONS,
]

const calculateTotalAssignments = (project: Project): number => {
  const c = project.counters
  if (!c) return 0
  return (
    c.assistants_count +
    c.workflows_count +
    c.integrations_count +
    c.datasources_count +
    c.skills_count
  )
}

// EPMCDME-14866: integrations no longer block deletion — the backend auto-deletes a
// project's integrations instead, so they're excluded from the blocking check below.
const BLOCKING_COUNTER_LABELS: Array<{ key: keyof ProjectCounters; label: string }> = [
  { key: 'assistants_count', label: 'assistants' },
  { key: 'workflows_count', label: 'workflows' },
  { key: 'datasources_count', label: 'datasources' },
  { key: 'skills_count', label: 'skills' },
]

const getBlockingResourceLabels = (project: Project): string[] => {
  const c = project.counters
  if (!c) return []
  return BLOCKING_COUNTER_LABELS.filter(({ key }) => c[key] > 0).map(({ label }) => label)
}

const joinWithAnd = (labels: string[]): string => {
  if (labels.length === 1) return labels[0]
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

const buildBlockingTooltip = (labels: string[]): string => {
  const noun = labels.length > 1 ? 'them' : 'it'
  return `This project has assigned ${joinWithAnd(
    labels
  )} and cannot be deleted. Remove ${noun} first.`
}

const columnDefinitions: ColumnDefinition[] = [
  {
    key: 'name',
    label: 'Name',
    type: DefinitionTypes.Custom,
    sortable: true,
    headClassNames: 'w-[15%]',
  },
  {
    key: COST_CENTER_COLUMN_KEY,
    label: 'Cost center',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[10%]',
  },
  {
    key: BUDGETS_COLUMN_KEY,
    label: 'Budgets',
    type: DefinitionTypes.Custom,
  },
  {
    key: AI_ATTRIBUTION_COLUMN_KEY,
    label: 'AI Attribution',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[8%]',
  },
  {
    key: 'created_at',
    label: 'Created',
    type: DefinitionTypes.Date,
    sortable: true,
    headClassNames: 'w-[10%]',
  },
  {
    key: 'assignments',
    label: 'Assignments',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[21%]',
    fullWidthInCard: true,
  },
  { key: USERS_COLUMN_KEY, label: 'Users', type: DefinitionTypes.Custom, headClassNames: 'w-28' },
  { key: 'actions', label: 'Actions', type: DefinitionTypes.Custom, headClassNames: 'w-[6%]' },
]

interface AiAttributionCellProps {
  value: boolean | undefined
}

// Same pattern as the other cells in this table: the global react-tooltip instance. The button is
// focusable and labelled so screen readers announce the explanation.
const AiAttributionNoAccess = () => (
  <button
    type="button"
    aria-label={`N/A. ${AI_ATTRIBUTION_NO_ACCESS_TOOLTIP}`}
    data-tooltip-id="react-tooltip"
    data-tooltip-content={AI_ATTRIBUTION_NO_ACCESS_TOOLTIP}
    className="text-text-quaternary rounded-sm focus-visible:outline"
  >
    N/A
  </button>
)

const AiAttributionCell = ({ value }: AiAttributionCellProps) => {
  // The key is omitted when the viewer has no access: never coerce undefined to "Disabled".
  if (value === undefined) return <AiAttributionNoAccess />
  return <span className="text-text-primary">{value ? 'Enabled' : 'Disabled'}</span>
}

const renderAiAttributionColumn = (item: Project) => (
  <AiAttributionCell value={item.cli_analytics_enabled} />
)

const ProjectNameCell = ({
  item,
  onOpenDetails,
}: {
  item: Project
  onOpenDetails: (name: string) => void
}) => (
  <span id={`project-name-${item.id}`}>
    <NameLinkCell onClick={() => onOpenDetails(item.name)}>
      {getProjectDisplayName(item)}
      {item.display_name?.trim() && (
        <span className="block text-xs text-text-quaternary">{item.name}</span>
      )}
    </NameLinkCell>
  </span>
)

const renderProjectNameColumn = (onOpenDetails: (name: string) => void) => (item: Project) =>
  <ProjectNameCell item={item} onOpenDetails={onOpenDetails} />

const UsersCell = ({
  item,
  buildUsersLink,
}: {
  item: Project
  buildUsersLink: (project: Project) => string
}) => (
  <ResourceCounterBadge
    icon={UserSvg}
    count={item.user_count}
    tooltip="Users"
    to={buildUsersLink(item)}
  />
)

const renderUsersColumn = (buildUsersLink: (project: Project) => string) => (item: Project) =>
  <UsersCell item={item} buildUsersLink={buildUsersLink} />

const ProjectsManagementFull: FC = () => {
  const router = useVueRouter()
  const { user: currentUser } = useSnapshot(userStore)
  const { idpManagedEnabled, isAppInfoLoaded } = useSnapshot(appInfoStore)
  const { projects, pagination, loading } = useSnapshot(projectsStore)
  const {
    search,
    budgetAssignmentFilter,
    budgetCategory,
    aiAttributionFilter,
    costCenterIds,
    setSearch,
    setBudgetAssignmentFilter,
    setBudgetCategory,
    setAiAttributionFilter,
    sort,
    setSort,
    setCostCenterIds,
  } = useProjectsFilters()
  const [showModal, setShowModal] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | ProjectDetail | null>(null)
  const [deletingProject, setDeletingProject] = useState<Project | null>(null)
  const [transferringProject, setTransferringProject] = useState<Project | null>(null)
  const skipPaginationReloadRef = useRef(false)

  const [isBudgetManagementEnabled] = useBudgetManagementEnabled()

  // Check if project creation feature is enabled
  const [isProjectCreationForNonAdminsEnabled, isConfigLoaded] = useFeatureFlag(
    FEATURE_FLAG_PROJECT_CREATION
  )
  const [isCostCentersEnabled] = useFeatureFlag(FEATURE_FLAG_COST_CENTERS)
  const canFilterByCostCenter = isCostCentersEnabled && canFilterProjectsByCostCenter(currentUser)
  const effectiveCostCenterIds = useMemo(
    () => (canFilterByCostCenter ? costCenterIds : []),
    [canFilterByCostCenter, costCenterIds]
  )
  const effectiveCostCenterIdsRef = useRef(effectiveCostCenterIds)
  useEffect(() => {
    effectiveCostCenterIdsRef.current = effectiveCostCenterIds
  }, [effectiveCostCenterIds])

  const [isAiAttributionFlagEnabled] = useFeatureFlag(FEATURE_FLAGS.CLI_ANALYTICS)
  // Column and filter are hidden for viewers who can see the setting on no project.
  const isAiAttributionEnabled = isAiAttributionFlagEnabled && canViewAiAttribution(currentUser)
  const effectiveAiAttributionOptions = useMemo(
    () =>
      isAiAttributionEnabled && aiAttributionFilter === AiAttributionFilter.ENABLED
        ? { cliAnalyticsEnabled: true }
        : undefined,
    [isAiAttributionEnabled, aiAttributionFilter]
  )
  const aiAttributionOptionsRef = useRef(effectiveAiAttributionOptions)
  useEffect(() => {
    aiAttributionOptionsRef.current = effectiveAiAttributionOptions
  }, [effectiveAiAttributionOptions])

  const budgetQueryParams = useMemo(
    () =>
      isBudgetManagementEnabled
        ? {
            includeBudgets: true,
            hasAssignedBudgets: budgetAssignmentFilter === 'assigned',
            budgetCategory: budgetCategory === 'all' ? null : budgetCategory,
          }
        : undefined,
    [isBudgetManagementEnabled, budgetAssignmentFilter, budgetCategory]
  )
  const budgetQueryParamsRef = useRef(budgetQueryParams)

  useEffect(() => {
    budgetQueryParamsRef.current = budgetQueryParams
  }, [budgetQueryParams])

  const effectiveColumnDefinitions = useMemo(
    () =>
      columnDefinitions
        .filter(
          (c) =>
            (isCostCentersEnabled || c.key !== COST_CENTER_COLUMN_KEY) &&
            (isBudgetManagementEnabled || c.key !== BUDGETS_COLUMN_KEY) &&
            (isAiAttributionEnabled || c.key !== AI_ATTRIBUTION_COLUMN_KEY)
        )
        // Budgets is the only column without a width. When it is hidden, a fixed-width Users
        // column would absorb all the spare table width, so Users takes a percentage instead.
        .map((c) =>
          !isBudgetManagementEnabled && c.key === USERS_COLUMN_KEY
            ? { ...c, headClassNames: 'w-[12%]' }
            : c
        ),
    [isCostCentersEnabled, isBudgetManagementEnabled, isAiAttributionEnabled]
  )

  const canManageProject = useCallback(
    (project: Project): boolean => {
      // Super Admin can manage all projects
      if (currentUser?.isAdmin) return true

      // Project Admin can manage their own projects
      return (
        currentUser?.applications?.includes(project.name) &&
        currentUser?.applicationsAdmin?.includes(project.name)
      )
    },
    [currentUser]
  )

  const loadProjects = useCallback(
    (
      page: number,
      perPage: number,
      nextSearch: string | undefined,
      nextSortKey: string | undefined,
      nextSortOrder: string | undefined,
      nextBudgetParams = budgetQueryParamsRef.current
    ) =>
      projectsStore.indexProjects(page, perPage, nextSearch, nextSortKey, nextSortOrder, false, {
        ...nextBudgetParams,
        costCenterIds: effectiveCostCenterIdsRef.current,
        ...aiAttributionOptionsRef.current,
      }),
    []
  )

  // Every server-side filter, sort and search change returns the list to the first page. Passing an
  // empty sort loads without one; omitting it keeps the current sort.
  const reloadFromFirstPage = useCallback(
    (nextSort?: SortState) => {
      const { sortKey, sortOrder } = nextSort ?? sort
      if (projectsStore.pagination.page !== 0) {
        skipPaginationReloadRef.current = true
        projectsStore.pagination.page = 0
      }
      loadProjects(0, pagination.perPage, search || undefined, sortKey, sortOrder).catch(
        (error) => {
          console.error('Failed to load projects:', error)
        }
      )
    },
    [loadProjects, pagination.perPage, search, sort.sortKey, sort.sortOrder]
  )

  const handleSort = useCallback(
    (key: string) => {
      let newOrder: 'asc' | 'desc' | undefined = 'asc'
      if (sort.sortKey === key) {
        newOrder = sort.sortOrder === 'asc' ? 'desc' : undefined
      }
      const newSort: SortState = { sortKey: newOrder ? key : undefined, sortOrder: newOrder }

      setSort(newSort)
      reloadFromFirstPage(newSort)
    },
    [reloadFromFirstPage, sort.sortKey, sort.sortOrder]
  )

  useEffect(() => {
    if (skipPaginationReloadRef.current) {
      skipPaginationReloadRef.current = false
      return
    }

    loadProjects(
      pagination.page,
      pagination.perPage,
      search || undefined,
      sort.sortKey,
      sort.sortOrder
    ).catch((error) => {
      console.error('Failed to load projects:', error)
    })
  }, [loadProjects, pagination.page, pagination.perPage])

  // One effect for all server-side filters: loadProjects reads each of them from refs, so the
  // effect only has to notice that one changed. Budget params turning on (false→true) counts as a
  // change and triggers one corrective refetch with them.
  const filtersKey = JSON.stringify([
    budgetQueryParams ?? null,
    effectiveCostCenterIds,
    effectiveAiAttributionOptions ?? null,
  ])
  const previousFiltersKeyRef = useRef(filtersKey)

  useEffect(() => {
    if (previousFiltersKeyRef.current === filtersKey) return
    previousFiltersKeyRef.current = filtersKey
    reloadFromFirstPage()
  }, [filtersKey, reloadFromFirstPage])

  useDebouncedApply(search, 500, () => {
    // Clear sort when search changes — backend ignores sort_by during search (relevance ordering),
    // so resetting the indicator keeps the UI consistent with what the server actually returns.
    setSort({})
    reloadFromFirstPage({})
  })

  const handleAddProject = useCallback(() => {
    setEditingProject(null)
    setShowModal(true)
  }, [])

  const handleEditProject = useCallback(async (project: Project) => {
    try {
      // The list row omits fields the detail endpoint carries (e.g. enforce_member_spend_limits),
      // so reload the project before showing the popup to avoid displaying a stale toggle state.
      const fullProject = await projectsStore.getProject(project.name)
      setEditingProject(fullProject)
    } catch (error) {
      console.error('Failed to load project details for edit:', error)
      setEditingProject(project)
    }
    setShowModal(true)
  }, [])

  const handleDeleteProject = useCallback((project: Project) => {
    setDeletingProject(project)
  }, [])

  const handleChangeOwnership = useCallback((project: Project) => {
    setTransferringProject(project)
  }, [])

  const handleOpenProjectDetails = useCallback(
    (projectName: string) => {
      router.push({
        name: 'projects-management-detail',
        params: { projectName },
      })
    },
    [router]
  )

  const refreshProjects = useCallback(() => {
    loadProjects(
      pagination.page,
      pagination.perPage,
      search || undefined,
      sort.sortKey,
      sort.sortOrder
    ).catch((error) => {
      console.error('Failed to refresh projects:', error)
    })
  }, [loadProjects, pagination.page, pagination.perPage, search, sort.sortKey, sort.sortOrder])

  const handleModalClose = useCallback(() => {
    setShowModal(false)
    setEditingProject(null)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!deletingProject) return

    try {
      await projectsStore.deleteProject(deletingProject.id)
      toaster.info('Project deleted successfully')
      setDeletingProject(null)
    } catch (error: any) {
      console.error('Failed to delete project:', error)
      toaster.error(error?.message || 'Failed to delete project')
    }
  }, [deletingProject])

  const handleModalSubmit = useCallback(
    async (data: ProjectFormData): Promise<boolean | void> => {
      const outcome = await submitProjectForm(editingProject, data)
      if (outcome.status === 'partial') {
        setEditingProject(outcome.savedProject)
        refreshProjects()
      }
      if (outcome.status !== 'saved') return false
      handleModalClose()
      refreshProjects()
      return true
    },
    [editingProject, handleModalClose, refreshProjects]
  )

  const handleConfirmOwnershipTransfer = useCallback(
    async (newOwnerId: string, newOwnerName: string) => {
      if (!transferringProject) return

      await projectsStore.transferOwnership(transferringProject.id, newOwnerId)
      toaster.info(
        newOwnerName
          ? `Ownership transferred to ${newOwnerName}`
          : 'Ownership transferred successfully'
      )
      setTransferringProject(null)
      refreshProjects()
    },
    [transferringProject, refreshProjects]
  )

  // Writes the requested page/perPage and stops there: the pagination effect below is the only
  // thing that fetches. Fetching here as well duplicated every page change, because
  // indexProjects writes the responded page back into the store, which re-ran that effect with
  // the identical arguments. Writing state also makes re-clicking the current page a no-op.
  const handlePageChange = useCallback((page: number, newPerPage?: number) => {
    if (newPerPage !== undefined) projectsStore.pagination.perPage = newPerPage
    projectsStore.pagination.page = page
  }, [])

  const buildUsersLink = useCallback(
    (project: Project): string => {
      if (project.project_type === ProjectType.PERSONAL) return ''

      const { path, searchParamsString } = router.resolve({
        name: PROJECTS_MANAGEMENT_MEMBERS,
        params: { projectName: project.name },
      })
      return searchParamsString ? `${path}?${searchParamsString}` : path
    },
    [router]
  )

  const customRenderColumns = useMemo(
    () => ({
      name: renderProjectNameColumn(handleOpenProjectDetails),
      [COST_CENTER_COLUMN_KEY]: (item: Project) => (
        <span className="text-text-primary break-all">{displayValue(item.cost_center_name)}</span>
      ),
      [BUDGETS_COLUMN_KEY]: (item: Project) => (
        <BudgetSpendCell
          items={(item.budgets ?? []).map((budget) => ({
            key: budget.budget_id,
            category: budget.budget_category,
            max_budget: budget.max_budget,
            current_spending: budget.current_spending,
            tooltip: `Spend: ${formatSpend(budget.current_spending)} · Soft: ${formatCurrency(
              budget.soft_budget
            )} · Duration: ${budget.budget_duration} · Sync: ${
              budget.provider_sync_status ?? '-'
            } · Members: ${budget.member_count} · Allocated total: ${formatCurrency(
              budget.allocated_member_budget_total
            )}`,
          }))}
        />
      ),
      [AI_ATTRIBUTION_COLUMN_KEY]: renderAiAttributionColumn,
      assignments: (item: Project) => <ProjectResourceCounters project={item} />,
      users: renderUsersColumn(buildUsersLink),
      actions: (item: Project) => {
        const isPersonal = item.project_type === ProjectType.PERSONAL
        const canManage = canManageProject(item)

        const menuItems: NavigationItem[] = []

        menuItems.push({
          title: 'View',
          icon: <ViewSvg className="w-[18px] h-[18px]" />,
          onClick: () => handleOpenProjectDetails(item.name),
        })

        if (canManage) {
          menuItems.push({
            title: 'Edit',
            icon: <EditSvg />,
            onClick: () => handleEditProject(item),
          })

          if (!isPersonal && isAppInfoLoaded && !idpManagedEnabled) {
            menuItems.push({
              title: 'Change ownership',
              icon: <ShareSvg />,
              onClick: () => handleChangeOwnership(item),
            })
          }

          // Until v1/info has loaded idpManagedEnabled is only its default (false): keep Delete hidden
          if (!isPersonal && isAppInfoLoaded && !idpManagedEnabled) {
            const hasCountData = item.counters !== undefined
            const blockingLabels = getBlockingResourceLabels(item)
            const shouldDisableDelete = !hasCountData || blockingLabels.length > 0

            let deleteTooltip: string | undefined
            if (!hasCountData) {
              deleteTooltip = ERROR_MESSAGES.DELETE_NO_COUNT_DATA
            } else if (blockingLabels.length > 0) {
              deleteTooltip = buildBlockingTooltip(blockingLabels)
            }

            menuItems.push({
              title: 'Delete',
              icon: <DeleteSvg />,
              onClick: () => handleDeleteProject(item),
              disabled: shouldDisableDelete,
              tooltip: deleteTooltip,
            })
          }
        }

        return (
          <div className="flex justify-end">
            <NavigationMore
              hideOnClickInside={true}
              items={menuItems}
              contextId={`project-name-${item.id}`}
            />
          </div>
        )
      },
    }),
    [
      handleEditProject,
      handleDeleteProject,
      handleChangeOwnership,
      handleOpenProjectDetails,
      canManageProject,
      buildUsersLink,
      idpManagedEnabled,
      isAppInfoLoaded,
    ]
  )

  const renderHeaderActions = useMemo(() => {
    if (!isConfigLoaded) return null
    if (!isProjectCreationForNonAdminsEnabled && !currentUser?.isAdmin) return null
    if (idpManagedEnabled || !isAppInfoLoaded) return null

    return (
      <Button onClick={handleAddProject} size={ButtonSize.MEDIUM}>
        <PlusFilledSvg />
        Create
      </Button>
    )
  }, [
    handleAddProject,
    isProjectCreationForNonAdminsEnabled,
    isConfigLoaded,
    currentUser?.isAdmin,
    idpManagedEnabled,
    isAppInfoLoaded,
  ])

  const renderContent = () => {
    return (
      <div className="flex flex-col h-full pt-4">
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <div className="w-48 max-sm:w-full">
            <Input
              label="Search"
              placeholder="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
              className="w-full"
            />
          </div>
          {search && (
            <div className="flex items-end">
              <Button onClick={() => setSearch('')} variant="tertiary" className="gap-[5px] h-9">
                <Cross18Svg className="w-3.5 h-3.5" /> Clear All
              </Button>
            </div>
          )}
          {isBudgetManagementEnabled && (
            <>
              <div className="w-48 max-sm:w-full">
                <Select
                  id="budget-assignment-filter"
                  name="budget-assignment-filter"
                  label="Budgets"
                  value={budgetAssignmentFilter}
                  onChangeValue={(value) => setBudgetAssignmentFilter(value ?? 'all')}
                  options={budgetAssignmentFilterOptions}
                  appendTo={document.body}
                />
              </div>
              <div className="w-48 max-sm:w-full">
                <Select
                  id="budget-category-filter"
                  name="budget-category-filter"
                  label="Budget category"
                  value={budgetCategory}
                  onChangeValue={(value) =>
                    setBudgetCategory((value ?? 'all') as BudgetCategoryFilter)
                  }
                  options={budgetCategoryFilterOptions}
                  appendTo={document.body}
                />
              </div>
            </>
          )}
          {isAiAttributionEnabled && (
            <div className="w-48 max-sm:w-full">
              <Select
                id="ai-attribution-filter"
                name="ai-attribution-filter"
                label="AI Attribution"
                value={aiAttributionFilter}
                onChangeValue={(value) => setAiAttributionFilter(value ?? AiAttributionFilter.ALL)}
                options={aiAttributionFilterOptions}
                appendTo={document.body}
              />
            </div>
          )}
          {canFilterByCostCenter && (
            <div className="w-48 max-sm:w-full">
              <CostCenterFilter value={costCenterIds} onChange={setCostCenterIds} />
            </div>
          )}
        </div>
        <Table
          items={projects || []}
          columnDefinitions={effectiveColumnDefinitions}
          customRenderColumns={customRenderColumns}
          loading={loading}
          sort={sort}
          onSort={handleSort}
          pagination={{
            page: pagination.page,
            totalPages: pagination.totalPages,
            perPage: pagination.perPage,
          }}
          onPaginationChange={handlePageChange}
          perPageOptions={DECIMAL_PAGINATION_OPTIONS}
          tableClassName="table-fixed"
        />

        <ProjectModal
          visible={showModal}
          project={editingProject}
          onHide={handleModalClose}
          onSubmit={handleModalSubmit}
        />

        <ConfirmationModal
          visible={!!deletingProject}
          onCancel={() => setDeletingProject(null)}
          header="Delete Project?"
          message={`Are you sure you want to delete "${deletingProject?.name}"?`}
          confirmText="Delete"
          confirmButtonType={ButtonType.DELETE}
          confirmButtonIcon={<Cross18Svg className="w-4 mr-px" />}
          onConfirm={confirmDelete}
        >
          {deletingProject && calculateTotalAssignments(deletingProject) > 0 ? (
            <InfoWarning
              type={InfoWarningType.WARNING}
              message={WARNING_MESSAGES.DELETE_WITH_ASSIGNMENTS}
              className="mt-4"
            />
          ) : (
            <InfoWarning
              type={InfoWarningType.INFO}
              message={WARNING_MESSAGES.DELETE_PERMANENT}
              className="mt-4"
            />
          )}
        </ConfirmationModal>

        <ChangeOwnershipModal
          visible={!!transferringProject}
          currentOwnerId={transferringProject?.created_by}
          onHide={() => setTransferringProject(null)}
          onSubmit={handleConfirmOwnershipTransfer}
        />
      </div>
    )
  }

  return (
    <SettingsLayout
      contentTitle="Projects management"
      content={renderContent()}
      rightContent={renderHeaderActions}
    />
  )
}

export default ProjectsManagementFull
