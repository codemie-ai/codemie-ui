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

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { favoritesStore } from '@/store/favorites'
import { FavoriteItem, ResourceType } from '@/types/entity/favorites'

import { useFavoritesPaging } from '../useFavorites'

// Real snapshots: the hook's returned items/pagination only reflect a store mutation through
// the re-render Valtio's real subscription causes, which the unit setup's static `useSnapshot`
// stand-in never triggers.
vi.mock('valtio', async () => vi.importActual('valtio'))

const createItems = (count: number, page: number): FavoriteItem[] =>
  Array.from({ length: count }, (_, i) => ({ id: `hosted-${page}-${i + 1}` } as FavoriteItem))

describe('useFavoritesPaging (hosted apps)', () => {
  beforeEach(() => {
    favoritesStore.hostedApps = []
    favoritesStore.hostedAppsPagination = { page: 0, perPage: 12, totalPages: 0, totalCount: 0 }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not compile for a resource type without a request-order-guarded fetch', () => {
    // @ts-expect-error assistants have no guarded list fetch yet, so the type is not accepted
    const unsupported: Parameters<typeof useFavoritesPaging>[0] = ResourceType.ASSISTANT
    expect(unsupported).toBe(ResourceType.ASSISTANT)
  })

  it('loadPage(0) populates items and pagination from the store on success', async () => {
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(async () => {
      favoritesStore.hostedApps = createItems(3, 0)
      favoritesStore.hostedAppsPagination = { page: 0, perPage: 12, totalPages: 1, totalCount: 3 }
      return true
    })

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(0)
    })

    await waitFor(() => expect(result.current.items).toEqual(createItems(3, 0)))
    expect(result.current.pagination).toMatchObject({ page: 0, perPage: 12, totalPages: 1 })
    expect(result.current.loadError).toBe(false)
  })

  it('loadPage sets loadError=true when fetchFavoriteHostedApps resolves false, and items stay empty', async () => {
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockResolvedValue(false)

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(0)
    })

    expect(result.current.loadError).toBe(true)
    expect(result.current.items).toEqual([])
  })

  it('loadPage sets loadError=false when fetchFavoriteHostedApps resolves true even with an empty list (disabled/403-filtered/no favorites)', async () => {
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(async () => {
      favoritesStore.hostedApps = []
      return true
    })

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(0)
    })

    expect(result.current.loadError).toBe(false)
    expect(result.current.items).toEqual([])
  })

  it('steps back one page when the requested page comes back empty after a successful fetch', async () => {
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(
      async (_filters, page) => {
        if (page === 1) {
          favoritesStore.hostedApps = []
          return true
        }
        favoritesStore.hostedApps = createItems(3, 0)
        return true
      }
    )

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(1)
    })

    expect(result.current.page).toBe(0)
    await waitFor(() => expect(result.current.items).toEqual(createItems(3, 0)))
  })

  it('jumps to the last page in one request when the requested page is past the end', async () => {
    const fetchSpy = vi
      .spyOn(favoritesStore, 'fetchFavoriteHostedApps')
      .mockImplementation(async (_filters, page) => {
        favoritesStore.hostedApps = page === 4 ? [] : createItems(3, 0)
        favoritesStore.hostedAppsPagination = {
          page: 4,
          perPage: 12,
          totalPages: 2,
          totalCount: 15,
        }
        return true
      })

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(4)
    })

    expect(fetchSpy.mock.calls.map((call) => call[1])).toEqual([4, 1])
    expect(result.current.page).toBe(1)
  })

  it('does not step back when the fetch for the stepped-back page fails', async () => {
    // Mirrors FavoritesPagePagination's "does not step back a page when the hosted fetch
    // fails": the requested page's own fetch fails, so the step-back loop (which only runs
    // on a successful empty result) never fires and no further fetch is attempted.
    const spy = vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockResolvedValue(false)

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(1)
    })

    expect(result.current.page).toBe(1)
    expect(result.current.loadError).toBe(true)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('starts with loading=true before any fetch has been attempted', () => {
    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    expect(result.current.loading).toBe(true)
  })

  it('sets loading=true while loadPage is in flight and false once it settles', async () => {
    let resolveFetch: (value: boolean) => void = () => {}
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        })
    )

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    let loadPromise!: Promise<void>
    act(() => {
      loadPromise = result.current.loadPage(0)
    })

    expect(result.current.loading).toBe(true)

    await act(async () => {
      resolveFetch(true)
      await loadPromise
    })

    expect(result.current.loading).toBe(false)
  })

  it("stays loading through the step-back loop's intermediate fetches and clears only once it settles", async () => {
    let resolveSecond: (value: boolean) => void = () => {}
    let callCount = 0
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(() => {
      callCount += 1
      if (callCount === 1) {
        favoritesStore.hostedApps = []
        return Promise.resolve(true)
      }
      return new Promise((resolve) => {
        resolveSecond = resolve
      })
    })

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    let loadPromise!: Promise<void>
    act(() => {
      loadPromise = result.current.loadPage(1)
    })

    await waitFor(() => expect(callCount).toBe(2))
    expect(result.current.loading).toBe(true)

    await act(async () => {
      favoritesStore.hostedApps = createItems(3, 0)
      resolveSecond(true)
      await loadPromise
    })

    expect(result.current.loading).toBe(false)
  })

  it('resetPage(perPage) sets page to 0 and perPage to the given value without calling fetchFavoriteHostedApps', async () => {
    const spy = vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockResolvedValue(true)

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    await act(async () => {
      await result.current.loadPage(2, 24)
    })
    spy.mockClear()

    act(() => {
      result.current.resetPage(12)
    })

    expect(result.current.page).toBe(0)
    expect(result.current.perPage).toBe(12)
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores a superseded loadPage call that settles out of order', async () => {
    let resolveFirst!: (value: boolean) => void
    let resolveSecond!: (value: boolean) => void
    let callCount = 0

    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(() => {
      callCount += 1
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve
        })
      }
      return new Promise((resolve) => {
        resolveSecond = resolve
      })
    })

    const { result } = renderHook(() => useFavoritesPaging(ResourceType.HOSTED_APP, {}))
    let firstLoad!: Promise<void>
    let secondLoad!: Promise<void>

    act(() => {
      firstLoad = result.current.loadPage(2)
    })
    act(() => {
      secondLoad = result.current.loadPage(0)
    })

    await act(async () => {
      resolveFirst(false)
      await firstLoad
    })

    // First load failed while second is still in flight: must not set loadError or clear loading
    expect(result.current.loading).toBe(true)
    expect(result.current.loadError).toBe(false)
    expect(result.current.page).toBe(0)

    await act(async () => {
      favoritesStore.hostedApps = createItems(2, 0)
      resolveSecond(true)
      await secondLoad
    })

    expect(result.current.loading).toBe(false)
    expect(result.current.loadError).toBe(false)
    expect(result.current.items).toEqual(createItems(2, 0))
    expect(callCount).toBe(2)
  })

  it('does not step back after unmounting when switching to a differently filtered favorites view', async () => {
    let resolveViewA!: (value: boolean | null) => void
    let resolveViewB!: (value: boolean | null) => void
    const calls: Array<{ filters: unknown; page: number | undefined }> = []

    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation((filters, page) => {
      calls.push({ filters, page })
      if (calls.length === 1) {
        return new Promise((resolve) => {
          resolveViewA = resolve
        })
      }
      return new Promise((resolve) => {
        resolveViewB = resolve
      })
    })

    const viewA = renderHook(() =>
      useFavoritesPaging(ResourceType.HOSTED_APP, { search: 'view-a' })
    )
    let viewALoad!: Promise<void>
    act(() => {
      viewALoad = viewA.result.current.loadPage(2)
    })

    // User navigates from View A to View B before View A's page-2 refresh settles
    viewA.unmount()

    const viewB = renderHook(() =>
      useFavoritesPaging(ResourceType.HOSTED_APP, { search: 'view-b' })
    )
    let viewBLoad!: Promise<void>
    act(() => {
      viewBLoad = viewB.result.current.loadPage(0)
    })

    // View A's request settles while hostedApps is still empty — must not step back to page 1
    await act(async () => {
      resolveViewA(true)
      await viewALoad
    })

    expect(calls).toEqual([
      { filters: { search: 'view-a' }, page: 2 },
      { filters: { search: 'view-b' }, page: 0 },
    ])

    await act(async () => {
      favoritesStore.hostedApps = createItems(2, 0)
      favoritesStore.hostedAppsPagination = { page: 0, perPage: 12, totalPages: 1, totalCount: 2 }
      resolveViewB(true)
      await viewBLoad
    })

    expect(viewB.result.current.loading).toBe(false)
    expect(viewB.result.current.items).toEqual(createItems(2, 0))
    expect(calls).toHaveLength(2)
  })
})
