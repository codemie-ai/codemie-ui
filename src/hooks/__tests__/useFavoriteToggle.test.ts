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
import { preferencesStore } from '@/store/preferences'
import { ResourceType, UserPreferences } from '@/types/entity/favorites'

import { useFavoriteToggle, useIsFavorited } from '../useFavorites'

// Real snapshots: the star state only follows a preferences change through Valtio's real
// subscription, which the unit setup's static `useSnapshot` stand-in never triggers.
vi.mock('valtio', async () => vi.importActual('valtio'))

const withFavorites = (favorites: Partial<UserPreferences['favorites']>) => {
  preferencesStore.preferences = {
    user_id: 'u1',
    pinned_assistants: [],
    favorites: { assistants: [], skills: [], workflows: [], hosted_applications: [], ...favorites },
  } as UserPreferences
}

describe('useIsFavorited', () => {
  beforeEach(() => {
    preferencesStore.preferences = null
  })

  it('is false while preferences are not loaded', () => {
    const { result } = renderHook(() => useIsFavorited(ResourceType.HOSTED_APP, 'app-1'))
    expect(result.current).toBe(false)
  })

  it('reads the list of the given type, so the same id is only starred under its own type', () => {
    withFavorites({ hosted_applications: ['x-1'], assistants: ['x-2'] })

    expect(renderHook(() => useIsFavorited(ResourceType.HOSTED_APP, 'x-1')).result.current).toBe(
      true
    )
    expect(renderHook(() => useIsFavorited(ResourceType.HOSTED_APP, 'x-2')).result.current).toBe(
      false
    )
    expect(renderHook(() => useIsFavorited(ResourceType.ASSISTANT, 'x-2')).result.current).toBe(
      true
    )
  })

  it('is false when the stored document lacks the key, and flips when preferences arrive', async () => {
    preferencesStore.preferences = { user_id: 'u1', favorites: {} } as unknown as UserPreferences
    const { result } = renderHook(() => useIsFavorited(ResourceType.HOSTED_APP, 'app-1'))
    expect(result.current).toBe(false)

    act(() => withFavorites({ hosted_applications: ['app-1'] }))

    await waitFor(() => expect(result.current).toBe(true))
  })
})

describe('useFavoriteToggle', () => {
  let addFavorite: ReturnType<typeof vi.spyOn>
  let removeFavorite: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    withFavorites({})
    addFavorite = vi.spyOn(favoritesStore, 'addFavorite').mockResolvedValue()
    removeFavorite = vi.spyOn(favoritesStore, 'removeFavorite').mockResolvedValue(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const render = (onRemoved?: () => void) =>
    renderHook(() => useFavoriteToggle(ResourceType.HOSTED_APP, 'app-1', 'App One', { onRemoved }))

  it('treats an item that carries its own star state as favorited, so a click asks to remove', async () => {
    const { result } = renderHook(() =>
      useFavoriteToggle(ResourceType.SKILL, 's-1', 'Skill', { assumeFavorited: true })
    )
    expect(result.current.isFavorited).toBe(true)

    await act(async () => {
      await result.current.toggle()
    })

    expect(result.current.showRemove).toBe(true)
    expect(addFavorite).not.toHaveBeenCalled()
  })

  it('adds the favorite with the type, id and name, and is loading only while the write runs', async () => {
    let release!: () => void
    addFavorite.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const { result } = render()

    let pending!: Promise<void>
    act(() => {
      pending = result.current.toggle()
    })
    expect(result.current.loading).toBe(true)
    expect(addFavorite).toHaveBeenCalledWith(ResourceType.HOSTED_APP, 'app-1', 'App One')

    await act(async () => {
      release()
      await pending
    })
    expect(result.current.loading).toBe(false)
  })

  it('ignores a second click while the first write is in flight, even in the same tick', async () => {
    let release!: () => void
    addFavorite.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const { result } = render()

    let pending!: Promise<unknown>
    act(() => {
      const { toggle } = result.current
      pending = Promise.all([toggle(), toggle(), toggle()])
    })
    await act(async () => {
      release()
      await pending
    })

    expect(addFavorite).toHaveBeenCalledTimes(1)
  })

  it('accepts a new click once the previous write has settled', async () => {
    const { result } = render()

    await act(async () => {
      await result.current.toggle()
    })
    await act(async () => {
      await result.current.toggle()
    })

    expect(addFavorite).toHaveBeenCalledTimes(2)
  })

  it('clears loading when the write throws, so the star is not stuck', async () => {
    addFavorite.mockRejectedValueOnce(new Error('boom'))
    const { result } = render()

    await act(async () => {
      await expect(result.current.toggle()).rejects.toThrow('boom')
    })

    expect(result.current.loading).toBe(false)
    await act(async () => {
      await result.current.toggle()
    })
    expect(addFavorite).toHaveBeenCalledTimes(2)
  })

  it('asks for confirmation instead of writing when the resource is already a favorite', async () => {
    withFavorites({ hosted_applications: ['app-1'] })
    const { result } = render()
    await waitFor(() => expect(result.current.isFavorited).toBe(true))

    await act(async () => {
      await result.current.toggle()
    })

    expect(result.current.showRemove).toBe(true)
    expect(addFavorite).not.toHaveBeenCalled()
    expect(removeFavorite).not.toHaveBeenCalled()

    act(() => result.current.cancelRemove())
    expect(result.current.showRemove).toBe(false)
  })

  it('removes on confirm, closes the confirmation and calls onRemoved', async () => {
    withFavorites({ hosted_applications: ['app-1'] })
    const onRemoved = vi.fn()
    const { result } = render(onRemoved)
    await waitFor(() => expect(result.current.isFavorited).toBe(true))
    await act(async () => {
      await result.current.toggle()
    })

    await act(async () => {
      await result.current.confirmRemove()
    })

    expect(removeFavorite).toHaveBeenCalledWith(ResourceType.HOSTED_APP, 'app-1')
    expect(result.current.showRemove).toBe(false)
    expect(onRemoved).toHaveBeenCalledTimes(1)
  })

  it('keeps the confirmation open and skips onRemoved when the removal fails, then allows a retry', async () => {
    withFavorites({ hosted_applications: ['app-1'] })
    removeFavorite.mockResolvedValueOnce(false)
    const onRemoved = vi.fn()
    const { result } = render(onRemoved)
    await waitFor(() => expect(result.current.isFavorited).toBe(true))
    await act(async () => {
      await result.current.toggle()
    })

    await act(async () => {
      await result.current.confirmRemove()
    })
    expect(result.current.showRemove).toBe(true)
    expect(onRemoved).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)

    await act(async () => {
      await result.current.confirmRemove()
    })
    expect(result.current.showRemove).toBe(false)
    expect(onRemoved).toHaveBeenCalledTimes(1)
  })

  it('ignores a second confirm click while the removal is in flight', async () => {
    withFavorites({ hosted_applications: ['app-1'] })
    let release!: (removed: boolean) => void
    removeFavorite.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          release = resolve
        })
    )
    const onRemoved = vi.fn()
    const { result } = render(onRemoved)
    await waitFor(() => expect(result.current.isFavorited).toBe(true))

    let pending!: Promise<unknown>
    act(() => {
      const { confirmRemove } = result.current
      pending = Promise.all([confirmRemove(), confirmRemove()])
    })
    await act(async () => {
      release(true)
      await pending
    })

    expect(removeFavorite).toHaveBeenCalledTimes(1)
    expect(onRemoved).toHaveBeenCalledTimes(1)
  })
})
