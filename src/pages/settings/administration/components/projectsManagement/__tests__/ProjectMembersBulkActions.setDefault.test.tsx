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

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { projectsStore } from '@/store/projects'
import { UserListItem } from '@/types/entity/user'
import toaster from '@/utils/toaster'

import ProjectMembersBulkActions from '../ProjectMembersBulkActions'

vi.mock('@/utils/toaster', () => ({
  default: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))
vi.mock('../ChangeProjectRolePopup', () => ({ default: () => null }))
vi.mock('../UnassignFromProjectConfirmationPopup', () => ({ default: () => null }))
vi.mock('../BulkBudgetOverrideModal', () => ({ default: () => null }))

const makeUsers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `u-${i + 1}`,
    name: `User ${i + 1}`,
    email: `u${i + 1}@epam.com`,
  })) as UserListItem[]

const LABEL = 'Set project budget as default'

const renderBulk = (overrides: Record<string, unknown> = {}) => {
  const users = (overrides.selectedUsers as UserListItem[]) ?? makeUsers(2)
  const props = {
    projectName: 'Test Project',
    selectedUsers: users,
    currentUserId: 'me',
    canManageProject: true,
    isProjectAdmin: false,
    canManageBudgets: false,
    onClearSelection: vi.fn(),
    refresh: vi.fn(),
    onSuccess: vi.fn(),
    onOverrideModels: vi.fn(),
    budgets: [],
    budgetAllocationLookup: null,
    ...overrides,
  }
  render(<ProjectMembersBulkActions {...(props as any)} />)
  return { props, users }
}

const openMenu = (count: number) => {
  const bar = screen.getByText(`${count} selected`).parentElement as HTMLElement
  fireEvent.click(within(bar).getByRole('button', { name: /More options/ }))
}

describe('ProjectMembersBulkActions — set project budget as default', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Spies from earlier tests must not leak their mocked results into the real-store case
    vi.restoreAllMocks()
  })
  afterEach(cleanup)

  it('does not offer the item without the prop', () => {
    renderBulk()
    openMenu(2)
    expect(screen.queryByRole('menuitem', { name: LABEL })).not.toBeInTheDocument()
  })

  it('offers the item with the prop, also when membership is locked', () => {
    renderBulk({ canSetDefaultProject: true, membershipLocked: true })
    openMenu(2)
    expect(screen.getByRole('menuitem', { name: LABEL })).toBeInTheDocument()
  })

  it('sends the selected ids for the current project and clears selection, leaving the toast to the store', async () => {
    const spy = vi
      .spyOn(projectsStore, 'bulkSetDefaultProject')
      .mockResolvedValue({ project: 'Test Project', updated: 2 })
    const { props } = renderBulk({ canSetDefaultProject: true })

    openMenu(2)
    fireEvent.click(screen.getByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(props.onClearSelection).toHaveBeenCalledTimes(1))
    expect(spy).toHaveBeenCalledWith('Test Project', ['u-1', 'u-2'])
    expect(toaster.success).not.toHaveBeenCalled()
    expect(props.refresh).toHaveBeenCalledTimes(1)
  })

  it('keeps the selection on rejection without adding its own toast', async () => {
    const spy = vi.spyOn(projectsStore, 'bulkSetDefaultProject').mockRejectedValue({
      parsedError: { message: 'Project is deleted' },
    })
    const { props } = renderBulk({ canSetDefaultProject: true })

    openMenu(2)
    fireEvent.click(screen.getByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    expect(toaster.error).not.toHaveBeenCalled()
    expect(props.onClearSelection).not.toHaveBeenCalled()
  })

  it('keeps the selection when the store rejects 101 selected users', async () => {
    const spy = vi.spyOn(projectsStore, 'bulkSetDefaultProject')
    const { props } = renderBulk({ canSetDefaultProject: true, selectedUsers: makeUsers(101) })

    openMenu(101)
    fireEvent.click(screen.getByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    await expect(spy.mock.results[0].value).rejects.toThrow(/100/)
    expect(props.onClearSelection).not.toHaveBeenCalled()
  })

  it('sends the request for exactly 100 selected users', async () => {
    const spy = vi
      .spyOn(projectsStore, 'bulkSetDefaultProject')
      .mockResolvedValue({ project: 'Test Project', updated: 100 })
    renderBulk({ canSetDefaultProject: true, selectedUsers: makeUsers(100) })

    openMenu(100)
    fireEvent.click(screen.getByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
  })
})
