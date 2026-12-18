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

import { favoritesStore } from '@/store/favorites'
import { ResourceType } from '@/types/entity/favorites'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

const mocks = vi.hoisted(() => ({
  putPreferences: vi.fn(),
  preferencesStore: { preferences: null as unknown, putPreferences: vi.fn() },
  assistantsStore: { assistants: [] as unknown[] },
  skillsStore: { skills: [] as unknown[] },
  workflowsStore: { workflows: [] as unknown[] },
  hostedApplicationsStore: {
    capabilities: { view: true } as { view: boolean } | null,
    ensureCapabilities: vi.fn(),
  },
  isHostedApplicationsEnabled: vi.fn(() => true),
  userStore: { user: { userId: 'user-1', user_type: 'regular' } },
}))

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/store/assistants', () => ({ assistantsStore: mocks.assistantsStore }))
vi.mock('@/store/preferences', () => ({ preferencesStore: mocks.preferencesStore }))
vi.mock('@/store/skills', () => ({ skillsStore: mocks.skillsStore }))
vi.mock('@/store/workflows', () => ({ workflowsStore: mocks.workflowsStore }))
vi.mock('@/store/hostedApplications', () => ({
  hostedApplicationsStore: mocks.hostedApplicationsStore,
  hostedAuthenticationGeneration: () => 0,
}))
vi.mock('@/utils/featureFlags', () => ({
  isHostedApplicationsEnabled: mocks.isHostedApplicationsEnabled,
}))
vi.mock('@/store/user', () => ({ userStore: mocks.userStore }))

describe('favoritesStore.addFavorite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.preferencesStore.putPreferences = mocks.putPreferences
    mocks.preferencesStore.preferences = {
      pinned_assistants: [],
      favorites: { assistants: ['a-0'], skills: [], workflows: [] },
    }
    mocks.assistantsStore.assistants = [{ id: 'a-1', name: 'One' }]
  })

  it('PUTs the updated favorites and leaves stored assistants unchanged for an assistant', async () => {
    await favoritesStore.addFavorite(ResourceType.ASSISTANT, 'a-1')

    expect(mocks.putPreferences).toHaveBeenCalledWith('user-1', {
      favorites: { assistants: ['a-0', 'a-1'], skills: [], workflows: [], hosted_applications: [] },
    })
    expect(mocks.assistantsStore.assistants).toEqual([{ id: 'a-1', name: 'One' }])
    expect(mocks.assistantsStore.assistants[0]).not.toHaveProperty('is_favorited')
  })
})

