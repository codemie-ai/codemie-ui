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

import { FC, useMemo, useState, useCallback } from 'react'

import IconChevronDown from '@/assets/icons/chevron-down.svg?react'
import ConfigureSvg from '@/assets/icons/configure.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import AnalyticsSvg from '@/assets/icons/diagram-duotone.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import NavigationMore from '@/components/NavigationMore'
import BulkActions from '@/components/Table/BulkActions'
import { projectBudgetsStore } from '@/store/projectBudgets'
import { projectsStore } from '@/store/projects'
import { BudgetCategory } from '@/types/entity/budget'
import {
  BulkMemberOverrideClearItem,
  BulkMemberOverrideItem,
  BulkMemberOverrideResult,
  ProjectBudget,
  ProjectBudgetMemberAllocation,
} from '@/types/entity/projectBudget'
import { UserListItem } from '@/types/entity/user'
import toaster from '@/utils/toaster'

import BulkBudgetOverrideModal from './BulkBudgetOverrideModal'
import ChangeProjectRolePopup from './ChangeProjectRolePopup'
import UnassignFromProjectConfirmationPopup from './UnassignFromProjectConfirmationPopup'

type ActivePopup = 'changeRole' | 'unassign' | 'overrideBudgets'

interface ProjectMembersBulkActionsProps {
  projectName: string
  selectedUsers: UserListItem[]
  currentUserId: string | undefined
  canManageProject: boolean
  isProjectAdmin: boolean
  canManageBudgets: boolean
  // Roles and membership are controlled by the identity provider: hide Change Role and Unassign
  membershipLocked?: boolean
  canSetDefaultProject?: boolean
  onClearSelection: () => void
  refresh: () => void
  onSuccess?: () => void
  onBudgetsChanged?: () => void | Promise<void>
  onOverrideModels: () => void
  isUserModelOverrideEnabled?: boolean
  /** Prebuilt Analytics link for the selection; omitted when analytics are unavailable. */
  analyticsHref?: string
  analyticsDisabled?: boolean
  /** Reason shown next to the item (info icon + tooltip) when analytics are unavailable. */
  analyticsInfoTooltip?: string
  budgets: ProjectBudget[]
  budgetAllocationLookup: Record<
    string,
    Record<BudgetCategory, ProjectBudgetMemberAllocation>
  > | null
}

