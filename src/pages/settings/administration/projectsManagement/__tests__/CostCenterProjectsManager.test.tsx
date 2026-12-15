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

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { userStore } from '@/store/user'
import { ProjectListItem } from '@/types/entity/projectManagement'

import CostCenterProjectsManager from '../CostCenterProjectsManager'

// Mock the Pagination component to expose page/perPage changes for testing
let capturedPaginationProps: any = null
vi.mock('@/components/Pagination', () => ({
  default: (props: any) => {
    capturedPaginationProps = props
    return (
      <div data-testid="pagination">
        <button data-testid="page-change-20" onClick={() => props.setPage(0, 20)}>
          Show 20 per page
        </button>
        <button data-testid="page-change-50" onClick={() => props.setPage(0, 50)}>
          Show 50 per page
        </button>
        <button data-testid="page-2" onClick={() => props.setPage(1, props.perPage)}>
          Page 2
        </button>
      </div>
    )
  },
}))

vi.mock('@/components/Table', () => ({
  default: ({
    items,
    customRenderColumns,
    expandedRowIds,
    onToggleExpand,
    renderExpandedRow,
  }: any) => (
    <div data-testid="projects-table">
      {items.map((item: any) => (
        <div key={item.name} data-testid={`project-${item.name}`}>
          {item.name}
          <span data-testid={`budgets-${item.name}`}>{customRenderColumns.budgets(item)}</span>
          <span data-testid={`creator-${item.name}`}>{customRenderColumns.created_by?.(item)}</span>
          {onToggleExpand && (
            <button data-testid={`toggle-${item.name}`} onClick={() => onToggleExpand(item.name)} />
          )}
          {expandedRowIds?.includes(item.name) && renderExpandedRow(item)}
        </div>
      ))}
    </div>
  ),
}))

vi.mock('@/components/Button', () => ({
  default: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
}))

vi.mock('@/components/form/Input/Input', () => ({
  default: ({ value, onChange }: any) => (
    <input data-testid="search-input" value={value} onChange={onChange} />
  ),
}))

vi.mock('@/components/ConfirmationModal', () => ({
  default: () => null,
}))

vi.mock('../AssignProjectToCostCenterPopup', () => ({
  default: () => null,
}))

const getCostCenterProjectBudgets = vi.fn()
vi.mock('@/store/costCenters', () => ({
  costCentersStore: {
    getCostCenterProjectBudgets: (...a: unknown[]) => getCostCenterProjectBudgets(...a),
  },
}))

vi.mock('../CostCenterBudgetCards', () => ({
  default: ({ projectName }: { projectName: string }) => (
    <div data-testid="budget-cards">{projectName}</div>
  ),
}))

vi.mock('../CostCenterProjectsBulkActions', () => ({
  default: () => null,
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({
    push: vi.fn(),
  }),
}))

vi.mock('@/utils/projectDisplayName', () => ({
  getProjectDisplayName: (p: any) => p.name,
}))

vi.mock('@/store/projects', () => ({
  projectsStore: {
    updateProject: vi.fn(),
  },
}))

vi.mock('@/store/user', async () => {
  const { proxy } = await import('valtio')
  return { userStore: proxy({ user: { isAdmin: false } }) }
})

vi.mock('@/utils/toaster', () => ({
  default: {
    info: vi.fn(),
  },
}))

// Helper to create test projects
const createProject = (name: string): ProjectListItem => ({
  name,
  description: `Project ${name}`,
  project_type: 'standard',
  user_count: 5,
  admin_count: 1,
  created_by: 'admin',
  created_at: new Date().toISOString(),
})

// Create 25 projects to test pagination (default 10, plus options for 20, 50)
const createProjects = (count: number): ProjectListItem[] => {
  return Array.from({ length: count }, (_, i) => createProject(`project-${i + 1}`))
}

beforeEach(() => {
  userStore.user = { isAdmin: true } as any
  capturedPaginationProps = null
  getCostCenterProjectBudgets.mockReset()
  getCostCenterProjectBudgets.mockResolvedValue([])
})