describe('favoritesStore hosted apps', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.preferencesStore.putPreferences = mocks.putPreferences
    mocks.preferencesStore.preferences = {
      pinned_assistants: [],
      favorites: { assistants: ['a-0'], skills: [], workflows: [] },
    }
    mocks.isHostedApplicationsEnabled.mockReturnValue(true)
    mocks.hostedApplicationsStore.capabilities = { view: true }
    favoritesStore.hostedApps = []
    favoritesStore.error = null
  })

  it('adds a hosted app under hosted_applications and keeps the other keys', async () => {
    await favoritesStore.addFavorite(ResourceType.HOSTED_APP, 'a1', 'App')

    expect(mocks.putPreferences).toHaveBeenCalledWith('user-1', {
      favorites: { assistants: ['a-0'], skills: [], workflows: [], hosted_applications: ['a1'] },
    })
  })

  it('PUTs all four favorites keys when the stored document lacks hosted_applications', async () => {
    mocks.preferencesStore.preferences = {
      pinned_assistants: [],
      favorites: { assistants: ['a-0'], skills: ['s-1'], workflows: ['w-1'] },
    }

    await favoritesStore.addFavorite(ResourceType.SKILL, 's-2')

    expect(mocks.putPreferences).toHaveBeenCalledWith('user-1', {
      favorites: {
        assistants: ['a-0'],
        skills: ['s-1', 's-2'],
        workflows: ['w-1'],
        hosted_applications: [],
      },
    })
  })

  it('removes a hosted app without throwing when the store holds it', async () => {
    mocks.preferencesStore.preferences = {
      pinned_assistants: [],
      favorites: { assistants: [], skills: [], workflows: [], hosted_applications: ['a1', 'a2'] },
    }
    favoritesStore.hostedApps = [{ id: 'a1' }, { id: 'a2' }] as any

    await favoritesStore.removeFavorite(ResourceType.HOSTED_APP, 'a1')

    expect(mocks.putPreferences).toHaveBeenCalledWith('user-1', {
      favorites: { assistants: [], skills: [], workflows: [], hosted_applications: ['a2'] },
    })
    expect(favoritesStore.hostedApps.map((i) => i.id)).toEqual(['a2'])
  })

  it('makes no request when the hosted flag is off', async () => {
    mocks.isHostedApplicationsEnabled.mockReturnValue(false)

    await favoritesStore.fetchFavoriteHostedApps({})

    expect(api.get).not.toHaveBeenCalled()
    expect(favoritesStore.hostedApps).toEqual([])
  })

  it('leaves error null and clears the list when the request fails', async () => {
    vi.mocked(api.get).mockRejectedValue({ status: 500 })

    const ok = await favoritesStore.fetchFavoriteHostedApps({})

    expect(ok).toBe(false)
    expect(favoritesStore.error).toBeNull()
    expect(favoritesStore.hostedApps).toEqual([])
  })

  it('degrades the list silently on a 403 (hosting off or external account)', async () => {
    vi.mocked(api.get).mockRejectedValue({ status: 403 })

    const ok = await favoritesStore.fetchFavoriteHostedApps({})

    expect(ok).toBe(true)
    expect(favoritesStore.error).toBeNull()
    expect(favoritesStore.hostedApps).toEqual([])
  })

  it('makes no request when hosting reports no view capability', async () => {
    mocks.hostedApplicationsStore.capabilities = { view: false }

    const ok = await favoritesStore.fetchFavoriteHostedApps({})

    expect(ok).toBe(true)
    expect(api.get).not.toHaveBeenCalled()
    expect(favoritesStore.hostedApps).toEqual([])
  })

  it('makes no request for an external account', async () => {
    mocks.userStore.user.user_type = 'external'

    await favoritesStore.fetchFavoriteHostedApps({})

    expect(api.get).not.toHaveBeenCalled()
    mocks.userStore.user.user_type = 'regular'
  })

  it('fills hostedApps and pagination on success', async () => {
    vi.mocked(api.get).mockResolvedValue({
      json: async () => ({ data: [{ id: 'a1' }], page: 1, per_page: 12, pages: 2, total: 13 }),
    } as Response)

    await favoritesStore.fetchFavoriteHostedApps({}, 1)

    expect(vi.mocked(api.get).mock.calls[0][0]).toContain(
      'favorites/hosted-applications?page=1&per_page=12'
    )
    expect(favoritesStore.hostedApps).toEqual([{ id: 'a1' }])
    expect(favoritesStore.hostedAppsPagination.totalPages).toBe(2)
  })

  it('resets stale pagination when the hosted fetch fails with a 500', async () => {
    favoritesStore.hostedAppsPagination = { page: 2, perPage: 24, totalPages: 5, totalCount: 100 }
    vi.mocked(api.get).mockRejectedValue({ status: 500 })

    await favoritesStore.fetchFavoriteHostedApps({}, 2, 24)

    expect(favoritesStore.hostedApps).toEqual([])
    expect(favoritesStore.hostedAppsPagination).toEqual({
      page: 0,
      perPage: 24,
      totalPages: 0,
      totalCount: 0,
    })
  })

  it('returns false and keeps the list intact when removing fails', async () => {
    mocks.preferencesStore.preferences = {
      pinned_assistants: [],
      favorites: { assistants: [], skills: [], workflows: [], hosted_applications: ['a1', 'a2'] },
    }
    favoritesStore.hostedApps = [{ id: 'a1' }, { id: 'a2' }] as any
    mocks.putPreferences.mockRejectedValueOnce(new Error('boom'))

    const removed = await favoritesStore.removeFavorite(ResourceType.HOSTED_APP, 'a1')

    expect(removed).toBe(false)
    expect(favoritesStore.hostedApps.map((i) => i.id)).toEqual(['a1', 'a2'])
  })

  it('refuses to write while preferences are not loaded, so no favorites are wiped', async () => {
    mocks.preferencesStore.preferences = null

    await favoritesStore.addFavorite(ResourceType.HOSTED_APP, 'a1', 'App')
    const removed = await favoritesStore.removeFavorite(ResourceType.HOSTED_APP, 'a1')

    expect(mocks.putPreferences).not.toHaveBeenCalled()
    expect(removed).toBe(false)
    expect(toaster.error).toHaveBeenCalled()
  })

  it('keeps both favorites when two stars are toggled before the first save returns', async () => {
    let releaseFirst!: () => void
    mocks.putPreferences.mockImplementation(async (_userId: string, update: any) => {
      if (mocks.putPreferences.mock.calls.length === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve
        })
      }
      mocks.preferencesStore.preferences = { pinned_assistants: [], ...update }
    })

    const first = favoritesStore.addFavorite(ResourceType.HOSTED_APP, 'a1', 'One')
    const second = favoritesStore.addFavorite(ResourceType.HOSTED_APP, 'a2', 'Two')
    await Promise.resolve()
    expect(mocks.putPreferences).toHaveBeenCalledTimes(1)
    releaseFirst()
    await Promise.all([first, second])

    expect(mocks.putPreferences).toHaveBeenCalledTimes(2)
    expect(mocks.putPreferences.mock.calls[1][1].favorites.hosted_applications).toEqual([
      'a1',
      'a2',
    ])
  })

  it('aborts the superseded request and ignores out-of-order responses', async () => {
    let resolveFirst!: (value: Response) => void
    let resolveSecond!: (value: Response) => void
    const signals: (AbortSignal | null | undefined)[] = []

    vi.mocked(api.get)
      .mockImplementationOnce((_url, options) => {
        signals.push(options?.signal)
        return new Promise((resolve) => {
          resolveFirst = resolve
        })
      })
      .mockImplementationOnce((_url, options) => {
        signals.push(options?.signal)
        return new Promise((resolve) => {
          resolveSecond = resolve
        })
      })

    const first = favoritesStore.fetchFavoriteHostedApps({ search: 'old' }, 0, 12)
    await Promise.resolve()
    const second = favoritesStore.fetchFavoriteHostedApps({ search: 'new' }, 1, 12)
    await Promise.resolve()

    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)

    resolveSecond({
      json: async () => ({ data: [{ id: 'new-1' }], page: 1, per_page: 12, pages: 3, total: 30 }),
    } as Response)
    await second

    resolveFirst({
      json: async () => ({ data: [{ id: 'old-1' }], page: 0, per_page: 12, pages: 1, total: 1 }),
    } as Response)
    const firstResult = await first

    expect(firstResult).toBeNull()
    expect(favoritesStore.hostedApps).toEqual([{ id: 'new-1' }])
    expect(favoritesStore.hostedAppsPagination).toEqual({
      page: 1,
      perPage: 12,
      totalPages: 3,
      totalCount: 30,
    })
  })

  it('ignores a superseded request that fails after a newer request succeeds', async () => {
    let rejectFirst!: (reason?: unknown) => void
    let resolveSecond!: (value: Response) => void

    vi.mocked(api.get)
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          })
      )

    const first = favoritesStore.fetchFavoriteHostedApps({ search: 'old' }, 0, 12)
    await Promise.resolve()
    const second = favoritesStore.fetchFavoriteHostedApps({ search: 'new' }, 0, 12)
    await Promise.resolve()

    resolveSecond({
      json: async () => ({ data: [{ id: 'new-1' }], page: 0, per_page: 12, pages: 1, total: 1 }),
    } as Response)
    await second

    rejectFirst({ status: 403 })
    const firstOk = await first

    expect(firstOk).toBeNull()
    expect(favoritesStore.hostedApps).toEqual([{ id: 'new-1' }])
  })
})