const ProjectMembersBulkActions: FC<ProjectMembersBulkActionsProps> = ({
  projectName,
  selectedUsers,
  currentUserId,
  canManageProject,
  isProjectAdmin,
  canManageBudgets,
  membershipLocked = false,
  canSetDefaultProject = false,
  onClearSelection,
  refresh,
  onSuccess,
  onBudgetsChanged,
  onOverrideModels,
  isUserModelOverrideEnabled = false,
  analyticsHref,
  analyticsDisabled = false,
  analyticsInfoTooltip,
  budgets,
  budgetAllocationLookup,
}) => {
  const [activePopup, setActivePopup] = useState<ActivePopup | null>(null)

  const validateBulkAction = useCallback(
    (action: ActivePopup): boolean => {
      if (!canManageProject || (action === 'overrideBudgets' && !canManageBudgets)) {
        toaster.error('You do not have permission to perform this action')
        return false
      }

      if (
        isProjectAdmin &&
        selectedUsers.some((user) => user.id === currentUserId) &&
        action === 'changeRole'
      ) {
        toaster.error('Project admins cannot modify their own role')
        return false
      }
      return true
    },
    [canManageProject, canManageBudgets, isProjectAdmin, currentUserId, selectedUsers]
  )

  const openPopup = useCallback(
    (popup: ActivePopup) => {
      if (validateBulkAction(popup)) {
        setActivePopup(popup)
      }
    },
    [validateBulkAction]
  )

  const closePopup = useCallback(
    (shouldRefresh?: boolean) => {
      if (shouldRefresh) {
        refresh()
        onClearSelection()
        onSuccess?.()
      }
      setActivePopup(null)
    },
    [refresh, onClearSelection, onSuccess]
  )

  const finishBudgetAction = useCallback(async () => {
    try {
      await onBudgetsChanged?.()
    } catch {
      // Toaster already shown by the store; the bulk action itself succeeded
    } finally {
      closePopup(true)
    }
  }, [onBudgetsChanged, closePopup])

  const handleSetDefaultProject = useCallback(async () => {
    try {
      await projectsStore.bulkSetDefaultProject(
        projectName,
        selectedUsers.map((user) => user.id)
      )
      closePopup(true)
    } catch {
      // The store already showed the failure toast
    }
  }, [projectName, selectedUsers, closePopup])

  const bulkActionItems = useMemo(
    () => [
      ...(analyticsHref
        ? [
            {
              title: 'View analytics',
              icon: <AnalyticsSvg className="icon" />,
              href: analyticsHref,
              disabled: analyticsDisabled,
              infoTooltip: analyticsInfoTooltip,
            },
          ]
        : []),
      ...(membershipLocked
        ? []
        : [
            {
              title: 'Change Role',
              icon: <EditSvg className="icon" />,
              onClick: () => openPopup('changeRole'),
            },
          ]),
      ...(canManageBudgets
        ? [
            {
              title: 'Override budgets',
              icon: <ConfigureSvg className="icon" />,
              onClick: () => openPopup('overrideBudgets'),
            },
          ]
        : []),
      ...(isUserModelOverrideEnabled
        ? [
            {
              title: 'Override models',
              icon: <ConfigureSvg className="icon" />,
              onClick: onOverrideModels,
            },
          ]
        : []),
      ...(canSetDefaultProject
        ? [
            {
              title: 'Set project budget as default',
              icon: <ConfigureSvg className="icon" />,
              onClick: handleSetDefaultProject,
            },
          ]
        : []),
      ...(membershipLocked
        ? []
        : [
            { title: 'bulk-actions-divider', divider: true as const },
            {
              title: 'Unassign from Project',
              icon: <DeleteSvg className="icon" />,
              onClick: () => openPopup('unassign'),
            },
          ]),
    ],
    [
      analyticsHref,
      analyticsDisabled,
      analyticsInfoTooltip,
      canManageBudgets,
      canSetDefaultProject,
      handleSetDefaultProject,
      isUserModelOverrideEnabled,
      membershipLocked,
      onOverrideModels,
      openPopup,
    ]
  )

  if (!canManageProject || selectedUsers.length === 0 || bulkActionItems.length === 0) {
    return null
  }

  return (
    <>
      <BulkActions selected={selectedUsers.length} onUnselect={onClearSelection}>
        <NavigationMore
          renderInRoot
          hideOnClickInside
          menuClassName="!min-w-[240px]"
          customIcon={
            <span className="flex items-center gap-2 whitespace-nowrap">
              Bulk Actions
              <IconChevronDown className="size-4" />
            </span>
          }
          buttonClassName="!m-0 flex h-7 items-center justify-center gap-1.5 rounded-lg border button bg-button-primary-bg px-2 py-0.5 text-xs font-semibold leading-6 tracking-tight text-text-accent transition-colors whitespace-nowrap hover:bg-button-primary-bg-hover"
          items={bulkActionItems}
        />
      </BulkActions>

      <ChangeProjectRolePopup
        projectName={projectName}
        selectedUsers={selectedUsers}
        isOpen={activePopup === 'changeRole'}
        onClose={() => closePopup()}
        onSave={() => closePopup(true)}
      />

      <UnassignFromProjectConfirmationPopup
        projectName={projectName}
        selectedUsers={selectedUsers}
        isOpen={activePopup === 'unassign'}
        onClose={() => closePopup()}
        onSave={() => closePopup(true)}
      />

      {canManageBudgets && (
        <BulkBudgetOverrideModal
          visible={activePopup === 'overrideBudgets'}
          users={selectedUsers}
          budgets={budgets}
          budgetAllocationLookup={budgetAllocationLookup}
          onHide={() => closePopup()}
          onSubmit={async (updates) => {
            const failedUserIds = new Set<string>()
            const removals: BulkMemberOverrideClearItem[] = []
            const overrides: BulkMemberOverrideItem[] = []
            updates.forEach((update) => {
              if (update.removeOverride) {
                removals.push({ budget_id: update.budgetId, user_id: update.userId })
              } else {
                overrides.push({
                  budget_id: update.budgetId,
                  user_id: update.userId,
                  ...update.payload,
                })
              }
            })
            const markFailedResults = (results: BulkMemberOverrideResult[]) =>
              results
                .filter((r) => r.status === 'failed')
                .forEach((r) => failedUserIds.add(r.user_id))
            const clearRemovals = async () => {
              if (!removals.length) return
              try {
                const { results } = await projectBudgetsStore.bulkClearMemberOverrides(removals)
                markFailedResults(results)
              } catch (error: any) {
                const completed: BulkMemberOverrideResult[] = error?.completedResults ?? []
                markFailedResults(completed)
                removals
                  .slice(completed.length)
                  .forEach(({ user_id }) => failedUserIds.add(user_id))
              }
            }
            const setOverrides = async () => {
              if (!overrides.length) return
              try {
                const { results } = await projectBudgetsStore.bulkOverrideMemberAllocations(
                  overrides
                )
                results
                  .filter((r) => r.status === 'failed')
                  .forEach((r) => failedUserIds.add(r.user_id))
              } catch {
                overrides.forEach(({ user_id }) => failedUserIds.add(user_id))
              }
            }
            const removalBudgetIds = new Set(removals.map(({ budget_id }) => budget_id))
            if (overrides.some(({ budget_id }) => removalBudgetIds.has(budget_id))) {
              await clearRemovals()
              await setOverrides()
            } else {
              await Promise.all([clearRemovals(), setOverrides()])
            }
            const failedUsers = selectedUsers.filter((user) => failedUserIds.has(user.id))
            const succeededUsers = selectedUsers.filter((user) => !failedUserIds.has(user.id))
            const failedNames = failedUsers.map((user) => user.name || user.email).join(', ')
            if (!failedUsers.length) {
              toaster.success(
                `Updated budget overrides for ${succeededUsers.length} user(s) successfully`
              )
            } else if (succeededUsers.length) {
              toaster.error(
                `Updated ${succeededUsers.length} user(s); failed for ${failedUsers.length}: ${failedNames}`
              )
            } else {
              toaster.error(
                `Failed to update budgets for ${failedUsers.length} user(s): ${failedNames}`
              )
            }
            await finishBudgetAction()
          }}
        />
      )}
    </>
  )
}

export default ProjectMembersBulkActions
