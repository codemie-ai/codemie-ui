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

import { FC, ReactNode, useMemo, useCallback, useEffect, useState } from 'react'
import { useSnapshot } from 'valtio'

import ApplicationsSvg from '@/assets/icons/applications.svg?react'
import AssistantSvg from '@/assets/icons/assistant-alt.svg?react'
import Cross18Svg from '@/assets/icons/cross.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import MarketplaceApplicationsSvg from '@/assets/icons/marketplace-applications.svg?react'
import MarketplaceAssistantSvg from '@/assets/icons/marketplace-assistant.svg?react'
import MarketplaceWorkflowSvg from '@/assets/icons/marketplace-workflow.svg?react'
import PlusFilledSvg from '@/assets/icons/plus-filled.svg?react'
import WorkflowSvg from '@/assets/icons/workflow.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import InfoWarning from '@/components/InfoWarning'
import NavigationMore from '@/components/NavigationMore/NavigationMore'
import Table from '@/components/Table'
import { ButtonSize, DECIMAL_PAGINATION_OPTIONS, ButtonType, InfoWarningType } from '@/constants'
import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  ASSISTANTS_MARKETPLACE,
  ASSISTANTS_PROJECT,
  HOSTED_APPLICATIONS_MARKETPLACE,
  HOSTED_APPLICATIONS_PROJECT,
  WORKFLOWS_ALL,
  WORKFLOWS_MARKETPLACE,
} from '@/constants/routes'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { useVueRouter } from '@/hooks/useVueRouter'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { WORKFLOW_LIST_SCOPE } from '@/pages/workflows/constants'
import { categoriesStore } from '@/store/categories'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { Category } from '@/types/entity/category'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { FILTER_ENTITY, setFilters } from '@/utils/filters'
import toaster from '@/utils/toaster'
import { displayValue } from '@/utils/utils'

import CategoryModal, { CategoryFormData } from './components/CategoryModal'
import { getCategoryUsage } from './utils/categoryUsage'

const ASSISTANT_BUTTON_CLASSES =
  'flex items-center border rounded-md px-2 py-1 border-border-structural hover:bg-surface-specific-dropdown-hover transition cursor-pointer'

const USAGE_VALUE_CLASSES =
  'flex items-center border rounded-md px-2 py-1 border-border-structural text-text-quaternary'

type UsageEntity = 'assistants' | 'workflows' | 'hosted'
type UsageScope = 'project' | 'marketplace'

interface UsageDestination {
  route: string
  /** Saved list filter the destination reads; set before navigating. */
  filterKey?: string
  /** Query the destination reads from the URL; the category is added to it. */
  query?: Record<string, string>
}

/** Where each count opens: the list it counts, filtered to the category. */
const USAGE_DESTINATIONS: Record<UsageEntity, Record<UsageScope, UsageDestination>> = {
  assistants: {
    project: {
      route: ASSISTANTS_PROJECT,
      filterKey: `${FILTER_ENTITY.ASSISTANTS}.${ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER}`,
    },
    marketplace: {
      route: ASSISTANTS_MARKETPLACE,
      filterKey: `${FILTER_ENTITY.ASSISTANTS}.${ASSISTANT_INDEX_SCOPES.MARKETPLACE}`,
    },
  },
  workflows: {
    project: {
      route: WORKFLOWS_ALL,
      filterKey: `${FILTER_ENTITY.WORKFLOWS}.${WORKFLOW_LIST_SCOPE.ALL}`,
    },
    marketplace: {
      route: WORKFLOWS_MARKETPLACE,
      filterKey: `${FILTER_ENTITY.WORKFLOWS}.${WORKFLOW_LIST_SCOPE.MARKETPLACE}`,
    },
  },
  hosted: {
    project: { route: HOSTED_APPLICATIONS_PROJECT, query: { is_global: 'false' } },
    marketplace: { route: HOSTED_APPLICATIONS_MARKETPLACE, query: {} },
  },
}

interface UsageCountProps {
  icon: ReactNode
  tooltip: string
  count: number
  categoryName: string
  /** Without it the count is a plain value: its list cannot be opened here. */
  onClick?: () => void
}

const UsageCount: FC<UsageCountProps> = ({ icon, tooltip, count, categoryName, onClick }) => {
  const label = `${count} ${tooltip.toLowerCase()} in ${categoryName}`
  if (!onClick) {
    return (
      <span
        className={USAGE_VALUE_CLASSES}
        role="img"
        aria-label={label}
        data-tooltip-id="react-tooltip"
        data-tooltip-content={tooltip}
      >
        {icon}
        <span className="ml-2">{count}</span>
      </span>
    )
  }
  return (
    <button
      className={ASSISTANT_BUTTON_CLASSES}
      onClick={onClick}
      aria-label={`Open ${label}`}
      data-tooltip-id="react-tooltip"
      data-tooltip-content={tooltip}
    >
      {icon}
      <span className="ml-2">{count}</span>
    </button>
  )
}

