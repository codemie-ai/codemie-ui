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

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockPatch = vi.fn()
const mockDelete = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))

describe('projectsStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('indexProjects', () => {
    it('fetches projects and stores them in state', async () => {
      const mockProjects = [
        { name: 'project-alpha', description: 'First project' },
        { name: 'project-beta', description: 'Second project' },
      ]
      mockGet.mockResolvedValue({
        json: async () => ({
          data: mockProjects,
          pagination: { page: 0, per_page: 10, total: 2 },
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.indexProjects()

      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(result).toHaveLength(2)
      expect(result[0].id).toBe('project-alpha')
      expect(result[0].name).toBe('project-alpha')
      expect(projectsStore.projects).toHaveLength(2)
    })

    it('uses name as id for each project', async () => {
      const mockProjects = [{ name: 'my-project', description: 'Test' }]
      mockGet.mockResolvedValue({
        json: async () => ({ data: mockProjects, pagination: {} }),
      })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.indexProjects()

      expect(result[0].id).toBe('my-project')
    })

    it('builds URL with default page and perPage params', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: {} }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects()

      const url = mockGet.mock.calls[0][0] as string
      expect(url).toContain('v1/projects')
      expect(url).toContain('page=0')
      expect(url).toContain('per_page=10')
    })

    it('includes search param in URL when provided', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: {} }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(0, 10, 'my-search')

      const url = mockGet.mock.calls[0][0] as string
      expect(url).toContain('search=my-search')
    })

    it('does not include search param when search is undefined', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: {} }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(0, 10, undefined)

      const url = mockGet.mock.calls[0][0] as string
      expect(url).not.toContain('search=')
    })

    it('updates pagination state from response', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({
          data: [],
          pagination: { page: 1, per_page: 5, total: 20 },
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(1, 5)

      expect(projectsStore.pagination.page).toBe(1)
      expect(projectsStore.pagination.perPage).toBe(5)
      expect(projectsStore.pagination.totalCount).toBe(20)
      expect(projectsStore.pagination.totalPages).toBe(4)
    })

    it('sets loading to false after successful fetch', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: {} }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects()

      expect(projectsStore.loading).toBe(false)
    })

    it('sets loading to false and throws on API error', async () => {
      mockGet.mockRejectedValue(new Error('Network error'))

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.indexProjects()).rejects.toThrow('Network error')
      expect(projectsStore.loading).toBe(false)
      expect(projectsStore.error).toContain('Failed to load projects')
    })

    it('handles empty data array in response', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: { page: 0, per_page: 10, total: 0 } }),
      })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.indexProjects()

      expect(result).toEqual([])
      expect(projectsStore.projects).toHaveLength(0)
    })
    it('serializes each cost-center ID as a repeated query parameter', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ data: [], pagination: {} }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(0, 10, undefined, undefined, undefined, false, {
        costCenterIds: [
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
        ],
      })

      const params = new URLSearchParams((mockGet.mock.calls[0][0] as string).split('?')[1])
      expect(params.getAll('cost_center_ids')).toEqual([
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ])
    })

    it('omits cost-center query parameters when no IDs are selected', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ data: [], pagination: {} }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(0, 10, undefined, undefined, undefined, false, {
        costCenterIds: [],
      })

      expect(mockGet.mock.calls[0][0]).not.toContain('cost_center_ids=')
    })

    it('sends cli_analytics_enabled=true when the option is set', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ data: [], pagination: {} }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(0, 10, undefined, undefined, undefined, false, {
        cliAnalyticsEnabled: true,
      })

      expect(mockGet.mock.calls[0][0]).toContain('cli_analytics_enabled=true')
    })

    it('omits cli_analytics_enabled when the option is absent or false', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ data: [], pagination: {} }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects()
      await projectsStore.indexProjects(0, 10, undefined, undefined, undefined, false, {
        cliAnalyticsEnabled: false,
      })

      expect(mockGet.mock.calls[0][0]).not.toContain('cli_analytics_enabled')
      expect(mockGet.mock.calls[1][0]).not.toContain('cli_analytics_enabled')
    })

    it('moves to the last remaining page when the requested page is past the end', async () => {
      mockGet
        .mockResolvedValueOnce({
          json: async () => ({ data: [], pagination: { page: 2, per_page: 10, total: 10 } }),
        })
        .mockResolvedValueOnce({
          json: async () => ({
            data: [{ name: 'first-page' }],
            pagination: { page: 0, per_page: 10, total: 10 },
          }),
        })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(2, 10)

      expect(mockGet.mock.calls[1][0]).toContain('page=0')
      expect(projectsStore.projects.map((p) => p.name)).toEqual(['first-page'])
      expect(projectsStore.pagination).toMatchObject({ page: 0, totalPages: 1, totalCount: 10 })
    })

    it('keeps the previous list and page when the corrective fetch fails', async () => {
      mockGet
        .mockResolvedValueOnce({
          json: async () => ({
            data: [{ name: 'kept' }],
            pagination: { page: 1, per_page: 10, total: 15 },
          }),
        })
        .mockResolvedValueOnce({
          json: async () => ({ data: [], pagination: { page: 1, per_page: 10, total: 10 } }),
        })
        .mockRejectedValueOnce(new Error('Network error'))

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(1, 10)
      await expect(projectsStore.indexProjects(1, 10)).rejects.toThrow('Network error')

      expect(projectsStore.projects.map((p) => p.name)).toEqual(['kept'])
      expect(projectsStore.pagination).toMatchObject({ page: 1, totalCount: 15 })
      expect(projectsStore.error).toContain('Network error')
    })

    it('keeps the requested page when it is still in range', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [], pagination: { page: 1, per_page: 10, total: 25 } }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.indexProjects(1, 10)

      expect(projectsStore.pagination).toMatchObject({ page: 1, totalPages: 3 })
    })

    it('does not let a stale out-of-range response move the page', async () => {
      let resolveOlder: (value: unknown) => void = () => undefined
      const older = new Promise((resolve) => {
        resolveOlder = resolve
      })
      mockGet.mockReturnValueOnce(older).mockResolvedValueOnce({
        json: async () => ({ data: [], pagination: { page: 0, per_page: 10, total: 25 } }),
      })

      const { projectsStore } = await import('@/store/projects')
      const olderRequest = projectsStore.indexProjects(3, 10)
      await projectsStore.indexProjects(0, 10)
      resolveOlder({
        json: async () => ({ data: [], pagination: { page: 3, per_page: 10, total: 5 } }),
      })
      await olderRequest

      expect(projectsStore.pagination.page).toBe(0)
    })

    it('keeps the newest response when an older request settles last', async () => {
      let resolveOlder: (value: unknown) => void = () => undefined
      const older = new Promise((resolve) => {
        resolveOlder = resolve
      })
      mockGet.mockReturnValueOnce(older).mockResolvedValueOnce({
        json: async () => ({ data: [{ name: 'filtered' }], pagination: { total: 1 } }),
      })

      const { projectsStore } = await import('@/store/projects')
      const olderRequest = projectsStore.indexProjects()
      await projectsStore.indexProjects(0, 10, undefined, undefined, undefined, false, {
        costCenterIds: ['11111111-1111-4111-8111-111111111111'],
      })
      resolveOlder({
        json: async () => ({
          data: [{ name: 'stale-a' }, { name: 'stale-b' }],
          pagination: { total: 2 },
        }),
      })
      await olderRequest

      expect(projectsStore.projects.map((project) => project.name)).toEqual(['filtered'])
      expect(projectsStore.pagination.totalCount).toBe(1)
      expect(projectsStore.loading).toBe(false)
    })
  })

  describe('createProject', () => {
    it('posts to the correct endpoint with project data', async () => {
      const projectData = { name: 'new-project', description: 'A new project' }
      mockPost.mockResolvedValue({
        json: async () => ({ name: 'new-project', description: 'A new project' }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.createProject(projectData)

      expect(mockPost).toHaveBeenCalledWith('v1/projects', projectData, {
        skipErrorHandling: true,
      })
    })

    it('adds the new project to the beginning of the list', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({ name: 'newest-project', description: 'Just created' }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [{ id: 'old-project', name: 'old-project' }]
      await projectsStore.createProject({ name: 'newest-project' })

      expect(projectsStore.projects[0].name).toBe('newest-project')
      expect(projectsStore.projects[0].id).toBe('newest-project')
    })

    it('increments totalCount on successful creation', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({ name: 'counter-project' }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.pagination.totalCount = 5
      await projectsStore.createProject({ name: 'counter-project' })

      expect(projectsStore.pagination.totalCount).toBe(6)
    })

    it('returns the created project with id set to name', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({ name: 'returned-project', description: 'desc' }),
      })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.createProject({ name: 'returned-project' })

      expect(result.id).toBe('returned-project')
      expect(result.name).toBe('returned-project')
    })

    it('never sends cli_analytics_enabled on create, even when the caller passes it (EPMCDME-16025)', async () => {
      mockPost.mockResolvedValue({ json: async () => ({ name: 'new-project' }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.createProject({ name: 'new-project', cli_analytics_enabled: true })

      const body = JSON.parse(JSON.stringify(mockPost.mock.calls[0][1]))
      expect(body).not.toHaveProperty('cli_analytics_enabled')
      expect(body).toHaveProperty('name', 'new-project')
    })

    it('sets loading to false and throws on API error', async () => {
      mockPost.mockRejectedValue(new Error('Server error'))

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.createProject({ name: 'fail-project' })).rejects.toThrow(
        'Server error'
      )
      expect(projectsStore.loading).toBe(false)
    })
  })

  describe('updateProject', () => {
    it('patches to the correct endpoint with updated data', async () => {
      const updateData = { name: 'updated-name', description: 'Updated description' }
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'updated-name', description: 'Updated description' }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', updateData)

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        {
          name: 'updated-name',
          display_name: undefined,
          clear_display_name: undefined,
          description: 'Updated description',
          clear_description: undefined,
          cost_center_id: undefined,
          clear_cost_center: undefined,
          enforce_member_spend_limits: undefined,
          chargeback_enabled: undefined,
          chargeback_attribution: undefined,
        },
        { skipErrorHandling: true }
      )
    })

    it.each([
      ['true', true],
      ['false', false],
    ])(
      'S6 sends cli_analytics_enabled in the PATCH body when passed as %s (EPMCDME-16025)',
      async (_l, value) => {
        mockPatch.mockResolvedValue({ json: async () => ({ name: 'my-project' }) })

        const { projectsStore } = await import('@/store/projects')
        await projectsStore.updateProject('my-project', {
          name: 'my-project',
          cli_analytics_enabled: value,
        })

        const body = JSON.parse(JSON.stringify(mockPatch.mock.calls[0][1]))
        expect(body.cli_analytics_enabled).toBe(value)
      }
    )

    it('S6 leaves cli_analytics_enabled out of the PATCH body when not passed (EPMCDME-16025)', async () => {
      mockPatch.mockResolvedValue({ json: async () => ({ name: 'my-project' }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', { name: 'my-project' })

      const body = JSON.parse(JSON.stringify(mockPatch.mock.calls[0][1]))
      expect(body).not.toHaveProperty('cli_analytics_enabled')
    })

    it('includes display_name in the update payload', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'my-project', display_name: 'My Project' }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        name: 'my-project',
        display_name: 'My Project',
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        expect.objectContaining({ display_name: 'My Project' }),
        { skipErrorHandling: true }
      )
    })

    it('sends clear_display_name and omits display_name when clearing (EPMCDME-13486)', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'my-project', display_name: null }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        name: 'my-project',
        display_name: null,
        clear_display_name: true,
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        expect.objectContaining({ display_name: undefined, clear_display_name: true }),
        { skipErrorHandling: true }
      )
    })

    it('sends clear_description and omits description when clearing (EPMCDME-14336)', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'my-project', description: null }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        name: 'my-project',
        description: undefined,
        clear_description: true,
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        expect.objectContaining({ description: undefined, clear_description: true }),
        { skipErrorHandling: true }
      )
    })

    it('omits clear_description when not set (EPMCDME-14336)', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'my-project', description: 'text' }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        name: 'my-project',
        description: 'text',
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        expect.objectContaining({ description: 'text', clear_description: undefined }),
        { skipErrorHandling: true }
      )
    })

    it('passes budget tracking flag in update payload', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'my-project',
          enforce_member_spend_limits: true,
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        enforce_member_spend_limits: true,
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        {
          name: undefined,
          display_name: undefined,
          clear_display_name: undefined,
          description: undefined,
          clear_description: undefined,
          cost_center_id: undefined,
          clear_cost_center: undefined,
          enforce_member_spend_limits: true,
          chargeback_enabled: undefined,
          chargeback_attribution: undefined,
        },
        { skipErrorHandling: true }
      )
    })

    it('includes chargeback fields in the update payload (EPMCDME-14404)', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'my-project',
          chargeback_enabled: true,
          chargeback_attribution: 'cost_center',
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('my-project', {
        chargeback_enabled: true,
        chargeback_attribution: 'cost_center',
      })

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/my-project',
        expect.objectContaining({
          chargeback_enabled: true,
          chargeback_attribution: 'cost_center',
        }),
        { skipErrorHandling: true }
      )
    })

    it('updates the matching project in the projects array', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'my-project', description: 'New description' }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [
        { id: 'my-project', name: 'my-project', description: 'Old description' },
        { id: 'other-project', name: 'other-project' },
      ]
      await projectsStore.updateProject('my-project', {
        name: 'my-project',
        description: 'New description',
      })

      expect(projectsStore.projects[0].description).toBe('New description')
      expect(projectsStore.projects[1].name).toBe('other-project')
    })

    it('URL-encodes project id for special characters', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'project with spaces' }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateProject('project with spaces', { name: 'project with spaces' })

      const url = mockPatch.mock.calls[0][0] as string
      expect(url).toContain('project%20with%20spaces')
    })

    it('returns the updated project with id set to name', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({ name: 'renamed-project', description: 'Updated' }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [{ id: 'old-name', name: 'old-name' }]
      const result = await projectsStore.updateProject('old-name', { name: 'renamed-project' })

      expect(result.id).toBe('renamed-project')
    })

    it('sets loading to false and throws on API error', async () => {
      mockPatch.mockRejectedValue(new Error('Update failed'))

      const { projectsStore } = await import('@/store/projects')
      await expect(
        projectsStore.updateProject('my-project', { name: 'my-project' })
      ).rejects.toThrow('Update failed')
      expect(projectsStore.loading).toBe(false)
    })
  })

  describe('deleteProject', () => {
    it('deletes to the correct endpoint', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.deleteProject('project-to-delete')

      expect(mockDelete).toHaveBeenCalledWith('v1/projects/project-to-delete')
    })

    it('removes the deleted project from the projects array', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [
        { id: 'project-to-delete', name: 'project-to-delete' },
        { id: 'keep-this', name: 'keep-this' },
      ]
      await projectsStore.deleteProject('project-to-delete')

      expect(projectsStore.projects).toHaveLength(1)
      expect(projectsStore.projects[0].id).toBe('keep-this')
    })

    it('decrements totalCount on successful deletion', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [{ id: 'delete-me', name: 'delete-me' }]
      projectsStore.pagination.totalCount = 3
      await projectsStore.deleteProject('delete-me')

      expect(projectsStore.pagination.totalCount).toBe(2)
    })

    it('sets error and throws on API error', async () => {
      mockDelete.mockRejectedValue(new Error('Delete failed'))

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.deleteProject('my-project')).rejects.toThrow('Delete failed')
      expect(projectsStore.error).toContain('Failed to delete project')
    })

    it('sets loading to false after error', async () => {
      mockDelete.mockRejectedValue(new Error('Delete failed'))

      const { projectsStore } = await import('@/store/projects')
      try {
        await projectsStore.deleteProject('my-project')
      } catch {
        // expected
      }
      expect(projectsStore.loading).toBe(false)
    })
  })

  describe('assignUserToProject', () => {
    it('posts to the correct assignment endpoint', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({}),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.assignUserToProject('my-project', 'user-123', true)

      expect(mockPost).toHaveBeenCalledWith('v1/projects/my-project/assignment', {
        user_id: 'user-123',
        is_admin: true,
      })
    })

    it('URL-encodes project name in assignment endpoint', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({}),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.assignUserToProject('project with spaces', 'user-123', false)

      const url = mockPost.mock.calls[0][0] as string
      expect(url).toContain('project%20with%20spaces')
    })

    it('sends is_admin false for non-admin assignment', async () => {
      mockPost.mockResolvedValue({
        json: async () => ({}),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.assignUserToProject('my-project', 'user-456', false)

      expect(mockPost).toHaveBeenCalledWith(expect.any(String), {
        user_id: 'user-456',
        is_admin: false,
      })
    })

    it('sets error and throws on API error', async () => {
      mockPost.mockRejectedValue(new Error('Assignment failed'))

      const { projectsStore } = await import('@/store/projects')
      await expect(
        projectsStore.assignUserToProject('my-project', 'user-123', false)
      ).rejects.toThrow('Assignment failed')
      expect(projectsStore.error).toContain('Failed to assign user to project')
    })
  })

  describe('updateUserProjectAssignment', () => {
    it('puts to the correct user assignment endpoint', async () => {
      mockPut.mockResolvedValue({
        json: async () => ({}),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateUserProjectAssignment('my-project', 'user-123', true)

      expect(mockPut).toHaveBeenCalledWith('v1/projects/my-project/assignment/user-123', {
        is_admin: true,
      })
    })

    it('sends is_admin true for promotion to admin', async () => {
      mockPut.mockResolvedValue({
        json: async () => ({}),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateUserProjectAssignment('my-project', 'user-123', true)

      expect(mockPut).toHaveBeenCalledWith(expect.any(String), { is_admin: true })
    })

    it('sets error and throws on API error', async () => {
      mockPut.mockRejectedValue(new Error('Update assignment failed'))

      const { projectsStore } = await import('@/store/projects')
      await expect(
        projectsStore.updateUserProjectAssignment('my-project', 'user-123', false)
      ).rejects.toThrow('Update assignment failed')
      expect(projectsStore.error).toContain('Failed to update user assignment')
    })
  })

  describe('removeUserFromProject', () => {
    it('deletes to the correct user assignment endpoint', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.removeUserFromProject('my-project', 'user-123')

      expect(mockDelete).toHaveBeenCalledWith('v1/projects/my-project/assignment/user-123')
    })

    it('URL-encodes both project name and user id', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.removeUserFromProject('my project', 'user@example.com')

      const url = mockDelete.mock.calls[0][0] as string
      expect(url).toContain('my%20project')
      expect(url).toContain('user%40example.com')
    })

    it('sets error and throws on API error', async () => {
      mockDelete.mockRejectedValue(new Error('Remove failed'))

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.removeUserFromProject('my-project', 'user-123')).rejects.toThrow(
        'Remove failed'
      )
      expect(projectsStore.error).toContain('Failed to remove user from project')
    })

    it('sets loading to false after successful removal', async () => {
      mockDelete.mockResolvedValue(undefined)

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.removeUserFromProject('my-project', 'user-123')

      expect(projectsStore.loading).toBe(false)
    })
  })

  describe('bulkSetDefaultProject', () => {
    it('posts user ids to the encoded default-assignment endpoint and returns the body', async () => {
      mockPost.mockResolvedValue({ json: async () => ({ project: 'my project', updated: 2 }) })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.bulkSetDefaultProject('my project', ['u1', 'u2'])

      expect(mockPost).toHaveBeenCalledWith(
        'v1/projects/my%20project/assignments/default',
        { user_ids: ['u1', 'u2'] },
        { skipErrorHandling: true }
      )
      expect(result).toEqual({ project: 'my project', updated: 2 })
    })

    it('toasts the updated count once on success', async () => {
      const toaster = (await import('@/utils/toaster')).default
      mockPost.mockResolvedValue({ json: async () => ({ project: 'p', updated: 3 }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.bulkSetDefaultProject('p', ['u1', 'u2', 'u3'])

      expect(toaster.success).toHaveBeenCalledTimes(1)
      expect(toaster.success).toHaveBeenCalledWith('Default project set for 3 user(s)')
      expect(toaster.error).not.toHaveBeenCalled()
    })

    it('toasts the server message once and rethrows the API error', async () => {
      const toaster = (await import('@/utils/toaster')).default
      const apiError = Object.assign(new Error('conflict'), {
        parsedError: { message: 'Project is deleted' },
      })
      mockPost.mockRejectedValue(apiError)

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.bulkSetDefaultProject('p', ['u1'])).rejects.toBe(apiError)
      expect(toaster.error).toHaveBeenCalledTimes(1)
      expect(toaster.error).toHaveBeenCalledWith('Project is deleted')
      expect(toaster.success).not.toHaveBeenCalled()
      expect(projectsStore.loading).toBe(false)
    })

    it('records the server message as the store error and uses the error message as fallback', async () => {
      const toaster = (await import('@/utils/toaster')).default
      const { projectsStore } = await import('@/store/projects')

      mockPost.mockRejectedValueOnce({ parsedError: { message: 'Project is deleted' } })
      await expect(projectsStore.bulkSetDefaultProject('p', ['u1'])).rejects.toBeDefined()
      expect(projectsStore.error).toBe('Project is deleted')

      mockPost.mockRejectedValueOnce(new Error('boom'))
      await expect(projectsStore.bulkSetDefaultProject('p', ['u1'])).rejects.toThrow('boom')
      expect(projectsStore.error).toBe('boom')
      expect(toaster.error).toHaveBeenLastCalledWith('boom')
    })

    it('falls back to a generic message when the error carries none', async () => {
      const toaster = (await import('@/utils/toaster')).default
      mockPost.mockRejectedValue({})

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.bulkSetDefaultProject('p', ['u1'])).rejects.toBeDefined()
      expect(projectsStore.error).toBe('Failed to set default project')
      expect(toaster.error).toHaveBeenCalledWith('Failed to set default project')
    })

    it('allows exactly 100 users', async () => {
      mockPost.mockResolvedValue({ json: async () => ({ project: 'p', updated: 100 }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.bulkSetDefaultProject(
        'p',
        Array.from({ length: 100 }, (_, i) => `u${i}`)
      )
      expect(mockPost).toHaveBeenCalledTimes(1)
    })

    it('rejects 101 users with a toast and without a request', async () => {
      const toaster = (await import('@/utils/toaster')).default

      const { projectsStore } = await import('@/store/projects')
      await expect(
        projectsStore.bulkSetDefaultProject(
          'p',
          Array.from({ length: 101 }, (_, i) => `u${i}`)
        )
      ).rejects.toThrow(/100/)
      expect(mockPost).not.toHaveBeenCalled()
      expect(toaster.error).toHaveBeenCalledTimes(1)
      expect(toaster.error).toHaveBeenCalledWith(expect.stringContaining('100'))
      expect(projectsStore.error).toEqual(expect.stringContaining('100'))
      expect(projectsStore.loading).toBe(false)
    })

    it('resets a previous error before a request, including when the limit rejects it', async () => {
      const { projectsStore } = await import('@/store/projects')
      projectsStore.error = 'stale'
      mockPost.mockResolvedValue({ json: async () => ({ project: 'p', updated: 1 }) })
      await projectsStore.bulkSetDefaultProject('p', ['u1'])
      expect(projectsStore.error).toBeNull()

      projectsStore.error = 'stale'
      await expect(
        projectsStore.bulkSetDefaultProject(
          'p',
          Array.from({ length: 101 }, (_, i) => `u${i}`)
        )
      ).rejects.toThrow()
      expect(projectsStore.error).not.toBe('stale')
    })
  })

  describe('getProject', () => {
    it('lets the global error handler run by default', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ name: 'p1' }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.getProject('p1')

      expect(mockGet).toHaveBeenCalledWith('v1/projects/p1', { skipErrorHandling: false })
    })

    it('skips the global error handler when silent', async () => {
      mockGet.mockResolvedValue({ json: async () => ({ name: 'admin@codemie.ai' }) })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.getProject('admin@codemie.ai', true, true)

      expect(mockGet).toHaveBeenCalledWith('v1/projects/admin%40codemie.ai?include_spending=true', {
        skipErrorHandling: true,
      })
    })
  })

  describe('updateAllowedModels', () => {
    it('should call PATCH endpoint with allowed_models payload', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'test-project',
          allowed_models: ['model-1', 'model-2'],
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateAllowedModels('test-project', ['model-1', 'model-2'])

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/test-project/allowed-models',
        {
          allowed_models: ['model-1', 'model-2'],
        },
        { skipErrorHandling: true }
      )
    })

    it('should update cached project data after successful update', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'test-project',
          allowed_models: ['model-1'],
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.projects = [
        { id: 'test-project', name: 'test-project', description: '' } as any,
      ]
      await projectsStore.updateAllowedModels('test-project', ['model-1'])

      const updated = projectsStore.projects.find((p) => p.id === 'test-project')
      expect((updated as any)?.allowed_models).toEqual(['model-1'])
    })

    it('should update selectedProject if it matches', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'test-project',
          allowed_models: ['model-1'],
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      projectsStore.selectedProject = {
        id: 'test-project',
        name: 'test-project',
        description: '',
      } as any
      await projectsStore.updateAllowedModels('test-project', ['model-1'])

      expect((projectsStore.selectedProject as any)?.allowed_models).toEqual(['model-1'])
    })

    it('should URL-encode project name for special characters', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'project with spaces',
          allowed_models: ['model-1'],
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateAllowedModels('project with spaces', ['model-1'])

      const url = mockPatch.mock.calls[0][0] as string
      expect(url).toContain('project%20with%20spaces')
    })

    it('should accept null for allowed_models (all models allowed)', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'test-project',
          allowed_models: null,
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      await projectsStore.updateAllowedModels('test-project', null)

      expect(mockPatch).toHaveBeenCalledWith(
        'v1/projects/test-project/allowed-models',
        {
          allowed_models: null,
        },
        { skipErrorHandling: true }
      )
    })

    it('should throw error when PATCH fails', async () => {
      mockPatch.mockRejectedValue(new Error('Network error'))

      const { projectsStore } = await import('@/store/projects')
      await expect(projectsStore.updateAllowedModels('test-project', ['model-1'])).rejects.toThrow(
        'Network error'
      )
      expect(projectsStore.loading).toBe(false)
    })

    it('should set error message on API failure', async () => {
      mockPatch.mockRejectedValue(new Error('Update failed'))

      const { projectsStore } = await import('@/store/projects')
      try {
        await projectsStore.updateAllowedModels('test-project', ['model-1'])
      } catch {
        // expected
      }
      expect(projectsStore.error).toContain('Failed to update allowed models')
    })

    it('should return the updated project with id set to name', async () => {
      mockPatch.mockResolvedValue({
        json: async () => ({
          name: 'test-project',
          allowed_models: ['model-1'],
        }),
      })

      const { projectsStore } = await import('@/store/projects')
      const result = await projectsStore.updateAllowedModels('test-project', ['model-1'])

      expect((result as any).id).toBe('test-project')
      expect((result as any).allowed_models).toEqual(['model-1'])
    })
  })
})
