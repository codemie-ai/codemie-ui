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

import { FC, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'

import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import PlusFilledSvg from '@/assets/icons/plus-filled.svg?react'
import RefreshSvg from '@/assets/icons/refresh.svg?react'
import UserSvg from '@/assets/icons/user-outline.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import Select from '@/components/form/Select/Select'
import NavigationMore from '@/components/NavigationMore/NavigationMore'
import Table from '@/components/Table'
import { ButtonSize, ButtonType, DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { useVueRouter } from '@/hooks/useVueRouter'
import BudgetDetailsPopup from '@/pages/settings/administration/components/BudgetDetailsPopup'
import BudgetModal from '@/pages/settings/administration/components/BudgetModal'
import ResourceCounterBadge from '@/pages/settings/administration/projectsManagement/ResourceCounterBadge'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { budgetsStore } from '@/store/budgets'
import { userStore } from '@/store/user'
import {
  BUDGET_CATEGORY_OPTIONS,
  Budget,
  BudgetCategoryFilter,
  BudgetPayload,
  getBudgetCategoryLabel,
  getBudgetCreatorDisplay,
} from '@/types/entity/budget'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { formatCurrency } from '@/utils/currency'
import { isUserManagementEnabled } from '@/utils/featureFlags'
import { formatDateTime } from '@/utils/helpers'
import toaster from '@/utils/toaster'
import { displayValue } from '@/utils/utils'

const columnDefinitions: ColumnDefinition[] = [
  {
    key: 'budget_id',
    label: 'Budget ID',
    type: DefinitionTypes.String,
    headClassNames: 'w-[12%]',
  },
  {
    key: 'name',
    label: 'Name',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[14%]',
  },
  {
    key: 'budget_category',
    label: 'Category',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[10%]',
  },
  {
    key: 'limits',
    label: 'Limits',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[11%]',
  },
  {
    key: 'budget_duration',
    label: 'Duration',
    type: DefinitionTypes.String,
    headClassNames: 'w-[8%]',
  },
  {
    key: 'budget_reset_at',
    label: 'Reset',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[11%]',
  },
  {
    key: 'created_by',
    label: 'Created By',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[12%]',
  },
  {
    key: 'updated_at',
    label: 'Updated',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[10%]',
  },
  {
    key: 'users',
    label: 'Users',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[8%]',
  },
  {
    key: 'actions',
    label: 'Actions',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[4%]',
  },
]

const categoryFilterOptions = [
  { label: 'All categories', value: 'all' },
  ...BUDGET_CATEGORY_OPTIONS,
]

const renderBudgetNameCell = (item: Budget) => (
  <span id={`budget-mgmt-name-${item.budget_id}`}>{item.name}</span>
)

const renderBudgetCreatedByCell = (item: Budget) => (
  <span className="text-text-primary">{getBudgetCreatorDisplay(item)}</span>
)

// Budgets with assigned users cannot be deleted; the backend refuses them with a 409.
const getDeleteBlockedHint = (item: Budget): string | undefined => {
  const userCount = item.user_count ?? 0
  const assigned = userCount === 1 ? '1 user is' : `${userCount} users are`
  return userCount > 0
    ? `${assigned} assigned to this budget. Unassign them before deleting.`
    : undefined
}

interface BudgetActionsCellProps {
  budget: Budget
  canEdit: boolean
  onViewDetails: (budget: Budget) => void
  onEdit: (budget: Budget) => void
  onDelete: (budget: Budget) => void
}

const BudgetActionsCell: FC<BudgetActionsCellProps> = ({
  budget,
  canEdit,
  onViewDetails,
  onEdit,
  onDelete,
}) => (
  <div className="flex justify-end">
    <NavigationMore
      hideOnClickInside
      contextId={`budget-mgmt-name-${budget.budget_id}`}
      items={[
        { title: 'View details', icon: <InfoSvg />, onClick: () => onViewDetails(budget) },
        ...(canEdit
          ? [
              { title: 'Edit', icon: <EditSvg />, onClick: () => onEdit(budget) },
              {
                title: 'Delete',
                icon: <DeleteSvg />,
                onClick: () => onDelete(budget),
                disabled: (budget.user_count ?? 0) > 0,
                tooltip: getDeleteBlockedHint(budget),
              },
            ]
          : []),
      ]}
    />
  </div>
)

const renderBudgetActionsCell = (props: BudgetActionsCellProps) => <BudgetActionsCell {...props} />

const buildTo = (router: ReturnType<typeof useVueRouter>, budgetId: string) => {
  const { path, searchParamsString } = router.resolve({
    name: 'administration-users',
    query: { budgets: budgetId },
  })
  return searchParamsString ? `${path}?${searchParamsString}` : path
}

const renderUsersCell = (item: Budget, router: ReturnType<typeof useVueRouter>) => (
  <ResourceCounterBadge
    icon={UserSvg}
    count={item.user_count ?? 0}
    tooltip="Users assigned to this budget"
    to={buildTo(router, item.budget_id)}
  />
)

const BudgetsManagementPage: FC = () => {
  const navigate = useNavigate()
  const { user: currentUser } = useSnapshot(userStore)
  const router = useVueRouter()
  const { budgets, pagination, loading, syncing } = useSnapshot(budgetsStore)
  const isAdmin = currentUser?.isAdmin ?? false
  const isMaintainer = currentUser?.isMaintainer ?? false
  const isAuditor = currentUser?.isAuditor ?? false
  const canViewBudgets = isAdmin || isMaintainer || isAuditor
  const canManageBudgets = isMaintainer
  const canViewUserCounts = isUserManagementEnabled() && (isAdmin || isMaintainer)
  const [category, setCategory] = useState<BudgetCategoryFilter>('all')
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [detailsBudget, setDetailsBudget] = useState<Budget | null>(null)
  // The budget stays set while the popup closes, so its name does not blank out mid-animation.
  const [budgetToDelete, setBudgetToDelete] = useState<Budget | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (currentUser && !canViewBudgets) {
      toaster.error('Access denied. Only admins, maintainers, and auditors can view budgets.')
      navigate('/settings/administration')
    }
  }, [canViewBudgets, currentUser, navigate])

  const loadBudgets = useCallback(
    (page?: number, perPage?: number) => {
      budgetsStore
        .listBudgets({
          page: page ?? budgetsStore.pagination.page,
          perPage: perPage ?? budgetsStore.pagination.perPage,
          category: category === 'all' ? null : category,
        })
        .catch((error) => {
          console.error('Failed to load budgets:', error)
        })
    },
    [category]
  )

  useEffect(() => {
    if (!canViewBudgets) return
    loadBudgets(0)
  }, [canViewBudgets, category, loadBudgets])

  const handleCreate = useCallback(() => {
    setEditingBudget(null)
    setShowModal(true)
  }, [])

  const handleEdit = useCallback((budget: Budget) => {
    setEditingBudget(budget)
    setShowModal(true)
  }, [])

  const handleDeleteRequest = useCallback((budget: Budget) => {
    setBudgetToDelete(budget)
    setShowDeleteConfirm(true)
  }, [])

  const handleDeleteCancel = useCallback(() => {
    if (!deleting) setShowDeleteConfirm(false)
  }, [deleting])

  const handleDeleteConfirm = useCallback(async () => {
    if (!budgetToDelete || deleting) return

    setDeleting(true)
    try {
      await budgetsStore.deleteBudget(budgetToDelete.budget_id)
      toaster.info('Budget deleted successfully')
      const { page } = budgetsStore.pagination
      const wasLastOnPage = budgetsStore.budgets.length === 1 && page > 0
      loadBudgets(wasLastOnPage ? page - 1 : page)
    } catch (error) {
      // The store has already shown the backend error message.
      console.error('Failed to delete budget:', error)
    } finally {
      setShowDeleteConfirm(false)
      setDeleting(false)
    }
  }, [budgetToDelete, deleting, loadBudgets])

  const handleModalClose = useCallback(() => {
    setEditingBudget(null)
    setShowModal(false)
  }, [])

  const handleModalSubmit = useCallback(
    async (payload: BudgetPayload) => {
      const isEdit = !!editingBudget

      if (isEdit) {
        await budgetsStore.updateBudget(editingBudget.budget_id, {
          name: payload.name,
          description: payload.description,
          soft_budget: payload.soft_budget,
          max_budget: payload.max_budget,
          budget_duration: payload.budget_duration,
          budget_category: payload.budget_category,
        })
        toaster.info('Budget updated successfully')
      } else {
        await budgetsStore.createBudget(payload)
        toaster.info('Budget created successfully')
      }

      handleModalClose()
      loadBudgets()
    },
    [editingBudget, handleModalClose, loadBudgets]
  )

  const handleSync = useCallback(async () => {
    try {
      const result = await budgetsStore.syncBudgets()
      toaster.info(
        `Synced ${result.total_in_litellm} budgets: ${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged`
      )
      loadBudgets()
    } catch (error) {
      console.error('Failed to sync budgets:', error)
    }
  }, [loadBudgets])

  const customRenderColumns = useMemo(
    () => ({
      name: renderBudgetNameCell,
      budget_category: (item: Budget) => (
        <span className="text-text-primary">{getBudgetCategoryLabel(item.budget_category)}</span>
      ),
      limits: (item: Budget) => (
        <div className="flex flex-col">
          <span className="text-text-primary">{formatCurrency(item.max_budget)}</span>
          <span className="text-xs text-text-quaternary">
            Soft {formatCurrency(item.soft_budget)}
          </span>
        </div>
      ),
      budget_reset_at: (item: Budget) => (
        <span className="whitespace-nowrap text-text-primary">
          {displayValue(formatDateTime(item.budget_reset_at))}
        </span>
      ),
      created_by: renderBudgetCreatedByCell,
      updated_at: (item: Budget) => (
        <span className="whitespace-nowrap text-text-primary">
          {displayValue(formatDateTime(item.updated_at || item.created_at))}
        </span>
      ),
      users: (item: Budget) => renderUsersCell(item, router),
      actions: (item: Budget) =>
        renderBudgetActionsCell({
          budget: item,
          canEdit: canManageBudgets && !item.is_preconfigured,
          onViewDetails: setDetailsBudget,
          onEdit: handleEdit,
          onDelete: handleDeleteRequest,
        }),
    }),
    [canManageBudgets, handleEdit, handleDeleteRequest, router]
  )

  // The Users column is only for roles that may open User Management; Actions is shown to everyone.
  const visibleColumnDefinitions = useMemo(
    () => columnDefinitions.filter(({ key }) => key !== 'users' || canViewUserCounts),
    [canViewUserCounts]
  )

  const rightContent = useMemo(
    () =>
      canManageBudgets ? (
        <div className="flex items-center gap-2">
          <Button
            onClick={handleSync}
            size={ButtonSize.MEDIUM}
            variant="tertiary"
            disabled={syncing}
          >
            <RefreshSvg className="w-4 h-4" />
            Sync
          </Button>
          <Button onClick={handleCreate} size={ButtonSize.MEDIUM}>
            <PlusFilledSvg />
            Create
          </Button>
        </div>
      ) : null,
    [canManageBudgets, handleCreate, handleSync, syncing]
  )

  const content = (
    <div className="flex flex-col h-full pt-4">
      <div className="mb-4 w-56">
        <Select
          label="Category"
          value={category}
          options={categoryFilterOptions}
          onChangeValue={(value) => setCategory((value ?? 'all') as BudgetCategoryFilter)}
        />
      </div>

      <Table
        items={budgets || []}
        columnDefinitions={visibleColumnDefinitions}
        customRenderColumns={customRenderColumns}
        loading={loading}
        pagination={{
          page: pagination.page,
          totalPages: pagination.totalPages,
          perPage: pagination.perPage,
        }}
        onPaginationChange={(page, perPage) => loadBudgets(page, perPage ?? pagination.perPage)}
        perPageOptions={DECIMAL_PAGINATION_OPTIONS}
      />

      {canManageBudgets ? (
        <>
          <BudgetModal
            visible={showModal}
            budget={editingBudget}
            onHide={handleModalClose}
            onSubmit={handleModalSubmit}
          />
          <ConfirmationModal
            visible={showDeleteConfirm}
            header="Delete budget"
            message={`Delete budget "${budgetToDelete?.name}" (${budgetToDelete?.budget_id})? This cannot be undone.`}
            confirmText="Delete"
            confirmButtonType={ButtonType.DELETE}
            confirmDisabled={deleting}
            onCancel={handleDeleteCancel}
            onConfirm={handleDeleteConfirm}
            limitWidth
          />
        </>
      ) : null}

      <BudgetDetailsPopup budget={detailsBudget} onHide={() => setDetailsBudget(null)} />
    </div>
  )

  if (currentUser && !canViewBudgets) {
    return null
  }

  return (
    <SettingsLayout
      contentTitle="Budgets management"
      content={content}
      rightContent={rightContent}
    />
  )
}

export default BudgetsManagementPage
