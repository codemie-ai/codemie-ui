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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ProjectRole } from '@/types/entity/project'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockDelete = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    redirectHandler: null,
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))

vi.mock('@/utils/user', () => ({
  formatUserOptions: vi.fn((users) => users.map((u: any) => ({ label: u.name, value: u.id }))),
}))

describe('userStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getUserById', () => {
    it('silent does not toast on failure and still rethrows; default still toasts', async () => {
      const { userStore } = await import('@/store/user')
      const toaster = (await import('@/utils/toaster')).default
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mockGet.mockRejectedValue(new Error('nope'))

      await expect(userStore.getUserById('u1', { silent: true })).rejects.toThrow('nope')
      expect(toaster.error).not.toHaveBeenCalled()

      await expect(userStore.getUserById('u1')).rejects.toThrow('nope')
      expect(toaster.error).toHaveBeenCalledWith('Failed to fetch user')
    })
  })

  describe('getUserProjects', () => {
    it('returns all projects as ProjectOption objects when adminOnly is false', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: ['proj-a', 'proj-b'],
        applicationsAdmin: [],
        projects: [
          { name: 'proj-b', display_name: 'Project B', is_project_admin: false },
          { name: 'proj-a', display_name: 'Project A', is_project_admin: true },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects()

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({ name: 'proj-a', display_name: 'Project A' })
      expect(result[1]).toEqual({ name: 'proj-b', display_name: 'Project B' })
    })

    it('returns only admin projects when adminOnly is true', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: ['admin-proj'],
        projects: [
          { name: 'admin-proj', display_name: 'Admin Project', is_project_admin: true },
          { name: 'regular-proj', display_name: null, is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects(true)

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('admin-proj')
    })

    it('includes display_name in returned ProjectOption objects', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [{ name: 'proj-x', display_name: 'X Project', is_project_admin: false }],
        picture: null,
      } as any

      const result = userStore.getUserProjects()

      expect(result[0]).toMatchObject({ name: 'proj-x', display_name: 'X Project' })
    })

    it('returns empty array when user has no projects', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [],
        picture: null,
      } as any

      const result = userStore.getUserProjects()
      expect(result).toEqual([])
    })

    it('returns empty array when user is null', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = null

      const result = userStore.getUserProjects()
      expect(result).toEqual([])
    })

    it('sorts projects alphabetically by name', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'zzz', display_name: null, is_project_admin: false },
          { name: 'aaa', display_name: null, is_project_admin: false },
          { name: 'mmm', display_name: null, is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects()

      expect(result.map((p: { name: string }) => p.name)).toEqual(['aaa', 'mmm', 'zzz'])
    })

    it('filters by name query when display_name is set (EPMCDME-13637)', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'epm-fdeg', display_name: 'FDE Group', is_project_admin: false },
          { name: 'epm-other', display_name: 'Other Team', is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects(false, 'fdeg')

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('epm-fdeg')
    })

    it('filters by display_name query (regression guard)', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'epm-fdeg', display_name: 'FDE Group', is_project_admin: false },
          { name: 'epm-other', display_name: 'Other Team', is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects(false, 'fde group')

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('epm-fdeg')
    })

    it('returns all projects when query is empty', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'proj-a', display_name: 'Alpha', is_project_admin: false },
          { name: 'proj-b', display_name: 'Beta', is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = userStore.getUserProjects(false, '')

      expect(result).toHaveLength(2)
    })
  })

  describe('getAdminProjects', () => {
    it('merges user projects with admin API results, deduplicating by name', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: true,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [{ name: 'shared-proj', display_name: 'Shared', is_project_admin: true }],
        picture: null,
      } as any

      mockGet.mockResolvedValue({
        json: async () => ({
          applications: [
            { name: 'shared-proj', displayName: 'Shared' },
            { name: 'admin-only', displayName: 'Admin Only' },
          ],
        }),
      })

      const result = await userStore.getAdminProjects('shar')

      // shared-proj from user projects should appear once, admin-only added from API
      expect(result.filter((p: { name: string }) => p.name === 'shared-proj')).toHaveLength(1)
      const adminOnly = result.find((p: { name: string }) => p.name === 'admin-only')
      // API returns displayName (camelCase) - it must be normalized to display_name
      expect(adminOnly).toMatchObject({ name: 'admin-only', display_name: 'Admin Only' })
    })

    it('returns user projects when API call fails', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: true,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [{ name: 'fallback-proj', display_name: 'Fallback', is_project_admin: true }],
        picture: null,
      } as any

      mockGet.mockRejectedValue(new Error('Network error'))

      const result = await userStore.getAdminProjects('fallback')

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('fallback-proj')
    })
  })

  describe('getDefaultProject', () => {
    it('returns the name of the first project', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'first-proj', display_name: 'First', is_project_admin: false },
          { name: 'second-proj', display_name: null, is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = await userStore.getDefaultProject()

      expect(result).toBe('first-proj')
    })

    it('returns the project marked as default, wherever it is in the list', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        isAdmin: false,
        projects: [
          { name: 'alpha', is_project_admin: false, is_default: false },
          { name: 'zebra', is_project_admin: false, is_default: true },
        ],
      } as any

      expect(await userStore.getDefaultProject()).toBe('zebra')
    })

    it('returns null when user has no projects', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [],
        picture: null,
      } as any

      const result = await userStore.getDefaultProject()

      expect(result).toBeNull()
    })
  })

  describe('getProjects', () => {
    it('delegates to getAdminProjects when user is admin', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: true,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [],
        picture: null,
      } as any

      mockGet.mockResolvedValue({
        json: async () => ({ applications: [{ name: 'admin-proj', display_name: null }] }),
      })

      const result = await userStore.getProjects('admin')

      expect(mockGet).toHaveBeenCalled()
      expect(Array.isArray(result)).toBe(true)
    })

    it('delegates to getAdminProjects when user is auditor (EPMCDME-10930)', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuditor: true,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [],
        picture: null,
      } as any

      mockGet.mockResolvedValue({
        json: async () => ({ applications: [{ name: 'admin-proj', display_name: null }] }),
      })

      const result = await userStore.getProjects('admin')

      expect(mockGet).toHaveBeenCalled()
      expect(Array.isArray(result)).toBe(true)
    })

    it('auditor adminOnly list keeps only applicationsAdmin projects and skips the admin API', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        isAdmin: false,
        isAuditor: true,
        applications: [],
        applicationsAdmin: ['p1'],
        projects: [
          { name: 'p1', display_name: 'P One', is_project_admin: false },
          { name: 'p2', display_name: 'P Two', is_project_admin: true },
        ],
      } as any

      const result = await userStore.getProjects('', true)

      expect(result).toEqual([{ name: 'p1', display_name: 'P One' }])
      expect(mockGet).not.toHaveBeenCalledWith(expect.stringContaining('v1/admin/applications'))
    })

    it('auditor without adminOnly still gets the admin projects list', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        isAdmin: false,
        isAuditor: true,
        applications: [],
        applicationsAdmin: ['p1'],
        projects: [{ name: 'p1', display_name: 'P One', is_project_admin: false }],
      } as any
      mockGet.mockResolvedValue({
        json: async () => ({ applications: [{ name: 'other', displayName: null }] }),
      })

      await userStore.getProjects('admin', false)

      expect(mockGet).toHaveBeenCalled()
    })

    it('platform admin gets the admin projects list even with adminOnly', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        isAdmin: true,
        applications: [],
        applicationsAdmin: [],
        projects: [],
      } as any
      mockGet.mockResolvedValue({
        json: async () => ({ applications: [{ name: 'any', displayName: null }] }),
      })

      const result = await userStore.getProjects('admin', true)

      expect(mockGet).toHaveBeenCalled()
      expect(result.map((p) => p.name)).toContain('any')
    })

    it('delegates to getUserProjects when user is not admin', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [{ name: 'user-proj', display_name: 'User Proj', is_project_admin: false }],
        picture: null,
      } as any

      const result = await userStore.getProjects()

      expect(mockGet).not.toHaveBeenCalled()
      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('user-proj')
    })

    it('threads query to getUserProjects for non-admin (EPMCDME-13637)', async () => {
      const { userStore } = await import('@/store/user')
      userStore.user = {
        userId: 'u1',
        email: 'a@b.com',
        name: 'Alice',
        username: 'alice',
        isAdmin: false,
        isMaintainer: false,
        isAuthenticated: true,
        user_type: 'regular',
        applications: [],
        applicationsAdmin: [],
        projects: [
          { name: 'epm-fdeg', display_name: 'FDE Group', is_project_admin: false },
          { name: 'epm-other', display_name: 'Other Team', is_project_admin: false },
        ],
        picture: null,
      } as any

      const result = await userStore.getProjects('fdeg')

      expect(mockGet).not.toHaveBeenCalled()
      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('epm-fdeg')
    })
  })

  describe('getUsers — is_auditor filter mapping (EPMCDME-10930)', () => {
    it('sends is_auditor=true when platform_role is "auditor"', async () => {
      mockGet.mockResolvedValue({
        json: () => Promise.resolve({ data: [], pagination: { total: 0, page: 1, per_page: 20 } }),
      })

      const { userStore } = await import('@/store/user')
      await userStore.getUsers({ filters: { platform_role: 'auditor' } })

      const callUrl = mockGet.mock.calls[0][0] as string
      const filtersParam = new URLSearchParams(callUrl.split('?')[1]).get('filters')
      const parsed = JSON.parse(filtersParam ?? '{}')
      expect(parsed.is_auditor).toBe(true)
      expect(parsed.platform_role).toBeUndefined()
    })

    it('passes is_auditor directly when set explicitly', async () => {
      mockGet.mockResolvedValue({
        json: () => Promise.resolve({ data: [], pagination: { total: 0, page: 1, per_page: 20 } }),
      })

      const { userStore } = await import('@/store/user')
      await userStore.getUsers({ filters: { is_auditor: true } })

      const callUrl = mockGet.mock.calls[0][0] as string
      const filtersParam = new URLSearchParams(callUrl.split('?')[1]).get('filters')
      const parsed = JSON.parse(filtersParam ?? '{}')
      expect(parsed.is_auditor).toBe(true)
    })

    it('sends platform_role (not is_auditor) for other role values', async () => {
      mockGet.mockResolvedValue({
        json: () => Promise.resolve({ data: [], pagination: { total: 0, page: 1, per_page: 20 } }),
      })

      const { userStore } = await import('@/store/user')
      await userStore.getUsers({ filters: { platform_role: 'admin' } })

      const callUrl = mockGet.mock.calls[0][0] as string
      const filtersParam = new URLSearchParams(callUrl.split('?')[1]).get('filters')
      const parsed = JSON.parse(filtersParam ?? '{}')
      expect(parsed.platform_role).toBe('admin')
      expect(parsed.is_auditor).toBeUndefined()
    })
  })

  describe('setDefaultProject', () => {
    it('PUTs the default endpoint and resolves on success', async () => {
      const { userStore } = await import('@/store/user')
      mockPut.mockResolvedValue({ json: async () => ({ success: true }) })

      await userStore.setDefaultProject('user-1', 'proj-a')

      expect(mockPut).toHaveBeenCalledWith(
        'v1/admin/users/user-1/projects/proj-a/default',
        undefined,
        { skipErrorHandling: true }
      )
    })

    it('encodes the project name in the URL', async () => {
      const { userStore } = await import('@/store/user')
      mockPut.mockResolvedValue({ json: async () => ({ success: true }) })

      await userStore.setDefaultProject('user-1', 'proj a/b')

      expect(mockPut).toHaveBeenCalledWith(
        'v1/admin/users/user-1/projects/proj%20a%2Fb/default',
        undefined,
        { skipErrorHandling: true }
      )
    })

    it('rethrows on failure', async () => {
      const { userStore } = await import('@/store/user')
      mockPut.mockRejectedValue(new Error('boom'))

      await expect(userStore.setDefaultProject('user-1', 'proj-a')).rejects.toThrow('boom')
    })
  })

  describe('deactivateUser / reactivateUser / searchUsers (EPMCDME-13928)', () => {
    it('deactivateUser calls DELETE with skipErrorHandling and returns the body', async () => {
      const { userStore } = await import('@/store/user')
      mockDelete.mockResolvedValue({ json: async () => ({ message: 'ok' }) })

      const result = await userStore.deactivateUser('u1')

      expect(mockDelete).toHaveBeenCalledWith('v1/admin/users/u1', undefined, {
        skipErrorHandling: true,
      })
      expect(result).toEqual({ message: 'ok' })
    })

    it('reactivateUser calls POST reactivate with skipErrorHandling and returns the user', async () => {
      const { userStore } = await import('@/store/user')
      mockPost.mockResolvedValue({ json: async () => ({ id: 'u1', is_active: true }) })

      const result = await userStore.reactivateUser('u1')

      expect(mockPost).toHaveBeenCalledWith('v1/admin/users/u1/reactivate', undefined, {
        skipErrorHandling: true,
      })
      expect(result).toEqual({ id: 'u1', is_active: true })
    })

    it('deactivateUser and reactivateUser propagate rejection', async () => {
      const { userStore } = await import('@/store/user')
      mockDelete.mockRejectedValue(new Error('d-fail'))
      mockPost.mockRejectedValue(new Error('r-fail'))

      await expect(userStore.deactivateUser('u1')).rejects.toThrow('d-fail')
      await expect(userStore.reactivateUser('u1')).rejects.toThrow('r-fail')
    })

    it('searchUsers restricts results to active users', async () => {
      const { userStore } = await import('@/store/user')
      mockGet.mockResolvedValue({ json: async () => ({ data: [] }) })

      await userStore.searchUsers('ali', 10, 2)

      const params = new URLSearchParams((mockGet.mock.calls[0][0] as string).split('?')[1])
      expect(params.get('search')).toBe('ali')
      expect(params.get('per_page')).toBe('10')
      expect(params.get('page')).toBe('2')
      expect(JSON.parse(params.get('filters') ?? '{}')).toEqual({ is_active: true })
    })
  })
  describe('loadHostedApplicationsUsers', () => {
    it('asks for the creators of the given hosted scope, sorted by name', async () => {
      const { userStore } = await import('@/store/user')
      mockGet.mockResolvedValue({
        json: () =>
          Promise.resolve([
            { id: '2', username: 'zed', name: 'Zed' },
            { id: '1', username: 'amy', name: 'Amy' },
          ]),
      })

      const users = await userStore.loadHostedApplicationsUsers('marketplace')

      expect(mockGet).toHaveBeenCalledWith('v1/hosted-applications/users', {
        params: { scope: 'marketplace' },
      })
      expect(users.map((user) => user.name)).toEqual(['Amy', 'Zed'])
    })

    it('keeps the list when a creator has no name', async () => {
      const { userStore } = await import('@/store/user')
      mockGet.mockResolvedValue({
        json: () =>
          Promise.resolve([
            { id: '2', username: 'zed', name: 'Zed' },
            { id: '3', username: 'ghost', name: null },
            { id: '1', username: 'amy', name: 'Amy' },
          ]),
      })

      const users = await userStore.loadHostedApplicationsUsers('marketplace')

      expect(users.map((user) => user.id)).toEqual(['3', '1', '2'])
    })

    it('returns no users when the request fails', async () => {
      const { userStore } = await import('@/store/user')
      mockGet.mockRejectedValue(new Error('down'))

      await expect(userStore.loadHostedApplicationsUsers('mine')).resolves.toEqual([])
    })
  })

  describe('assignUsersToProjectBulk', () => {
    const responseBody = { results: [{ user_id: 'u1', action: 'assigned' }] }

    beforeEach(() => {
      mockPost.mockResolvedValue({ json: () => Promise.resolve(responseBody) })
    })

    it('posts the users to the assignments endpoint and returns the response body', async () => {
      const { userStore } = await import('@/store/user')

      const result = await userStore.assignUsersToProjectBulk(
        ['u1', 'u2'],
        'my project',
        ProjectRole.ADMINISTRATOR
      )

      expect(mockPost).toHaveBeenCalledWith(
        'v1/projects/my%20project/assignments',
        {
          users: [
            { user_id: 'u1', is_project_admin: true },
            { user_id: 'u2', is_project_admin: true },
          ],
        },
        { skipErrorHandling: true }
      )
      expect(result).toEqual(responseBody)
    })

    it('omits set_as_default unless the flag is set', async () => {
      const { userStore } = await import('@/store/user')

      await userStore.assignUsersToProjectBulk(['u1'], 'proj', 'user')
      await userStore.assignUsersToProjectBulk(['u1'], 'proj', 'user', false)

      expect(mockPost.mock.calls[0][1]).not.toHaveProperty('set_as_default')
      expect(mockPost.mock.calls[0][1].users[0].is_project_admin).toBe(false)
      expect(mockPost.mock.calls[1][1]).not.toHaveProperty('set_as_default')
    })

    it('sends set_as_default when the flag is set', async () => {
      const { userStore } = await import('@/store/user')

      await userStore.assignUsersToProjectBulk(['u1'], 'proj', 'user', true)

      expect(mockPost.mock.calls[0][1]).toMatchObject({ set_as_default: true })
    })

    it('rethrows request errors without showing a toast', async () => {
      const { userStore } = await import('@/store/user')
      const toaster = (await import('@/utils/toaster')).default
      mockPost.mockRejectedValue(new Error('boom'))

      const request = userStore.assignUsersToProjectBulk(['u1'], 'proj', 'user')

      await expect(request).rejects.toThrow('boom')
      expect(toaster.error).not.toHaveBeenCalled()
    })
  })

  describe('bulkAssignToProject', () => {
    const okResponse = { json: vi.fn().mockResolvedValue({}) }

    const getToaster = async () => (await import('@/utils/toaster')).default
    const getStore = async () => (await import('@/store/user')).userStore

    it('omits set_as_default when the flag is not set', async () => {
      mockPost.mockResolvedValue(okResponse)
      const userStore = await getStore()
      const toaster = await getToaster()

      await userStore.bulkAssignToProject(['u1', 'u2'], 'proj', 'user' as any)

      const body = mockPost.mock.calls[0][1]
      expect(body).not.toHaveProperty('set_as_default')
      expect(toaster.info).toHaveBeenCalledWith('Assigned 2 user(s) to project successfully')
    })

    it('sends set_as_default true when the flag is set', async () => {
      mockPost.mockResolvedValue(okResponse)
      const userStore = await getStore()
      const toaster = await getToaster()

      await userStore.bulkAssignToProject(['u1', 'u2'], 'proj', 'user' as any, true)

      expect(mockPost.mock.calls[0][1]).toHaveProperty('set_as_default', true)
      expect(toaster.info).toHaveBeenCalledWith('Assigned 2 user(s) to project and set as default')
    })

    it.each([
      [
        '403 string details',
        { parsedError: { message: 'm', details: 'Forbidden detail' } },
        'Forbidden detail',
      ],
      [
        '409 string details',
        { parsedError: { message: 'm', details: 'Already default' } },
        'Already default',
      ],
      [
        'object details falls back to message',
        { parsedError: { message: 'msg', details: { a: 1 } } },
        'msg',
      ],
      ['no parsedError uses error.message', { message: 'Network down' }, 'Network down'],
      ['nothing available uses generic text', {}, 'Failed to assign users to project'],
    ])('shows the right toast and rethrows: %s', async (_name, error, expected) => {
      mockPost.mockRejectedValue(error)
      const userStore = await getStore()
      const toaster = await getToaster()

      await expect(userStore.bulkAssignToProject(['u1'], 'proj', 'user' as any, true)).rejects.toBe(
        error
      )
      expect(toaster.error).toHaveBeenCalledWith(expected)
    })
  })
})
