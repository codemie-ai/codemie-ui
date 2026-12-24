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

import { SKILL_INDEX_SCOPES } from '@/constants/skills'

const mockGet = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

const CATEGORIES_URL = 'v1/skills/categories'

describe('skillsStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getSkillsForProject', () => {
    it('sends project_with_marketplace scope in filters', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [] }),
      })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillsForProject('my-project')

      expect(mockGet).toHaveBeenCalledTimes(1)
      const url = mockGet.mock.calls[0][0] as string
      const filtersParam = decodeURIComponent(url.split('filters=')[1].split('&')[0])
      const filters = JSON.parse(filtersParam)

      expect(filters.scope).toBe(SKILL_INDEX_SCOPES.PROJECT_WITH_MARKETPLACE)
      expect(filters.project).toEqual(['my-project'])
    })

    it('includes search in filters when provided', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [] }),
      })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillsForProject('my-project', 'test-query')

      const url = mockGet.mock.calls[0][0] as string
      const filtersParam = decodeURIComponent(url.split('filters=')[1].split('&')[0])
      const filters = JSON.parse(filtersParam)

      expect(filters.search).toBe('test-query')
      expect(filters.scope).toBe('project_with_marketplace')
      expect(filters.project).toEqual(['my-project'])
    })

    it('does not include search in filters when not provided', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [] }),
      })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillsForProject('my-project')

      const url = mockGet.mock.calls[0][0] as string
      const filtersParam = decodeURIComponent(url.split('filters=')[1].split('&')[0])
      const filters = JSON.parse(filtersParam)

      expect(filters.search).toBeUndefined()
    })

    it('returns skills array from response', async () => {
      const mockSkills = [
        { id: '1', name: 'skill-one', description: 'First' },
        { id: '2', name: 'skill-two', description: 'Second' },
      ]
      mockGet.mockResolvedValue({
        json: async () => ({ data: mockSkills }),
      })

      const { skillsStore } = await import('@/store/skills')
      const result = await skillsStore.getSkillsForProject('my-project')

      expect(result).toEqual(mockSkills)
    })

    it('requests per_page=100', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ data: [] }),
      })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillsForProject('my-project')

      const url = mockGet.mock.calls[0][0] as string
      expect(url).toContain('per_page=100')
    })
  })

  describe('getSkillConfig', () => {
    it('calls GET v1/skills/config and returns config values', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ max_content_length: 50000, min_content_length: 100 }),
      })

      const { skillsStore } = await import('@/store/skills')
      const result = await skillsStore.getSkillConfig()

      expect(mockGet).toHaveBeenCalledWith('v1/skills/config')
      expect(result).toEqual({ max_content_length: 50000, min_content_length: 100 })
    })

    it('stores the config in skillsStore.skillConfig', async () => {
      mockGet.mockResolvedValue({
        json: async () => ({ max_content_length: 45000, min_content_length: 100 }),
      })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillConfig()

      expect(skillsStore.skillConfig).toEqual({
        max_content_length: 45000,
        min_content_length: 100,
      })
    })
  })

  describe('fetchSkillCategories', () => {
    it('stores and returns the list, passing the options to the request', async () => {
      const list = [{ value: 'c1', label: 'One' }]
      mockGet.mockResolvedValue({ json: async () => list })

      const { skillsStore } = await import('@/store/skills')
      const result = await skillsStore.fetchSkillCategories({ skipErrorHandling: true })

      expect(mockGet).toHaveBeenCalledWith(CATEGORIES_URL, { skipErrorHandling: true })
      expect(result).toEqual(list)
      expect(skillsStore.skillCategories).toEqual(list)
    })

    it('reads a list nested under data', async () => {
      const list = [{ value: 'c1', label: 'One' }]
      mockGet.mockResolvedValue({ json: async () => ({ data: { items: list } }) })

      const { skillsStore } = await import('@/store/skills')

      await expect(skillsStore.fetchSkillCategories()).resolves.toEqual(list)
    })

    it('rejects on a failed request', async () => {
      mockGet.mockRejectedValue(new Error('500'))

      const { skillsStore } = await import('@/store/skills')

      await expect(skillsStore.fetchSkillCategories()).rejects.toThrow('500')
    })

    it('rejects on a 200 body with no array and keeps the cached list', async () => {
      mockGet.mockResolvedValue({ json: async () => ({}) })

      const { skillsStore } = await import('@/store/skills')
      skillsStore.skillCategories = [{ value: 'keep', label: 'Keep' }]

      await expect(skillsStore.fetchSkillCategories()).rejects.toThrow()
      expect(skillsStore.skillCategories).toEqual([{ value: 'keep', label: 'Keep' }])
    })

    it('shows no error toast of its own when skipErrorHandling is set', async () => {
      mockGet.mockRejectedValue(new Error('500'))

      const { skillsStore } = await import('@/store/skills')
      const { default: toaster } = await import('@/utils/toaster')
      await expect(skillsStore.fetchSkillCategories({ skipErrorHandling: true })).rejects.toThrow()

      expect(mockGet).toHaveBeenCalledWith(CATEGORIES_URL, { skipErrorHandling: true })
      expect(toaster.error).not.toHaveBeenCalled()
    })
  })

  describe('getSkillCategories', () => {
    it.each([
      ['a 500', () => mockGet.mockRejectedValue(new Error('500'))],
      ['a body with no array', () => mockGet.mockResolvedValue({ json: async () => ({}) })],
    ])('resolves [] for %s', async (_name, arrange) => {
      arrange()
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { skillsStore } = await import('@/store/skills')

      await expect(skillsStore.getSkillCategories()).resolves.toEqual([])
    })

    it('leaves error handling on, so a failure still toasts through the api layer', async () => {
      mockGet.mockResolvedValue({ json: async () => [] })

      const { skillsStore } = await import('@/store/skills')
      await skillsStore.getSkillCategories()

      expect(mockGet).toHaveBeenCalledWith(CATEGORIES_URL, undefined)
    })
  })

  describe('indexSkills', () => {
    it('keeps the newest call result when responses resolve out of order', async () => {
      let resolveFirst: (value: unknown) => void = () => undefined
      mockGet
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve
            })
        )
        .mockResolvedValueOnce({ json: async () => ({ data: [{ id: 'new' }] }) })

      const { skillsStore } = await import('@/store/skills')
      skillsStore.skills = []
      const first = skillsStore.indexSkills({})
      const second = skillsStore.indexSkills({})
      await second
      resolveFirst({ json: async () => ({ data: [{ id: 'old' }] }) })
      await first

      expect(skillsStore.skills.map((skill) => skill.id)).toEqual(['new'])
      expect(skillsStore.loading).toBe(false)
    })

    it('keeps loading on while only an older call has settled', async () => {
      let resolveSecond: (value: unknown) => void = () => undefined
      mockGet
        .mockResolvedValueOnce({ json: async () => ({ data: [{ id: 'old' }] }) })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve
            })
        )

      const { skillsStore } = await import('@/store/skills')
      skillsStore.skills = []
      const first = skillsStore.indexSkills({})
      const second = skillsStore.indexSkills({})
      await first

      expect(skillsStore.loading).toBe(true)
      expect(skillsStore.skills).toEqual([])

      resolveSecond({ json: async () => ({ data: [{ id: 'new' }] }) })
      await second

      expect(skillsStore.skills.map((skill) => skill.id)).toEqual(['new'])
      expect(skillsStore.loading).toBe(false)
    })

    it('lets an older call that fails late leave the newest result, toast and loading alone', async () => {
      let rejectFirst: (reason: unknown) => void = () => undefined
      mockGet
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              rejectFirst = reject
            })
        )
        .mockResolvedValueOnce({ json: async () => ({ data: [{ id: 'new' }] }) })

      const { skillsStore } = await import('@/store/skills')
      const { default: toaster } = await import('@/utils/toaster')
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      skillsStore.skills = []
      const first = skillsStore.indexSkills({})
      const second = skillsStore.indexSkills({})
      await second
      rejectFirst(new Error('boom'))

      await expect(first).rejects.toThrow('boom')
      expect(skillsStore.skills.map((skill) => skill.id)).toEqual(['new'])
      expect(skillsStore.loading).toBe(false)
      expect(toaster.error).not.toHaveBeenCalled()
      expect(consoleError).not.toHaveBeenCalled()
    })
  })
})
