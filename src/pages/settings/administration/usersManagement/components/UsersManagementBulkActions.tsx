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

import { FC, useCallback, useMemo, useState } from 'react'

import DropdownButton from '@/components/DropdownButton/DropdownButton'
import BulkActions from '@/components/Table/BulkActions'
import BudgetAssignmentsModal from '@/pages/settings/administration/components/BudgetAssignmentsModal'
import {
  FILTER_INITIAL_STATE,
  UsersManagementFilters,
} from '@/pages/settings/administration/usersManagement/constants'
import { userStore } from '@/store/user'
import { BUDGET_CATEGORY_OPTIONS, BudgetAssignment } from '@/types/entity/budget'
import { UserListItem } from '@/types/entity/user'

import AssignToProjectPopup from './bulkPopups/AssignToProjectPopup'
import BulkResetBudgetsPopup from './bulkPopups/BulkResetBudgetsPopup'
import ChangeRolePopup from './bulkPopups/ChangeRolePopup'
import ExportUsersCsvPopup from './bulkPopups/ExportUsersCsvPopup'
import UnassignBudgetsPopup from './bulkPopups/UnassignBudgetsPopup'
import UnassignFromProjectPopup from './bulkPopups/UnassignFromProjectPopup'

const EMPTY_BUDGET_ASSIGNMENTS: BudgetAssignment[] = BUDGET_CATEGORY_OPTIONS.map((o) => ({
  category: o.value,
  budget_id: null,
}))

type ActivePopup =
  | 'changeRole'
  | 'assignToProject'
  | 'unassignFromProject'
  | 'assignBudgets'
  | 'unassignBudgets'
  | 'resetBudgets'
  | 'exportCsv'

interface UsersManagementBulkActionsProps {
  selectedUsers: UserListItem[]
  onClearSelection: () => void
  refresh: () => void
  canManageBudgets?: boolean
  membershipLocked?: boolean
  filters?: UsersManagementFilters
  canExport?: boolean
}

const UsersManagementBulkActions: FC<UsersManagementBulkActionsProps> = ({
  selectedUsers,
  onClearSelection,
  refresh,
  canManageBudgets = false,
  membershipLocked = false,
  filters = FILTER_INITIAL_STATE,
  canExport = false,
}) => {
  const [activePopup, setActivePopup] = useState<ActivePopup | null>(null)

  const openPopup = useCallback((popup: ActivePopup) => {
    setActivePopup(popup)
  }, [])

  const closePopup = useCallback(
    (shouldRefresh?: boolean) => {
      if (shouldRefresh) refresh()
      setActivePopup(null)
    },
    [refresh]
  )

  const bulkActionItems = useMemo(
    () => [
      // { label: 'Change Role', onClick: () => openPopup('changeRole') },
      ...(membershipLocked
        ? []
        : [
            { label: 'Assign to Project', onClick: () => openPopup('assignToProject') },
            { label: 'Unassign from Project', onClick: () => openPopup('unassignFromProject') },
          ]),
      ...(canManageBudgets
        ? [
            { label: 'Assign Budgets', onClick: () => openPopup('assignBudgets') },
            { label: 'Unassign Budgets', onClick: () => openPopup('unassignBudgets') },
            { label: 'Reset Budgets', onClick: () => openPopup('resetBudgets') },
          ]
        : []),
      ...(canExport
        ? [{ label: 'Export Selected as CSV', onClick: () => openPopup('exportCsv') }]
        : []),
    ],
    [canExport, canManageBudgets, membershipLocked, openPopup]
  )

  const handleBudgetSubmit = async (assignments: BudgetAssignment[]) => {
    const userIds = selectedUsers.map((u) => u.id)
    await userStore.bulkSetBudgets(userIds, assignments)
    closePopup(true)
  }

  if (bulkActionItems.length === 0) return null

  return (
    <>
      <BulkActions
        selected={selectedUsers.length}
        onUnselect={onClearSelection}
        className="shrink-0 whitespace-nowrap"
      >
        <DropdownButton size="medium" label="Bulk Actions" items={bulkActionItems} />
      </BulkActions>

      <ChangeRolePopup
        selectedUsers={selectedUsers}
        isOpen={activePopup === 'changeRole'}
        onClose={closePopup}
        onSave={() => closePopup(true)}
      />

      <AssignToProjectPopup
        selectedUsers={selectedUsers}
        isOpen={activePopup === 'assignToProject'}
        onClose={closePopup}
        onSave={() => closePopup(true)}
      />

      <UnassignFromProjectPopup
        selectedUsers={selectedUsers}
        isOpen={activePopup === 'unassignFromProject'}
        onClose={closePopup}
        onSave={() => closePopup(true)}
      />

      {canExport && (
        <ExportUsersCsvPopup
          selectedUsers={selectedUsers}
          filters={filters}
          isOpen={activePopup === 'exportCsv'}
          onClose={() => closePopup()}
        />
      )}

      {canManageBudgets && (
        <BudgetAssignmentsModal
          visible={activePopup === 'assignBudgets'}
          header="Assign Budgets"
          initialAssignments={EMPTY_BUDGET_ASSIGNMENTS}
          onHide={() => closePopup()}
          onSubmit={handleBudgetSubmit}
        />
      )}

      {canManageBudgets && (
        <UnassignBudgetsPopup
          selectedUsers={selectedUsers}
          isOpen={activePopup === 'unassignBudgets'}
          onClose={() => closePopup()}
          onSave={() => closePopup(true)}
        />
      )}

      {canManageBudgets && (
        <BulkResetBudgetsPopup
          selectedUsers={selectedUsers}
          isOpen={activePopup === 'resetBudgets'}
          onClose={() => closePopup()}
          onSave={() => closePopup(true)}
        />
      )}
    </>
  )
}

export default UsersManagementBulkActions
