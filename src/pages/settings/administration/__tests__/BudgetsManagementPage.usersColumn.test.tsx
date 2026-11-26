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

import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockUserStore, mockBudgetsStore } = vi.hoisted(() => ({
  mockUserStore: {
    user: null as null | { isAdmin: boolean; isMaintainer: boolean; isAuditor: boolean },
  },
  mockBudgetsStore: {
    budgets: [
      {
        budget_id: 'budget-1',
        name: 'Budget One',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
        user_count: 0,
      },
      {
        budget_id: 'budget-2',
        name: 'Budget Two',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
        user_count: 5,
      },
    ],
    pagination: { page: 1, perPage: 20, pages: 1, totalCount: 2 },
    loading: false,
    syncing: false,
    listBudgets: vi.fn().mockResolvedValue(undefined),
  },
}))

let mockIsUserManagementEnabled = true

// setupTests.tsx globally mocks @/hooks/useVueRouter for every test; this suite needs the
// real hook (per plan) so resolve()/findRouteObject() actually walk the mocked router routes.
vi.unmock('@/hooks/useVueRouter')

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('valtio', () => ({
  proxy: (obj: unknown) => obj,
  useSnapshot: vi.fn((store: unknown) => store),
  subscribe: vi.fn(() => vi.fn()),
}))
// `src/hooks/useVueRouter.tsx` reads the router through `getRouter()` from this module, so the
// real useVueRouter()/resolve() can walk `routes` via findRouteObject.
vi.mock('@/routerInstance', () => ({
  getRouter: () => ({
    routes: [{ id: 'administration-users', path: '/settings/administration/users' }],
    state: { matches: [], location: { pathname: '/' } },
    navigate: vi.fn(),
  }),
}))
vi.mock('@/store/user', () => ({ userStore: mockUserStore }))
vi.mock('@/store/budgets', () => ({ budgetsStore: mockBudgetsStore }))
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}))
vi.mock('@/utils/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/featureFlags')>()
  return { ...actual, isUserManagementEnabled: () => mockIsUserManagementEnabled }
})
vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ content }: any) => <div>{content}</div>,
}))
vi.mock('@/pages/settings/administration/components/BudgetModal', () => ({
  default: () => null,
}))
vi.mock('@/components/form/Select/Select', () => ({ default: () => null }))
vi.mock('@/components/NavigationMore/NavigationMore', () => ({ default: () => null }))
vi.mock('@/assets/icons/edit.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/plus-filled.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/refresh.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/user-outline.svg?react', () => ({
  default: (props: any) => <svg data-testid="user-icon" {...props} />,
}))

const renderPage = async () => {
  const { default: BudgetsManagementPage } = await import(
    '@/pages/settings/administration/BudgetsManagementPage'
  )
  render(
    <MemoryRouter>
      <BudgetsManagementPage />
    </MemoryRouter>
  )
}

describe('BudgetsManagementPage — users column', () => {
  const originalBudgets = mockBudgetsStore.budgets

  beforeEach(() => {
    mockIsUserManagementEnabled = true
    mockBudgetsStore.budgets = originalBudgets
  })

  it('renders a clickable tile with the real count for admin, count scoped inside the link', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links).toHaveLength(2)
    expect(links[1]).toHaveTextContent('5')
    expect(within(links[1]).getByTestId('user-icon')).toBeInTheDocument()
  })

  it('renders a clickable "0" tile when user_count is 0, count scoped inside the link', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links[0]).toHaveTextContent('0')
  })

  it('renders "0" when user_count is null or omitted entirely', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    mockBudgetsStore.budgets = [
      {
        budget_id: 'budget-null',
        name: 'Budget Null',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
        user_count: null,
      },
      {
        budget_id: 'budget-omitted',
        name: 'Budget Omitted',
        soft_budget: 10,
        max_budget: 20,
        budget_duration: 'monthly',
        budget_category: 'platform',
      },
    ] as any
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveTextContent(/^0$/)
    expect(links[1]).toHaveTextContent(/^0$/)
  })

  it('builds the link href as /settings/administration/users?budgets=<budget_id>', async () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false, isAuditor: false }
    await renderPage()
    const links = screen.getAllByRole('link', { name: 'Users assigned to this budget' })
    expect(links[0]).toHaveAttribute('href', '/settings/administration/users?budgets=budget-1')
    expect(links[1]).toHaveAttribute('href', '/settings/administration/users?budgets=budget-2')
  })

  it('maintainer also sees the column', async () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: true, isAuditor: false }
    await renderPage()
    expect(screen.getAllByRole('link', { name: 'Users assigned to this budget' })).toHaveLength(2)
  })

  it('auditor never sees the column, but the rest of the table still renders', async () => {
    mockUserStore.user = { isAdmin: false, isMaintainer: false, isAuditor: true }
    await renderPage()
    expect(
      screen.queryByRole('link', { name: 'Users assigned to this budget' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Budget One')).toBeInTheDocument()
    expect(screen.getByText('Budget Two')).toBeInTheDocument()
  })

  it('hides the column for every role when isUserManagementEnabled is false, but the rest of the table still renders', async () => {
    mockIsUserManagementEnabled = false
    mockUserStore.user = { isAdmin: true, isMaintainer: true, isAuditor: false }
    await renderPage()
    expect(
      screen.queryByRole('link', { name: 'Users assigned to this budget' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Budget One')).toBeInTheDocument()
    expect(screen.getByText('Budget Two')).toBeInTheDocument()
  })
})
