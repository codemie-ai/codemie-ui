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

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import ProjectMembersManager from '@/pages/settings/administration/projectsManagement/ProjectMembersManager'
import { appInfoStore } from '@/store/appInfo'
import { userStore } from '@/store/user'
import { ProjectDetail } from '@/types/entity/projectManagement'

vi.mock('@/utils/toaster', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
  },
}))

const mockProject: ProjectDetail = {
  name: 'SCOR-GITS',
  description: 'Project description',
  project_type: 'shared',
  created_by: 'admin@epam.com',
  created_at: '2026-03-19T10:00:00Z',
  user_count: 3,
  admin_count: 1,
  cost_center_id: 'cc-1',
  cost_center_name: 'Cost Center',
  enforce_member_spend_limits: true,
  members: [],
}

const buildUser = (id: string, name: string, userType: string) => ({
  id,
  name,
  username: name,
  email: `${name}@test.com`,
  is_admin: false,
  is_active: true,
  user_type: userType,
  auth_source: 'local',
  last_login_at: null,
  projects: [{ name: 'SCOR-GITS', is_project_admin: false }],
  picture: null,
  date: null,
})

const regular = buildUser('u-1', 'alice', 'regular')
const regularBob = buildUser('u-2', 'bob', 'regular')
const account = buildUser('sa-1', 'api-scor-gits', 'service_account')
const allUsers = [regular, regularBob, account]

const chooseAccountType = async (label: 'Regular User' | 'Service Account') => {
  const input = document.getElementById('account-type-filter') as HTMLElement
  fireEvent.click(input.closest('.p-multiselect') ?? input)
  const panel = await waitFor(() => {
    const el = document.querySelector('.p-multiselect-panel') as HTMLElement
    expect(el).toBeTruthy()
    return el
  })
  fireEvent.click(within(panel).getByRole('option', { name: label, hidden: true }))
}

const tableCheckboxes = () => within(screen.getByRole('table')).getAllByRole('checkbox')

describe('ProjectMembersManager — service accounts', () => {
  let getUsers: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    vi.mocked(useVueRouter).mockReturnValue(mockRouterState as never)
    userStore.user = { userId: 'admin-1', isAdmin: true } as never
    // Bulk actions stay locked until app info has loaded.
    appInfoStore.isAppInfoLoaded = true
    getUsers = vi.fn(async ({ page, perPage, filters }: any) => {
      const data = filters?.user_type
        ? allUsers.filter((u) => u.user_type === filters.user_type)
        : allUsers
      return { data, pagination: { page, per_page: perPage, total: data.length } }
    })
    userStore.getUsers = getUsers as never
  })

  it('shows the Service account badge only on service account rows', async () => {
    render(<ProjectMembersManager project={mockProject} />)

    await waitFor(() => expect(screen.getByText('api-scor-gits@test.com')).toBeInTheDocument())
    expect(screen.getAllByRole('status', { name: 'Service account' })).toHaveLength(1)
  })

  it('shows every account by default and sends no user_type filter', async () => {
    render(<ProjectMembersManager project={mockProject} />)

    await waitFor(() => expect(screen.getByText('api-scor-gits@test.com')).toBeInTheDocument())
    expect(screen.getByText('alice@test.com')).toBeInTheDocument()
    expect(getUsers.mock.calls[0][0].filters.user_type).toBeUndefined()
  })

  it('requests only service accounts from the server when Account type is Service Account', async () => {
    render(<ProjectMembersManager project={mockProject} />)
    await waitFor(() => expect(getUsers).toHaveBeenCalled())

    await chooseAccountType('Service Account')

    await waitFor(() =>
      expect(getUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          filters: expect.objectContaining({ user_type: 'service_account' }),
        })
      )
    )
  })

  it('hides service accounts when Account type is Regular User', async () => {
    render(<ProjectMembersManager project={mockProject} />)
    await waitFor(() => expect(screen.getByText('api-scor-gits@test.com')).toBeInTheDocument())

    await chooseAccountType('Regular User')

    await waitFor(() => {
      expect(screen.getByText('alice@test.com')).toBeInTheDocument()
      expect(screen.queryByText('api-scor-gits@test.com')).not.toBeInTheDocument()
    })
  })

  it('selects only regular users, and recognises them as the full set, with select-all while Account type is Regular User', async () => {
    render(<ProjectMembersManager project={mockProject} />)
    await waitFor(() => expect(screen.getByText('api-scor-gits@test.com')).toBeInTheDocument())

    await chooseAccountType('Regular User')
    await waitFor(() =>
      expect(screen.queryByText('api-scor-gits@test.com')).not.toBeInTheDocument()
    )
    await waitFor(() => expect(screen.getByText('bob@test.com')).toBeInTheDocument())

    fireEvent.click(tableCheckboxes()[0])

    // "all selected" is true only when the table total equals the filtered count (2, not 3)
    await waitFor(() => expect(screen.getByText('2 selected')).toBeInTheDocument())
    expect(tableCheckboxes()[0]).toBeChecked()
  })

  it('shows every account again after Clear All', async () => {
    render(<ProjectMembersManager project={mockProject} />)
    await waitFor(() => expect(screen.getByText('api-scor-gits@test.com')).toBeInTheDocument())

    await chooseAccountType('Regular User')
    await waitFor(() =>
      expect(screen.queryByText('api-scor-gits@test.com')).not.toBeInTheDocument()
    )

    fireEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(await screen.findByText('api-scor-gits@test.com')).toBeInTheDocument()
  })
})