const columnDefinitions: ColumnDefinition[] = [
  {
    key: 'name',
    label: 'Name',
    type: DefinitionTypes.Custom,
    sortable: true,
    headClassNames: 'w-[25%]',
  },
  {
    key: 'description',
    label: 'Description',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[38.4%]',
  },
  {
    key: 'assignments',
    label: 'Usage',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[30%]',
  },
  { key: 'actions', label: 'Actions', type: DefinitionTypes.Custom, headClassNames: 'w-[6.6%]' },
]

// Delete needs counts that are known to be zero, from a list that loaded.
const canDeleteCategory = (category: Category, loadFailed: boolean): boolean => {
  const usage = getCategoryUsage(category)
  return !loadFailed && usage.available && usage.total === 0
}

const renderCategoryNameCell = (item: Category) => (
  <span id={`category-name-${item.id}`}>{item.name}</span>
)

const CategoriesManagementPage: FC = () => {
  const { categories, pagination, loading, loadError } = useSnapshot(categoriesStore)
  const loadFailed = !!loadError
  const router = useVueRouter()
  const [isHostedApplicationsEnabled] = useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS)
  const { capabilities: hostedCapabilities } = useSnapshot(hostedApplicationsStore)
  // Same rule as the navigation: without it the hosted routes redirect to Platform apps.
  const canViewHosted = isHostedApplicationsEnabled && !!hostedCapabilities?.view
  const [showModal, setShowModal] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null)
  // The dialog follows the current list: a row that is gone or no longer deletable closes it.
  const deletingCategory = useMemo(() => {
    const row = categories.find((c) => c.id === deletingCategoryId)
    return row && canDeleteCategory(row, loadFailed) ? row : null
  }, [categories, deletingCategoryId, loadFailed])

  useEffect(() => {
    const loadCategories = async () => {
      try {
        await categoriesStore.indexCategories(pagination.page, pagination.perPage)
      } catch (error) {
        console.error('Failed to load categories:', error)
      }
    }

    loadCategories()
  }, [])

  const handleAddCategory = useCallback(() => {
    setEditingCategory(null)
    setShowModal(true)
  }, [])

  const handleEditCategory = useCallback((category: Category) => {
    setEditingCategory(category)
    setShowModal(true)
  }, [])

  const handleDeleteCategory = useCallback((category: Category) => {
    setDeletingCategoryId(category.id)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!deletingCategory) return

    try {
      await categoriesStore.deleteCategory(deletingCategory.id)
      toaster.info('Category deleted successfully')
      setDeletingCategoryId(null)
    } catch (error: any) {
      console.error('Failed to delete category:', error)
    }
  }, [deletingCategory])

  const handleModalClose = useCallback(() => {
    setShowModal(false)
    setEditingCategory(null)
  }, [])

  const handleModalSubmit = useCallback(
    async (data: CategoryFormData) => {
      const isEdit = !!editingCategory

      try {
        if (isEdit) {
          await categoriesStore.updateCategory(editingCategory.id, data)
          toaster.info('Category updated successfully')
        } else {
          await categoriesStore.createCategory(data)
          toaster.info('Category created successfully')
        }
        handleModalClose()
      } catch (error: any) {
        console.error(isEdit ? 'Failed to update category:' : 'Failed to create category:', error)
      }
    },
    [editingCategory, handleModalClose]
  )

  const handlePageChange = useCallback(
    (page: number, newPerPage?: number) => {
      const perPage = newPerPage ?? pagination.perPage
      categoriesStore.indexCategories(page, perPage).catch((error) => {
        console.error('Failed to load categories:', error)
      })
    },
    [pagination.perPage]
  )

  const openUsageList = useCallback(
    (entity: UsageEntity, scope: UsageScope, categoryId: string) => {
      const { route, filterKey, query } = USAGE_DESTINATIONS[entity][scope]
      if (filterKey) setFilters(filterKey, { categories: [categoryId] })
      router.push(
        entity === 'hosted'
          ? { name: route, query: { ...query, category: categoryId } }
          : { name: route }
      )
    },
    [router]
  )

  const customRenderColumns = useMemo(
    () => ({
      name: renderCategoryNameCell,
      description: (item: Category) => (
        <span className="text-text-quaternary line-clamp-2">{displayValue(item.description)}</span>
      ),
      assignments: (item: Category) => {
        const usage = getCategoryUsage(item)

        if (!usage.available) {
          return <span className="text-text-quaternary">Usage unavailable</span>
        }

        if (usage.total === 0) {
          return <span className="text-text-quaternary">-</span>
        }

        const { counts } = usage

        return (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <UsageCount
                icon={<AssistantSvg className="w-5 h-5" />}
                tooltip="Project assistants"
                count={counts.projectAssistants}
                categoryName={item.name}
                onClick={() => openUsageList('assistants', 'project', item.id)}
              />
              <UsageCount
                icon={<MarketplaceAssistantSvg className="w-5 h-5" />}
                tooltip="Marketplace assistants"
                count={counts.marketplaceAssistants}
                categoryName={item.name}
                onClick={() => openUsageList('assistants', 'marketplace', item.id)}
              />
            </div>
            <div className="flex gap-2 items-center">
              <UsageCount
                icon={<WorkflowSvg className="w-5 h-5" />}
                tooltip="Project workflows"
                count={counts.projectWorkflows}
                categoryName={item.name}
                onClick={() => openUsageList('workflows', 'project', item.id)}
              />
              <UsageCount
                icon={<MarketplaceWorkflowSvg className="w-5 h-5" />}
                tooltip="Marketplace workflows"
                count={counts.marketplaceWorkflows}
                categoryName={item.name}
                onClick={() => openUsageList('workflows', 'marketplace', item.id)}
              />
            </div>
            <div className="flex gap-2 items-center">
              <UsageCount
                icon={<ApplicationsSvg className="w-5 h-5" />}
                tooltip="Project hosted apps"
                count={counts.projectHostedApps}
                categoryName={item.name}
                onClick={
                  canViewHosted ? () => openUsageList('hosted', 'project', item.id) : undefined
                }
              />
              <UsageCount
                icon={<MarketplaceApplicationsSvg className="w-5 h-5" />}
                tooltip="Marketplace hosted apps"
                count={counts.marketplaceHostedApps}
                categoryName={item.name}
                onClick={
                  canViewHosted ? () => openUsageList('hosted', 'marketplace', item.id) : undefined
                }
              />
            </div>
          </div>
        )
      },
      actions: (item: Category) => {
        const usage = getCategoryUsage(item)
        const shouldDisableDelete = !canDeleteCategory(item, loadFailed)

        const usageKnown = usage.available && !loadFailed
        let deleteTooltip: string | undefined
        if (shouldDisableDelete) {
          deleteTooltip = usageKnown
            ? 'This category is in use by assistants, workflows or hosted apps and cannot be deleted. Remove it from all of them first.'
            : 'Cannot delete category: usage data unavailable'
        }

        return (
          <div className="flex justify-end">
            <NavigationMore
              contextId={`category-name-${item.id}`}
              items={[
                {
                  title: 'Edit',
                  icon: <EditSvg />,
                  onClick: () => handleEditCategory(item),
                },
                {
                  title: 'Delete',
                  icon: <DeleteSvg />,
                  onClick: () => handleDeleteCategory(item),
                  disabled: shouldDisableDelete,
                  tooltip: deleteTooltip,
                },
              ]}
            />
          </div>
        )
      },
    }),
    [handleEditCategory, handleDeleteCategory, openUsageList, canViewHosted, loadFailed]
  )

  const renderHeaderActions = useMemo(
    () => (
      <Button onClick={handleAddCategory} size={ButtonSize.MEDIUM}>
        <PlusFilledSvg />
        Add Category
      </Button>
    ),
    [handleAddCategory]
  )

  const renderContent = () => {
    return (
      <div className="flex flex-col h-full pt-6">
        {loadFailed && (
          <div role="alert">
            <InfoWarning
              type={InfoWarningType.WARNING}
              message="Usage unavailable: categories could not be loaded. Delete is disabled."
              className="mb-4"
            />
          </div>
        )}
        <Table
          items={categories}
          columnDefinitions={columnDefinitions}
          customRenderColumns={customRenderColumns}
          loading={loading}
          pagination={{
            page: pagination.page,
            totalPages: pagination.totalPages,
            perPage: pagination.perPage,
          }}
          onPaginationChange={handlePageChange}
          perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        />

        <CategoryModal
          visible={showModal}
          category={editingCategory}
          onHide={handleModalClose}
          onSubmit={handleModalSubmit}
        />

        <ConfirmationModal
          visible={!!deletingCategory}
          onCancel={() => setDeletingCategoryId(null)}
          header="Delete Category?"
          message={`Are you sure you want to delete "${deletingCategory?.name}"?`}
          confirmText="Delete"
          confirmButtonType={ButtonType.DELETE}
          confirmButtonIcon={<Cross18Svg className="w-4 mr-px" />}
          onConfirm={confirmDelete}
        >
          {/* The dialog opens only for a category nothing uses (canDeleteCategory), so no in-use warning here */}
          <InfoWarning
            type={InfoWarningType.INFO}
            message="This action cannot be undone. The category will be permanently removed."
            className="mt-4"
          />
        </ConfirmationModal>
      </div>
    )
  }

  return (
    <SettingsLayout
      contentTitle="Categories management"
      content={renderContent()}
      rightContent={renderHeaderActions}
    />
  )
}

export default CategoriesManagementPage
