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

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { userStore } from '@/store/user'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

vi.mock('@/components/appLevel/AutoPopupManager', () => ({ default: () => null }))

const baseUser = {
  user_id: 'u1',
  email: 'test@example.com',
  name: 'Test User',
  username: 'testuser',
  is_admin: false,
  is_maintainer: false,
  user_type: 'INTERNAL',
  applications: ['p1'],
}

const mockMember = () =>
  mockAPI('GET', 'v1/user', { ...baseUser, applications_admin: [], projects: [] })

const mockProjectAdmin = () =>
  mockAPI('GET', 'v1/user', {
    ...baseUser,
    applications_admin: ['p1'],
    projects: [{ name: 'p1', display_name: 'P One', is_project_admin: true }],
  })

const mockPlatformAdmin = () =>
  mockAPI('GET', 'v1/user', { ...baseUser, is_admin: true, applications_admin: [], projects: [] })

const openNew = (query: Record<string, string> = {}) => {
  mockRouterState.currentRoute.value = {
    path: '/schedulers/new',
    name: 'scheduler-new',
    params: {},
    query,
    hash: '',
  }
  return renderPage('/schedulers/new')
}

const scopeButton = (name: 'User' | 'Project') => screen.findByRole('button', { name })

const expectScope = async (name: 'User' | 'Project') => {
  const button = await scopeButton(name)
  await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
}

beforeEach(() => {
  userStore.user = null
  mockAPI('GET', 'v1/config', [])
})

describe('NewSchedulerPage (/schedulers/new)', () => {
  it('renders the New Scheduler title without a Credential Type field', async () => {
    mockProjectAdmin()
    openNew()
    await expectScope('User')
    expect(screen.getAllByText('New Scheduler').length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Credential Type')).not.toBeInTheDocument()
  })

  it.each([
    ['member', mockMember, undefined, 'User'],
    ['member', mockMember, 'project', 'User'],
    ['project admin', mockProjectAdmin, undefined, 'User'],
    ['project admin', mockProjectAdmin, 'user', 'User'],
    ['project admin', mockProjectAdmin, 'project', 'Project'],
    ['platform admin', mockPlatformAdmin, 'project', 'Project'],
  ] as const)('opens for a %s with ?scope=%s at %s', async (_role, mockUser, scope, expected) => {
    mockUser()
    openNew(scope ? { scope } : {})
    await expectScope(expected)
  })

  it('lets a project admin switch scope inside the form', async () => {
    mockProjectAdmin()
    openNew({ scope: 'user' })
    await expectScope('User')

    await userEvent.setup().click(await scopeButton('Project'))

    await expectScope('Project')
  })

  it('does not let a member switch to Project', async () => {
    mockMember()
    openNew()
    await expectScope('User')

    await userEvent.setup().click(await scopeButton('Project'))

    expect(await scopeButton('Project')).toHaveAttribute('aria-disabled', 'true')
    await expectScope('User')
  })
})