describe('CostCenterProjectsManager — items per page', () => {
  it('renders 10 projects by default', () => {
    const projects = createProjects(25)

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    // Should show exactly 10 projects on page 1 (0-9)
    for (let i = 1; i <= 10; i += 1) {
      expect(screen.getByTestId(`project-project-${i}`)).toBeInTheDocument()
    }
    // Should not show projects 11-25 on page 1
    expect(screen.queryByTestId('project-project-11')).not.toBeInTheDocument()
  })

  it('increases items per page when user selects 20 from dropdown', async () => {
    const projects = createProjects(25)
    const user = userEvent.setup()

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    // Click button to change perPage to 20
    await act(async () => {
      await user.click(screen.getByTestId('page-change-20'))
    })

    // Should now show 20 projects (all of them, since we only have 25)
    for (let i = 1; i <= 20; i += 1) {
      expect(screen.getByTestId(`project-project-${i}`)).toBeInTheDocument()
    }
    // Should not show project 21+ on page 1 with 20 per page
    expect(screen.queryByTestId('project-project-21')).not.toBeInTheDocument()
  })

  it('updates page navigation when per-page size changes', async () => {
    const projects = createProjects(25)
    const user = userEvent.setup()

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    // Initially perPage should be 10, total 25 projects = 3 pages
    expect(capturedPaginationProps.perPage).toBe(10)
    expect(capturedPaginationProps.totalPages).toBe(3)

    // Change to 20 per page
    await act(async () => {
      await user.click(screen.getByTestId('page-change-20'))
    })

    // perPage should be 20, total 25 projects = 2 pages
    expect(capturedPaginationProps.perPage).toBe(20)
    expect(capturedPaginationProps.totalPages).toBe(2)
  })

  it('persists selected page size when navigating between pages', async () => {
    const projects = createProjects(50)
    const user = userEvent.setup()

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    // Change to 20 per page
    await act(async () => {
      await user.click(screen.getByTestId('page-change-20'))
    })

    expect(capturedPaginationProps.perPage).toBe(20)

    // Navigate to page 2
    await act(async () => {
      await user.click(screen.getByTestId('page-2'))
    })

    // perPage should still be 20 after navigation
    expect(capturedPaginationProps.perPage).toBe(20)
    // Should show projects 21-40 (second page with 20 per page)
    for (let i = 21; i <= 40; i += 1) {
      expect(screen.getByTestId(`project-project-${i}`)).toBeInTheDocument()
    }
  })

  it('resets to default (10) page size on new render', () => {
    const projects = createProjects(25)

    const { rerender } = render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    // Check default
    expect(capturedPaginationProps.perPage).toBe(10)

    // Rerender with different projects (simulating component remount/refresh)
    const newProjects = createProjects(30)
    rerender(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={newProjects}
        isBudgetManagementEnabled
      />
    )

    // perPage should reset to default (10) — state is not preserved across renders
    expect(capturedPaginationProps.perPage).toBe(10)
  })
})

