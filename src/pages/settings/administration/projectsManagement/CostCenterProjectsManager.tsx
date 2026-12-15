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
import { useSnapshot } from 'valtio'

import SearchIcon from '@/assets/icons/search.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import Input from '@/components/form/Input/Input'
import Pagination from '@/components/Pagination'
import Table from '@/components/Table'
import { ButtonSize, ButtonType, DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { useTableSelection } from '@/hooks/useTableSelection'
import { useVueRouter } from '@/hooks/useVueRouter'
import BudgetSpendCell from '@/pages/settings/administration/components/BudgetSpendCell'
import CreatorNameCell from '@/pages/settings/administration/components/CreatorNameCell'
import { costCentersStore } from '@/store/costCenters'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import { hasUnknownSpend, LinkedProjectBudget } from '@/types/entity/costCenter'
import { ProjectListItem } from '@/types/entity/projectManagement'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { resolveCreatorName } from '@/utils/creatorDisplay'
import { formatSpend } from '@/utils/currency'
import { getProjectDisplayName } from '@/utils/projectDisplayName'
import toaster from '@/utils/toaster'

import AssignProjectToCostCenterPopup from './AssignProjectToCostCenterPopup'
import { formatCurrency } from './components/spendPresentation'
import CostCenterBudgetCards from './CostCenterBudgetCards'
import CostCenterProjectsBulkActions from './CostCenterProjectsBulkActions'

interface CostCenterProjectsManagerProps {
  costCenterId: string
  projects: ProjectListItem[]
  isBudgetManagementEnabled: boolean
  onProjectsChanged?: () => Promise<void> | void
}

type BudgetStatus = 'loading' | 'ready' | 'error'

const PAGE_SIZE = 10

// Spend outlives a removed budget: an unassigned project with known spend still shows it.
const renderCreatedByColumn = (project: ProjectListItem) => (
  <CreatorNameCell name={project.created_by_name} />
)

const renderBudgets = (row?: LinkedProjectBudget) => {
  if (!row) return <span className="text-text-quaternary">-</span>
  const rowSpendUnknown = hasUnknownSpend(row)
  if (row.budget_state !== 'assigned') {
    return rowSpendUnknown || !(row.current_spending ?? 0) ? (
      <span className="text-text-quaternary">-</span>
    ) : (
      <span className="whitespace-nowrap">{formatCurrency(row.current_spending, '-')} / -</span>
    )
  }
  // A budget that has not finished syncing has no figures yet, so it is left out.
  const items = row.budgets
    .filter((budget) => !budget.unsynced_count)
    .map((budget) => {
      const spent = rowSpendUnknown || hasUnknownSpend(budget) ? null : budget.current_spending
      return {
        key: budget.budget_category,
        category: budget.budget_category,
        max_budget: budget.max_budget,
        current_spending: spent,
        tooltip: `Spend: ${formatSpend(spent)} · Soft: ${formatCurrency(
          budget.soft_budget
        )} · Duration: ${budget.budget_duration ?? '-'} · Members: ${
          budget.member_count
        } · Allocated total: ${formatCurrency(budget.allocated_member_budget_total)}`,
      }
    })
  return <BudgetSpendCell items={items} />
}

const BUDGET_COLUMNS: ColumnDefinition[] = [
  { key: 'budgets', label: 'Budgets', type: DefinitionTypes.Custom, headClassNames: 'w-[18%]' },
]

// The table is fixed-layout: unallocated width is shared out proportionally, which stretches the
// 40px expand column on wide screens. With budgets shown, Description takes the rest (~96%).
const getDescriptionWidth = (canManage: boolean, showBudget: boolean): string => {
  if (showBudget) return canManage ? 'w-[17%]' : 'w-[25%]'
  return canManage ? 'w-[12%]' : 'w-[15%]'
}

const getColumnDefinitions = (canManage: boolean, showBudget: boolean): ColumnDefinition[] => {
  const columns: ColumnDefinition[] = []

  if (canManage) {
    columns.push({
      key: 'select',
      type: DefinitionTypes.Selection,
      headClassNames: '!w-[3%]',
    })
  }

  columns.push(
    {
      key: 'name',
      label: 'Project',
      type: DefinitionTypes.Custom,
      headClassNames: canManage ? 'w-[14%]' : 'w-[17%]',
    },
    {
      key: 'description',
      label: 'Description',
      type: DefinitionTypes.String,
      headClassNames: getDescriptionWidth(canManage, showBudget),
      maxLength: 80,
    },
    { key: 'project_type', label: 'Type', type: DefinitionTypes.String, headClassNames: 'w-[7%]' },
    { key: 'user_count', label: 'Users', type: DefinitionTypes.String, headClassNames: 'w-[6%]' },
    { key: 'admin_count', label: 'Admins', type: DefinitionTypes.String, headClassNames: 'w-[6%]' },
    {
      key: 'created_by',
      label: 'Created by',
      type: DefinitionTypes.Custom,
      headClassNames: 'w-[9%]',
    },
    {
      key: 'created_at',
      label: 'Created at',
      type: DefinitionTypes.Date,
      headClassNames: 'w-[8%]',
    },
    ...(showBudget ? BUDGET_COLUMNS : [])
  )

  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      type: DefinitionTypes.Custom,
      headClassNames: 'w-[8%]',
    })
  }

  return columns
}
const CostCenterProjectsManager: FC<CostCenterProjectsManagerProps> = ({
  costCenterId,
  projects,
  isBudgetManagementEnabled,
  onProjectsChanged,
}) => {
  const router = useVueRouter()
  const { user } = useSnapshot(userStore)
  const [search, setSearch] = useState('')
  const [perPage, setPerPage] = useState(PAGE_SIZE)
  const [page, setPage] = useState(0)
  const [projectToUnassign, setProjectToUnassign] = useState<ProjectListItem | null>(null)
  const [isAssignPopupOpen, setIsAssignPopupOpen] = useState(false)

  const canManage = !!user?.isAdmin

  const [budgetRows, setBudgetRows] = useState<Map<string, LinkedProjectBudget>>(new Map())
  const [budgetStatus, setBudgetStatus] = useState<BudgetStatus>('loading')
  const [expandedIds, setExpandedIds] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    setBudgetRows(new Map())
    setBudgetStatus('loading')
    const request = isBudgetManagementEnabled
      ? costCentersStore.getCostCenterProjectBudgets(costCenterId)
      : null
    request
      ?.then((data) => {
        if (cancelled) return
        setBudgetRows(new Map(data.map((row) => [row.project_name, row])))
        setBudgetStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setBudgetStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [costCenterId, isBudgetManagementEnabled])

  const toggleExpand = useCallback(
    (id: string) =>
      setExpandedIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])),
    []
  )

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return projects

    return projects.filter((project) => {
      const haystack = [
        project.name,
        project.description || '',
        project.project_type || '',
        resolveCreatorName(project.created_by_name) ?? '',
      ]
        .join(' ')
        .toLowerCase()

      return haystack.includes(query)
    })
  }, [projects, search])

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / perPage))

  const pagedProjects = useMemo(() => {
    const start = page * perPage
    return filteredProjects.slice(start, start + perPage)
  }, [filteredProjects, page, perPage])

  const tableSelection = useTableSelection<ProjectListItem>({
    totalCount: filteredProjects.length,
    currentItems: pagedProjects,
    onFetchAll: async () => filteredProjects,
  })

  const { selected, clearSelection, onSelectAllChange } = tableSelection

  const columnDefinitions = useMemo(
    () => getColumnDefinitions(canManage, isBudgetManagementEnabled),
    [canManage, isBudgetManagementEnabled]
  )

  const handleOpenProject = useCallback(
    (projectName: string) => {
      router.push({
        name: 'projects-management-detail',
        params: { projectName },
      })
    },
    [router]
  )

  const refresh = useCallback(async () => {
    await onProjectsChanged?.()
  }, [onProjectsChanged])

  const handlePaginationChange = useCallback((nextPage: number, nextPerPage?: number) => {
    setPage(nextPage)
    if (nextPerPage) {
      setPerPage(nextPerPage)
    }
  }, [])

  const handleUnassignProject = useCallback(async () => {
    if (!projectToUnassign) return

    await projectsStore.updateProject(projectToUnassign.name, {
      clear_cost_center: true,
    })
    toaster.info(`Project ${projectToUnassign.name} unassigned from cost center`)
    setProjectToUnassign(null)
    await refresh()
  }, [projectToUnassign, refresh])

  const customRenderColumns = useMemo(
    () => ({
      name: (project: ProjectListItem) => (
        <button
          type="button"
          className="text-left text-text-accent-status hover:text-text-accent-status-hover break-all"
          onClick={() => handleOpenProject(project.name)}
        >
          {getProjectDisplayName(project)}
          {project.display_name && (
            <span className="block text-xs text-text-quaternary">{project.name}</span>
          )}
        </button>
      ),
      budgets: (project: ProjectListItem) => renderBudgets(budgetRows.get(project.name)),
      created_by: renderCreatedByColumn,
      actions: (project: ProjectListItem) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Button
            size={ButtonSize.MEDIUM}
            type={ButtonType.DELETE}
            onClick={() => setProjectToUnassign(project)}
            disabled={!canManage}
          >
            Unassign
          </Button>
        </div>
      ),
    }),
    [handleOpenProject, canManage, budgetRows]
  )

  return (
    <>
      <section>
        <div className="flex justify-between items-center gap-4 h-10 mb-5">
          <div className="w-64">
            <Input
              placeholder="Search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
                clearSelection()
              }}
              leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
              className="w-full"
            />
          </div>
          {canManage && (
            <CostCenterProjectsBulkActions
              selectedProjects={selected}
              onClearSelection={clearSelection}
              refresh={refresh}
            />
          )}

          {canManage && (
            <Button
              size={ButtonSize.MEDIUM}
              type={ButtonType.PRIMARY}
              onClick={() => setIsAssignPopupOpen(true)}
            >
              Assign to Cost Center
            </Button>
          )}
        </div>

        {isBudgetManagementEnabled && budgetStatus === 'error' && (
          <div className="mb-4 rounded-lg border border-border-critical bg-surface-critical-secondary p-4 text-sm text-text-critical">
            Failed to load project budgets. Please try again later.
          </div>
        )}

        {/* Embedded tables have no scrollport of their own: keep a minimum width and scroll sideways. */}
        <div className="overflow-x-auto show-scroll">
          <Table
            idPath="name"
            {...(canManage
              ? {
                  selected,
                  onSelectRow: tableSelection.onSelectRow,
                  isAllSelected: tableSelection.isAllSelected,
                  onSelectAllChange,
                }
              : {})}
            items={pagedProjects}
            columnDefinitions={columnDefinitions}
            customRenderColumns={customRenderColumns}
            loading={false}
            {...(isBudgetManagementEnabled
              ? {
                  expandedRowIds: expandedIds,
                  onToggleExpand: toggleExpand,
                  renderExpandedRow: (project: ProjectListItem) => (
                    <CostCenterBudgetCards
                      projectName={project.name}
                      row={budgetRows.get(project.name)}
                      status={budgetStatus}
                    />
                  ),
                }
              : {})}
            embedded
            // The shared Table toggles chevron-down / chevron-up; this design wants right (collapsed) / down.
            className="!mb-0 !mt-0 min-w-[1100px] [&_button[aria-label='Expand_row']_svg]:-rotate-90 [&_button[aria-label='Collapse_row']_svg]:rotate-180"
          />
        </div>

        {filteredProjects.length > perPage && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            setPage={handlePaginationChange}
            perPage={perPage}
            perPageOptions={DECIMAL_PAGINATION_OPTIONS}
            className="w-full mt-4 !bg-transparent !border-t-0 !p-0 !mb-4 !bg-none"
          />
        )}
      </section>

      <ConfirmationModal
        visible={!!projectToUnassign}
        onCancel={() => setProjectToUnassign(null)}
        header="Unassign Project?"
        message={`Are you sure you want to remove ${projectToUnassign?.name} from this cost center?`}
        confirmText="Unassign"
        confirmButtonType={ButtonType.DELETE}
        onConfirm={handleUnassignProject}
        hideIcon
      />

      <AssignProjectToCostCenterPopup
        visible={isAssignPopupOpen}
        costCenterId={costCenterId}
        onClose={() => setIsAssignPopupOpen(false)}
        onSave={async () => {
          setIsAssignPopupOpen(false)
          await refresh()
        }}
      />
    </>
  )
}

export default CostCenterProjectsManager
