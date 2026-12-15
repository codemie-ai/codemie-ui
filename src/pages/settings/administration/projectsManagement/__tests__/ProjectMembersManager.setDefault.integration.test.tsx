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

// Import order matters: @/test-utils/integration must evaluate BEFORE @/store/* imports.
// eslint-disable-next-line import/order
import '@/test-utils/integration'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import ProjectMembersManager from '@/pages/settings/administration/projectsManagement/ProjectMembersManager'
import { analyticsStore } from '@/store/analytics'
import { appInfoStore } from '@/store/appInfo'
import { projectBudgetsStore } from '@/store/projectBudgets'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import { ProjectType } from '@/types/entity/project'
import type { ProjectDetail } from '@/types/entity/projectManagement'
import toaster from '@/utils/toaster'

vi.mock('@/utils/enterpriseEdition', () => ({ isEnterpriseEdition: vi.fn(() => false) }))
vi.mock('@/utils/toaster', () => ({ default: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }))

const LABEL = /set project budget as default/i

const project: ProjectDetail = {
  name: 'Alpha',
  description: '',
  project_type: ProjectType.SHARED,
  created_by: 'owner-1',
  created_at: '2026-01-01T00:00:00Z',
  user_count: 1,
  admin_count: 1,
  cost_center_id: null,
  cost_center_name: null,
  enforce_member_spend_limits: false,
  members: [],
}

const member = {
  id: 'u-1',
  name: 'Jane Doe',
  username: 'jane',
  email: 'jane@epam.com',
  is_admin: false,
  is_active: true,
  user_type: 'INTERNAL',
  auth_source: 'local',
  last_login_at: null,
  projects: [{ name: 'Alpha', is_project_admin: false }],
  picture: null,
  date: null,
}

const renderManager = (props: Record<string, unknown> = {}, proj: ProjectDetail = project) =>
  render(
    <MemoryRouter>
      <ProjectMembersManager project={proj} hasAssignedBudget {...props} />
    </MemoryRouter>
  )

const openRowMenu = async () => {
  const trigger = await screen.findByRole('button', { name: /more options/i })
  await userEvent.setup().click(trigger)
}

const asUser = (user: Record<string, unknown>) => {
  userStore.user = { userId: 'me', ...user } as never
}

describe('ProjectMembersManager — set project budget as default (row menu)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.idpManagedEnabled = false
    appInfoStore.isAppInfoLoaded = true
    asUser({ isAdmin: true })
    userStore.getUsers = vi.fn().mockResolvedValue({
      data: [member],
      pagination: { page: 0, per_page: 10, total: 1 },
    })
    vi.spyOn(projectBudgetsStore, 'listProjectBudgets').mockResolvedValue([])
  })

  it.each([
    ['platform admin', { isAdmin: true }],
    ['platform admin without maintainer flag', { isAdmin: true, isMaintainer: false }],
    ['project admin', { isAdmin: false, applicationsAdmin: ['Alpha'] }],
  ])('shows the item for %s', async (_label, user) => {
    asUser(user)
    renderManager()
    await openRowMenu()
    expect(await screen.findByRole('menuitem', { name: LABEL })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /override budgets/i })).not.toBeInTheDocument()
  })

  it.each([
    ['maintainer only', { isAdmin: false, isMaintainer: true }],
    ['plain member', { isAdmin: false }],
  ])('hides the item for %s', async (_label, user) => {
    asUser(user)
    renderManager()
    await screen.findByText('Jane Doe')
    const trigger = screen.queryByRole('button', { name: /more options/i })
    if (trigger) await userEvent.setup().click(trigger)
    expect(screen.queryByRole('menuitem', { name: LABEL })).not.toBeInTheDocument()
  })

  it('hides the item when no budget is assigned', async () => {
    renderManager({ hasAssignedBudget: false })
    await openRowMenu()
    expect(screen.queryByRole('menuitem', { name: LABEL })).not.toBeInTheDocument()
  })

  it('hides the item on a personal project', async () => {
    renderManager({}, { ...project, project_type: ProjectType.PERSONAL })
    await openRowMenu()
    expect(screen.queryByRole('menuitem', { name: LABEL })).not.toBeInTheDocument()
  })

  it('keeps the item visible when IDP manages membership', async () => {
    appInfoStore.idpManagedEnabled = true
    renderManager()
    await openRowMenu()
    expect(await screen.findByRole('menuitem', { name: LABEL })).toBeInTheDocument()
  })

  it('sends the row user and adds no toast of its own on success', async () => {
    const spy = vi
      .spyOn(projectsStore, 'bulkSetDefaultProject')
      .mockResolvedValue({ project: 'Alpha', updated: 1 })
    renderManager()
    await openRowMenu()
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(spy).toHaveBeenCalledWith('Alpha', ['u-1']))
    expect(toaster.success).not.toHaveBeenCalled()
  })

  it('adds no toast of its own on failure', async () => {
    const spy = vi.spyOn(projectsStore, 'bulkSetDefaultProject').mockRejectedValue({
      parsedError: { message: 'Project is deleted' },
    })
    renderManager()
    await openRowMenu()
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: LABEL }))

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    expect(toaster.error).not.toHaveBeenCalled()
  })
})

