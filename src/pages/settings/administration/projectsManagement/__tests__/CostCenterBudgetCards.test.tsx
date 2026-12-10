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

import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import CostCenterBudgetCards from '../CostCenterBudgetCards'

// helpers.ts imports @/router which cascades into the a2ui build-time failure.
vi.mock('@/utils/helpers', () => ({
  formatDateTime: (d: string | null) => d ?? '',
  formatCurrency: (v: number | null) => (v == null ? '—' : `$${v.toFixed(2)}`),
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ push: vi.fn() }),
}))

const assignedRow = {
  project_name: 'alpha',
  budget_state: 'assigned',
  current_spending: 40,
  budget_limit: 100,
  total_percent: 40,
  budgets: [
    {
      budget_category: 'platform',
      soft_budget: 80,
      max_budget: 100,
      member_count: 3,
      allocated_member_budget_total: 90,
      current_spending: 40,
    },
  ],
}

const unassignedRow = {
  project_name: 'beta',
  budget_state: 'unassigned',
  current_spending: 0,
  budget_limit: null,
  total_percent: 0,
  budgets: [],
}

describe('CostCenterBudgetCards', () => {
  it('renders the three category cards for an assigned project', () => {
    const { container } = render(
      <CostCenterBudgetCards status="ready" projectName="alpha" row={assignedRow as any} />
    )

    expect(screen.getAllByText(/^\$40(\.00)?$/)).toHaveLength(1)
    expect(screen.getAllByText(/\/ \$100/)).toHaveLength(1)
    expect(screen.getAllByText(/not assigned/)).toHaveLength(2)
    expect(container.textContent).not.toMatch(/reset/i)
  })

  it('explains spend left by removed budgets on an unassigned project', () => {
    render(
      <CostCenterBudgetCards
        status="ready"
        projectName="beta"
        row={{ ...unassignedRow, current_spending: 12.5 } as any}
      />
    )
    expect(screen.getByText(/\$12\.50 of this project's spend/)).toBeInTheDocument()
  })

  it('explains only the uncovered part when another budget remains', () => {
    render(
      <CostCenterBudgetCards
        status="ready"
        projectName="alpha"
        row={{ ...assignedRow, current_spending: 55 } as any}
      />
    )
    expect(screen.getByText(/\$15\.00 of this project's spend/)).toBeInTheDocument()
  })

  it('shows every category as not assigned for an unassigned project, never $0', () => {
    const { container } = render(
      <CostCenterBudgetCards status="ready" projectName="beta" row={unassignedRow as any} />
    )

    expect(screen.getAllByText(/not assigned/)).toHaveLength(3)
    expect(container.textContent).not.toMatch(/\$0/)
  })

  it('shows a pending sync card, never $0, for a category whose budget has not synced', () => {
    const unsyncedItem = {
      budget_category: 'cli',
      soft_budget: 0,
      max_budget: 0,
      member_count: 0,
      allocated_member_budget_total: 0,
      current_spending: null,
      unsynced_count: 1,
    }
    const mixed = { ...assignedRow, budgets: [...assignedRow.budgets, unsyncedItem] }
    const { container, rerender } = render(
      <CostCenterBudgetCards status="ready" projectName="alpha" row={mixed as any} />
    )

    expect(screen.getAllByText(/pending sync/)).toHaveLength(1)
    expect(screen.getAllByText(/\/ \$100/)).toHaveLength(1)
    expect(screen.getAllByText(/not assigned/)).toHaveLength(1)
    expect(container.textContent).not.toMatch(/\$0/)

    // Its only budget is unsynced: the project is "unassigned" but the category is still pending.
    const onlyUnsynced = { ...unassignedRow, budgets: [unsyncedItem] }
    rerender(<CostCenterBudgetCards status="ready" projectName="beta" row={onlyUnsynced as any} />)

    expect(screen.getAllByText(/pending sync/)).toHaveLength(1)
    expect(screen.getAllByText(/not assigned/)).toHaveLength(2)
    expect(container.textContent).not.toMatch(/\$0/)
  })

  it('shows partial spend, as the project budget page and the rollup do', () => {
    const row = {
      ...assignedRow,
      spend_partial: true,
      budgets: [{ ...assignedRow.budgets[0], spend_partial: true }],
    }
    render(<CostCenterBudgetCards status="ready" projectName="alpha" row={row as any} />)

    expect(screen.getAllByText(/^\$40(\.00)?$/)).toHaveLength(1)
  })

  it('does not show spend reported unavailable', () => {
    const row = {
      ...assignedRow,
      budgets: [{ ...assignedRow.budgets[0], spend_unavailable: true }],
    }
    render(<CostCenterBudgetCards status="ready" projectName="alpha" row={row as any} />)

    expect(screen.queryByText(/^\$40(\.00)?$/)).not.toBeInTheDocument()
  })

  it('shows every category as not assigned while the row is missing', () => {
    render(<CostCenterBudgetCards status="ready" projectName="gamma" />)

    expect(screen.getAllByText(/not assigned/)).toHaveLength(3)
  })

  it('shows loading and unavailable states instead of "not assigned" until the fetch succeeds', () => {
    const { rerender } = render(<CostCenterBudgetCards status="loading" projectName="alpha" />)
    expect(screen.getByText('Loading budgets…')).toBeInTheDocument()
    expect(screen.queryByText(/not assigned/)).not.toBeInTheDocument()

    rerender(<CostCenterBudgetCards status="error" projectName="alpha" />)
    expect(screen.getByText('Budget unavailable')).toBeInTheDocument()
    expect(screen.queryByText(/not assigned/)).not.toBeInTheDocument()
  })
})
