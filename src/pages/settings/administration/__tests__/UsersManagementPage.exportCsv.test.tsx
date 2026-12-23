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
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import UsersManagementPage from '../UsersManagementPage'

const { mockUserStore, mockAppInfoStore, bulkActionsProps, mockFilters, mockBudgetFlag } =
  vi.hoisted(() => ({
    mockFilters: {
      search: 'jane',
      is_active: true,
      platform_role: undefined as unknown,
      budgets: ['budget-1'],
    },
    mockBudgetFlag: { enabled: false },
    mockUserStore: {
      user: { isAdmin: false, isMaintainer: false, isAuditor: false },
      getUsers: vi.fn(),
    },
    mockAppInfoStore: {
      getIdpProvider: vi.fn(() => 'local'),
      idpManagedEnabled: false,
      isAppInfoLoaded: true,
      configs: [] as unknown[],
      isConfigFetched: true,
      fetchCustomerConfig: vi.fn(),
    },
    bulkActionsProps: { current: null as any },
  }))

vi.mock('@/store/user', () => ({ userStore: mockUserStore }))
vi.mock('@/store/appInfo', () => ({ appInfoStore: mockAppInfoStore }))
vi.mock('@/hooks/useVueRouter')
vi.mock('@/hooks/useFeatureFlags', () => ({
  useBudgetManagementEnabled: () => [mockBudgetFlag.enabled],
}))
vi.mock('../usersManagement/hooks/useUsersManagementFilters', () => ({
  useUsersManagementFilters: () => ({
    filters: mockFilters,
    handleFilterChange: vi.fn(),
    highlightedUserId: null,
  }),
}))

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return { ...actual, useSnapshot: (store: any) => store }
})

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ content, rightContent }: any) => (
    <div data-testid="settings-layout">
      {rightContent}
      {content}
    </div>
  ),
}))

vi.mock('@/components/Table', () => ({ default: () => <div data-testid="table" /> }))

vi.mock('../usersManagement/components/UsersManagementFilters', () => ({
  default: () => <div data-testid="filters" />,
}))

vi.mock('../usersManagement/components/UsersManagementBulkActions', () => ({
  default: (props: any) => {
    bulkActionsProps.current = props
    return <div data-testid="bulk-actions" />
  },
}))

vi.mock('../usersManagement/components/popups/UserDetailsPopup', () => ({ default: () => null }))
vi.mock('../usersManagement/components/popups/ResetBudgetPopup', () => ({ default: () => null }))
vi.mock('../components/BudgetAssignmentsModal', () => ({ default: () => null }))
vi.mock('../usersManagement/components/UserProjectSpendingTable', () => ({
  default: () => null,
  clearSpendingCache: vi.fn(),
}))
vi.mock('../usersManagement/components/popups/CreateUserPopup', () => ({ default: () => null }))

const renderPage = async (user: {
  isAdmin: boolean
  isMaintainer: boolean
  isAuditor: boolean
}) => {
  mockUserStore.user = user
  render(<UsersManagementPage />)
  await waitFor(() => expect(mockUserStore.getUsers).toHaveBeenCalled())
}

describe('UsersManagementPage - CSV export entry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    bulkActionsProps.current = null
    mockBudgetFlag.enabled = false
    mockUserStore.getUsers.mockResolvedValue({
      data: [],
      pagination: { page: 0, per_page: 10, total: 0 },
    })
  })

  it('allows the export for a plain administrator and passes the filters', async () => {
    await renderPage({ isAdmin: true, isMaintainer: false, isAuditor: false })

    expect(screen.getByTestId('bulk-actions')).toBeInTheDocument()
    expect(bulkActionsProps.current.canExport).toBe(true)
    expect(bulkActionsProps.current.filters).toEqual({
      search: 'jane',
      is_active: true,
      platform_role: null,
      budgets: [],
    })
  })

  it('passes the budget filter through when the user can view budgets', async () => {
    mockBudgetFlag.enabled = true
    await renderPage({ isAdmin: true, isMaintainer: false, isAuditor: false })

    expect(bulkActionsProps.current.filters).toEqual({
      search: 'jane',
      is_active: true,
      platform_role: null,
      budgets: ['budget-1'],
    })
  })

  it('does not allow the export for an administrator who is also a maintainer', async () => {
    await renderPage({ isAdmin: true, isMaintainer: true, isAuditor: false })

    expect(screen.getByTestId('bulk-actions')).toBeInTheDocument()
    expect(bulkActionsProps.current.canExport).toBe(false)
  })

  it('does not allow the export for an administrator who is also an auditor', async () => {
    await renderPage({ isAdmin: true, isMaintainer: false, isAuditor: true })

    expect(screen.getByTestId('bulk-actions')).toBeInTheDocument()
    expect(bulkActionsProps.current.canExport).toBe(false)
  })

  it('shows no bulk actions at all to someone who is not an administrator', async () => {
    await renderPage({ isAdmin: false, isMaintainer: false, isAuditor: false })

    expect(screen.queryByTestId('bulk-actions')).not.toBeInTheDocument()
    expect(bulkActionsProps.current).toBeNull()
  })
})