describe('ProjectMembersManager — other Members-tab items unchanged per role', () => {
  const budgets = [
    {
      budget_id: 'budget-1',
      name: 'Platform budget',
      project_name: 'Alpha',
      budget_category: 'platform',
      soft_budget: 400,
      max_budget: 500,
      budget_duration: 'monthly',
      provider_sync_status: null,
      member_count: 1,
      allocated_member_budget_total: 500,
      member_allocations: [],
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.idpManagedEnabled = false
    appInfoStore.isAppInfoLoaded = true
    userStore.getUsers = vi.fn().mockResolvedValue({
      data: [member],
      pagination: { page: 0, per_page: 10, total: 1 },
    })
    vi.spyOn(projectBudgetsStore, 'listProjectBudgets').mockResolvedValue([])
    vi.spyOn(analyticsStore, 'fetchProjectMemberSpending').mockResolvedValue({
      data: { rows: [] },
    } as never)
  })

  const menuItemNames = () =>
    screen
      .queryAllByRole('menuitem')
      .map((el) => el.textContent?.trim() ?? '')
      .filter((name) => !LABEL.test(name))

  // Budget column and row menu, rendered with the budgets the page passes to the manager.
  const rowSnapshot = async (
    user: Record<string, unknown>,
    hasAssignedBudget: boolean,
    passedBudgets: typeof budgets | undefined
  ) => {
    asUser(user)
    const { unmount } = renderManager({ budgets: passedBudgets, hasAssignedBudget })
    await screen.findByText('Jane Doe')
    const budgetColumn = !!screen.queryByText('Budget Allocations')
    const trigger = screen.queryByRole('button', { name: /more options/i })
    if (trigger) await userEvent.setup().click(trigger)
    const rowItems = menuItemNames()
    unmount()
    return { budgetColumn, rowItems }
  }

  // The bulk bar exists only for viewers who can manage the project.
  const bulkItems = async (
    user: Record<string, unknown>,
    hasAssignedBudget: boolean,
    passedBudgets: typeof budgets | undefined
  ) => {
    asUser(user)
    const { unmount } = renderManager({ budgets: passedBudgets, hasAssignedBudget })
    await userEvent.setup().click(await screen.findByText('Jane Doe'))
    const selected = screen.queryByText('1 selected')
    let items: string[] | null = null
    if (selected) {
      const bar = selected.parentElement as HTMLElement
      await userEvent.setup().click(within(bar).getByRole('button', { name: /more options/i }))
      items = menuItemNames()
    }
    unmount()
    return items
  }

  type Expected = {
    passesBudgets: boolean
    budgetColumn: boolean
    rowItems: string[]
    bulk: string[] | null
  }

  // Fixed expectations: what each role saw before this change (hasAssignedBudget absent).
  const cases: [string, Record<string, unknown>, Expected][] = [
    [
      'maintainer only',
      { isAdmin: false, isMaintainer: true },
      // No actions column or selection: it is only added for platform admins and project admins.
      { passesBudgets: true, budgetColumn: true, rowItems: [], bulk: null },
    ],
    [
      'project admin',
      { isAdmin: false, applicationsAdmin: ['Alpha'] },
      {
        passesBudgets: true,
        budgetColumn: true,
        rowItems: ['Override budgets', 'Unassign from Project'],
        bulk: ['Change Role', 'Override budgets', 'Unassign from Project'],
      },
    ],
    [
      'plain member',
      { isAdmin: false },
      { passesBudgets: true, budgetColumn: true, rowItems: [], bulk: null },
    ],
    [
      'platform admin without the maintainer flag',
      { isAdmin: true, isMaintainer: false },
      {
        // The page passes this role no budgets (ProjectDetailsPage.tsx:282): no budget column, no
        // Override budgets.
        passesBudgets: false,
        budgetColumn: false,
        rowItems: ['Details', 'Unassign from Project'],
        bulk: ['Change Role', 'Unassign from Project'],
      },
    ],
  ]

  it.each(cases)(
    '%s: row menu, bulk menu and budget column do not depend on hasAssignedBudget',
    async (_label, user, expected) => {
      const passedBudgets = expected.passesBudgets ? budgets : undefined
      const expectUnchanged = async (hasAssignedBudget: boolean) => {
        expect(await rowSnapshot(user, hasAssignedBudget, passedBudgets)).toEqual({
          budgetColumn: expected.budgetColumn,
          rowItems: expected.rowItems,
        })
        expect(await bulkItems(user, hasAssignedBudget, passedBudgets)).toEqual(expected.bulk)
      }
      await expectUnchanged(true)
      await expectUnchanged(false)
    }
  )
})
