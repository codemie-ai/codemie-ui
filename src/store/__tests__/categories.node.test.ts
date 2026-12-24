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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'
import { categoriesStore } from '@/store/categories'
import { skillsStore } from '@/store/skills'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}))

const FRESH_LIST = [{ id: 'c2', name: 'Renamed', description: '' }]
const json = (body: unknown) => Promise.resolve({ json: () => Promise.resolve(body) })
const SKILL_LIST = [{ value: 'c2', label: 'Renamed' }]
const SKILLS_URL = 'v1/skills/categories'

const CHANGES: Array<[string, () => Promise<unknown>, keyof typeof api]> = [
  ['create', () => categoriesStore.createCategory({ name: 'New', description: '' }), 'post'],
  [
    'rename',
    () => categoriesStore.updateCategory('c2', { name: 'Renamed', description: '' }),
    'put',
  ],
  ['delete', () => categoriesStore.deleteCategory('c2'), 'delete'],
]

describe('categoriesStore keeps the assistant category list current', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    categoriesStore.categories = [{ id: 'c2', name: 'Old', description: '' }] as never
    categoriesStore.error = null
    categoriesStore.loading = false
    assistantsStore.assistantCategories = [{ id: 'stale', name: 'Stale', description: '' }] as never
    vi.mocked(api.post).mockImplementation(() => json({ id: 'c3', name: 'New' }) as never)
    vi.mocked(api.put).mockImplementation(() => json({ id: 'c2', name: 'Renamed' }) as never)
    vi.mocked(api.delete).mockImplementation(() => json({}) as never)
  })

  it.each(CHANGES)('re-fetches the list after %s', async (_name, change) => {
    vi.mocked(api.get).mockImplementation(() => json(FRESH_LIST) as never)

    await change()

    expect(api.get).toHaveBeenCalledWith('v1/assistants/categories', { skipErrorHandling: true })
    expect(assistantsStore.assistantCategories).toEqual(FRESH_LIST)
    expect(categoriesStore.loading).toBe(false)
  })

  it.each(CHANGES)(
    'still resolves after %s when the re-fetch fails, with no error state',
    async (_name, change) => {
      vi.mocked(api.get).mockImplementation(() => Promise.reject(new Error('boom')))

      await expect(change()).resolves.not.toThrow()

      expect(categoriesStore.error).toBeNull()
      expect(categoriesStore.loading).toBe(false)
    }
  )

  it.each(CHANGES)('also re-fetches the skills list after %s', async (_name, change) => {
    vi.mocked(api.get).mockImplementation(((url: string) =>
      json(url === SKILLS_URL ? SKILL_LIST : FRESH_LIST)) as never)
    skillsStore.skillCategories = [{ value: 'stale', label: 'Stale' }]

    await change()

    expect(api.get).toHaveBeenCalledWith(SKILLS_URL, { skipErrorHandling: true })
    expect(skillsStore.skillCategories).toEqual(SKILL_LIST)
    expect(assistantsStore.assistantCategories).toEqual(FRESH_LIST)
  })

  it.each(CHANGES)(
    'logs a failed skills re-fetch after %s without failing it or the assistants refresh',
    async (_name, change) => {
      vi.mocked(api.get).mockImplementation(((url: string) =>
        url === SKILLS_URL ? Promise.reject(new Error('skills down')) : json(FRESH_LIST)) as never)

      await expect(change()).resolves.not.toThrow()

      expect(console.error).toHaveBeenCalled()
      expect(assistantsStore.assistantCategories).toEqual(FRESH_LIST)
      expect(categoriesStore.error).toBeNull()
      expect(toaster.error).not.toHaveBeenCalled()
    }
  )

  it.each(CHANGES)('does not re-fetch when %s fails', async (_name, change, method) => {
    ;(api[method] as ReturnType<typeof vi.fn>).mockImplementation(() =>
      Promise.reject(new Error('nope'))
    )

    await expect(change()).rejects.toThrow('nope')

    expect(api.get).not.toHaveBeenCalled()
    expect(categoriesStore.error).toContain('nope')
  })
})