const makeProject = (index: number): ProjectListItem =>
  ({
    name: `team-${index}`,
    description: '',
    project_type: 'shared',
    user_count: 1,
    admin_count: 1,
    created_by: 'owner',
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as ProjectListItem)

describe('CostCenterProjectsManager budget columns', () => {
  const projects = [makeProject(1), makeProject(2)]
  const assigned = {
    project_name: 'team-1',
    budget_state: 'assigned',
    current_spending: 40,
    budget_limit: 100,
    total_percent: 40,
    budgets: [
      { budget_category: 'platform', budget_duration: '7d', max_budget: 100, current_spending: 40 },
    ],
  }
  const unassigned = {
    project_name: 'team-2',
    budget_state: 'unassigned',
    current_spending: 0,
    budget_limit: null,
    total_percent: 0,
    budgets: [],
  }

  const renderManager = () =>
    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

  it('keeps known spend for a project whose budgets were removed', async () => {
    getCostCenterProjectBudgets.mockResolvedValue([{ ...unassigned, current_spending: 12.5 }])
    renderManager()

    await waitFor(() =>
      expect(screen.getByTestId('budgets-team-2')).toHaveTextContent('$12.50 / -')
    )
  })

  it('shows Total and category spend / budget per project, and "-" when unassigned', async () => {
    getCostCenterProjectBudgets.mockResolvedValue([
      {
        ...assigned,
        budgets: [
          { budget_category: 'platform', max_budget: 100, current_spending: 30 },
          { budget_category: 'cli', max_budget: 50, current_spending: 10 },
        ],
      },
      unassigned,
    ])
    renderManager()

    await waitFor(() => expect(screen.getByTestId('budgets-team-1')).toHaveTextContent('Total'))
    const cell = screen.getByTestId('budgets-team-1')
    expect(cell).toHaveTextContent('$40.00 / $150.00')
    expect(cell).toHaveTextContent('$30.00 / $100.00')
    expect(cell).toHaveTextContent('$10.00 / $50.00')
    expect(getCostCenterProjectBudgets).toHaveBeenCalledWith('cc-1')

    expect(screen.getByTestId('budgets-team-2')).toHaveTextContent('-')
    expect(screen.getByTestId('budgets-team-2')).not.toHaveTextContent('$0')
  })

  it('describes each category in a hover tooltip', async () => {
    getCostCenterProjectBudgets.mockResolvedValue([
      {
        ...assigned,
        budgets: [
          {
            budget_category: 'platform',
            budget_duration: '7d',
            max_budget: 100,
            soft_budget: 80,
            current_spending: 40,
            member_count: 3,
            allocated_member_budget_total: 90,
          },
        ],
      },
    ])
    const { container } = renderManager()

    await screen.findByTestId('budgets-team-1')
    expect(
      container.querySelector(
        '[data-tooltip-content="Spend: $40.00 · Soft: $80.00 · Duration: 7d · Members: 3 · Allocated total: $90.00"]'
      )
    ).not.toBeNull()
  })

  it('has no Used or Reset period column', async () => {
    getCostCenterProjectBudgets.mockResolvedValue([assigned, unassigned])
    renderManager()

    await screen.findByTestId('budgets-team-1')
    expect(screen.queryByText('Used')).not.toBeInTheDocument()
    expect(screen.queryByText('Reset period')).not.toBeInTheDocument()
    expect(screen.queryByText('40%')).not.toBeInTheDocument()
  })

  it('shows partial spend, and "-" only when spend is unknown', async () => {
    getCostCenterProjectBudgets.mockResolvedValue([
      {
        ...assigned,
        spend_partial: true,
        budgets: assigned.budgets.map((budget) => ({ ...budget, spend_partial: true })),
      },
      { ...assigned, project_name: 'team-2', current_spending: null },
    ])
    renderManager()

    await waitFor(() =>
      expect(screen.getByTestId('budgets-team-1')).toHaveTextContent('$40.00 / $100.00')
    )
    expect(screen.getByTestId('budgets-team-2')).toHaveTextContent('- / $100.00')
  })

  it('renders the budget cards only for an expanded row', async () => {
    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )
    expect(screen.queryByTestId('budget-cards')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('toggle-team-2'))
    expect(within(screen.getByTestId('budget-cards')).getByText('team-2')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('toggle-team-2'))
    expect(screen.queryByTestId('budget-cards')).not.toBeInTheDocument()
  })

  it('shows an error message when budgets fail to load', async () => {
    getCostCenterProjectBudgets.mockRejectedValue(new Error('boom'))
    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    expect(await screen.findByText(/Failed to load project budgets/)).toBeInTheDocument()
  })

  it('skips the budget fetch and expand control when budget management is off', () => {
    getCostCenterProjectBudgets.mockClear()
    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled={false}
      />
    )

    expect(getCostCenterProjectBudgets).not.toHaveBeenCalled()
    expect(screen.queryByTestId('toggle-team-2')).not.toBeInTheDocument()
  })
})

describe('CostCenterProjectsManager creator name', () => {
  it('shows the creator name, and an em dash when it is missing or blank', () => {
    const projects = [
      { ...createProject('p-named'), created_by: 'uuid-1', created_by_name: 'Jane Doe' },
      { ...createProject('p-null'), created_by: 'uuid-2', created_by_name: null },
      { ...createProject('p-blank'), created_by: 'uuid-3', created_by_name: '   ' },
      { ...createProject('p-empty'), created_by: 'uuid-4', created_by_name: '' },
    ]

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    expect(screen.getByTestId('creator-p-named')).toHaveTextContent('Jane Doe')
    expect(screen.getByTestId('creator-p-null')).toHaveTextContent('—')
    expect(screen.getByTestId('creator-p-blank')).toHaveTextContent('—')
    expect(screen.getByTestId('creator-p-empty')).toHaveTextContent('—')
    expect(screen.queryByText('uuid-1')).not.toBeInTheDocument()
  })

  it('searches by creator name and not by creator ID', async () => {
    const projects = [
      { ...createProject('alpha'), created_by: 'uuid-1', created_by_name: 'Jane Doe' },
      { ...createProject('beta'), created_by: 'uuid-2', created_by_name: 'Bob Smith' },
    ]
    const user = userEvent.setup()

    render(
      <CostCenterProjectsManager
        costCenterId="cc-1"
        projects={projects}
        isBudgetManagementEnabled
      />
    )

    const search = screen.getByTestId('search-input')
    await user.type(search, 'Jane')
    expect(screen.getByTestId('project-alpha')).toBeInTheDocument()
    expect(screen.queryByTestId('project-beta')).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'uuid-1')
    expect(screen.queryByTestId('project-alpha')).not.toBeInTheDocument()
    expect(screen.queryByTestId('project-beta')).not.toBeInTheDocument()
  })
})
