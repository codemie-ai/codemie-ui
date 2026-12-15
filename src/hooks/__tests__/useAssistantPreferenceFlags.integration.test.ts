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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { USER_TYPE_EXTERNAL } from '@/constants'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { preferencesStore } from '@/store/preferences'
import { userStore } from '@/store/user'
import { UserPreferences } from '@/types/entity/favorites'

import { useHostedFavoritesEnabled, useIsAssistantPinned } from '../useAssistantPreferenceFlags'

vi.spyOn(hostedApplicationsStore, 'ensureCapabilities').mockResolvedValue()

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFavoritesEnabled: vi.fn(() => [true]),
  useHostedApplicationsEnabled: vi.fn(() => [true]),
}))

describe('useAssistantPreferenceFlags', () => {
  beforeEach(() => {
    preferencesStore.preferences = null
  })

  it('returns false while preferences are null', () => {
    const pinned = renderHook(() => useIsAssistantPinned('a1'))

    expect(pinned.result.current).toBe(false)
  })

  it('flips already rendered hooks when preferences arrive after mount', async () => {
    const pinnedA1 = renderHook(() => useIsAssistantPinned('a1'))
    const pinnedA2 = renderHook(() => useIsAssistantPinned('a2'))

    act(() => {
      preferencesStore.preferences = {
        user_id: 'u1',
        pinned_assistants: ['a1', ''],
        favorites: { assistants: ['a2'], skills: [], workflows: [] },
      }
    })

    await waitFor(() => expect(pinnedA1.result.current).toBe(true))
    expect(pinnedA2.result.current).toBe(false)
  })

  it('does not throw when lists are missing', () => {
    preferencesStore.preferences = { user_id: 'u1' } as unknown as UserPreferences

    const pinned = renderHook(() => useIsAssistantPinned('a1'))

    expect(pinned.result.current).toBe(false)
  })
})

describe('useHostedFavoritesEnabled', () => {
  beforeEach(() => {
    preferencesStore.preferences = null
    userStore.user = { user_type: 'internal' } as any
    hostedApplicationsStore.capabilities = null
  })

  it('is true for an internal user while capabilities have not loaded', () => {
    const hook = renderHook(() => useHostedFavoritesEnabled())

    expect(hook.result.current).toBe(true)
  })

  it('is true when hosting reports view capability', () => {
    hostedApplicationsStore.capabilities = { view: true } as any

    const hook = renderHook(() => useHostedFavoritesEnabled())

    expect(hook.result.current).toBe(true)
  })

  it('is false when hosting is not ready, so the tab and stars stay hidden', () => {
    hostedApplicationsStore.capabilities = { view: false } as any

    const hook = renderHook(() => useHostedFavoritesEnabled())

    expect(hook.result.current).toBe(false)
  })

  it('is false for an external user', () => {
    act(() => {
      userStore.user = { user_type: USER_TYPE_EXTERNAL } as any
    })

    const hook = renderHook(() => useHostedFavoritesEnabled())

    expect(hook.result.current).toBe(false)
  })
})
