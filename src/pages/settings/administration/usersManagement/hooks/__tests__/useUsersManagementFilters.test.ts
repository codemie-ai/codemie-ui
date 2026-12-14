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

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FILTER_INITIAL_STATE } from '@/pages/settings/administration/usersManagement/constants'
import {
  USERS_FILTER_KEYS,
  useUsersManagementFilters,
} from '@/pages/settings/administration/usersManagement/hooks/useUsersManagementFilters'
import { userStore } from '@/store/user'
import { FILTER_ENTITY, checkEmptyFilters, getFilters, setFilters } from '@/utils/filters'
import storage from '@/utils/storage'

describe('useUsersManagementFilters — is_active', () => {
  beforeEach(() => {
    userStore.user = { userId: 'filters-user' } as never
    const store = new Map<string, unknown>()
    vi.mocked(storage.put).mockImplementation((_user, key, value) => {
      store.set(key, JSON.parse(JSON.stringify(value)))
    })
    vi.mocked(storage.getObject).mockImplementation(
      ((_user: string, key: string) => store.get(key) ?? {}) as never
    )
    window.history.replaceState({}, '', '/')
  })

  it('starts with is_active null', () => {
    const { result } = renderHook(() => useUsersManagementFilters())
    expect(result.current.filters.is_active).toBeNull()
  })

  it('persists is_active=false and restores it on mount', () => {
    const first = renderHook(() => useUsersManagementFilters())
    act(() =>
      first.result.current.handleFilterChange({ ...FILTER_INITIAL_STATE, is_active: false })
    )

    expect(first.result.current.filters.is_active).toBe(false)
    expect(getFilters(FILTER_ENTITY.USERS_MANAGEMENT, USERS_FILTER_KEYS)).toEqual(
      expect.objectContaining({ is_active: false })
    )

    window.history.replaceState({}, '', '/')
    const second = renderHook(() => useUsersManagementFilters())
    expect(second.result.current.filters.is_active).toBe(false)
  })

  it('persists and restores is_active=true', () => {
    const first = renderHook(() => useUsersManagementFilters())
    act(() => first.result.current.handleFilterChange({ ...FILTER_INITIAL_STATE, is_active: true }))

    window.history.replaceState({}, '', '/')
    const second = renderHook(() => useUsersManagementFilters())
    expect(second.result.current.filters.is_active).toBe(true)
  })

  it('treats null as absent after switching back to All', () => {
    const { result } = renderHook(() => useUsersManagementFilters())
    act(() => result.current.handleFilterChange({ ...FILTER_INITIAL_STATE, is_active: false }))
    act(() => result.current.handleFilterChange({ ...FILTER_INITIAL_STATE, is_active: null }))

    expect(result.current.filters.is_active).toBeNull()
    window.history.replaceState({}, '', '/')
    const again = renderHook(() => useUsersManagementFilters())
    expect(again.result.current.filters.is_active).toBeNull()
  })

  it('falls back to null when a stored is_active is not boolean', () => {
    setFilters(FILTER_ENTITY.USERS_MANAGEMENT, { is_active: 'banana' })
    window.history.replaceState({}, '', '/')
    const { result } = renderHook(() => useUsersManagementFilters())
    expect(result.current.filters.is_active).toBeNull()
  })

  it('ignores stored filters when the URL carries a search seed', () => {
    setFilters(FILTER_ENTITY.USERS_MANAGEMENT, {
      is_active: false,
      platform_role: 'admin',
      projects: ['Other'],
      budgets: ['b-1'],
    })
    window.history.replaceState({}, '', '/?search=Jane%20Doe')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.filters).toEqual({ ...FILTER_INITIAL_STATE, search: 'Jane Doe' })
  })

  it('ignores stored filters when the URL carries a budgets seed', () => {
    setFilters(FILTER_ENTITY.USERS_MANAGEMENT, {
      is_active: false,
      platform_role: 'admin',
      projects: ['Other'],
      budgets: ['b-0'],
    })
    window.history.replaceState({}, '', '/?budgets=b-1')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.filters).toEqual({ ...FILTER_INITIAL_STATE, budgets: ['b-1'] })
  })

  it('applies a budgets seed when no project filter is stored', () => {
    setFilters(FILTER_ENTITY.USERS_MANAGEMENT, { budgets: ['b-0'] })
    window.history.replaceState({}, '', '/?budgets=b-1')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.filters).toEqual({ ...FILTER_INITIAL_STATE, budgets: ['b-1'] })
  })

  it('still merges stored filters when the URL has no search seed', () => {
    setFilters(FILTER_ENTITY.USERS_MANAGEMENT, { is_active: false, projects: ['Other'] })
    window.history.replaceState({}, '', '/')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.filters.is_active).toBe(false)
    expect(result.current.filters.projects).toEqual(['Other'])
  })

  it('does not consider is_active=false an empty filter set', () => {
    expect(checkEmptyFilters({ ...FILTER_INITIAL_STATE, is_active: false })).toBe(false)
    expect(checkEmptyFilters({ ...FILTER_INITIAL_STATE, is_active: null })).toBe(true)
  })
})

describe('useUsersManagementFilters — highlighted user id', () => {
  beforeEach(() => {
    userStore.user = { userId: 'filters-user' } as never
    const store = new Map<string, unknown>()
    vi.mocked(storage.put).mockImplementation((_user, key, value) => {
      store.set(key, JSON.parse(JSON.stringify(value)))
    })
    vi.mocked(storage.getObject).mockImplementation(
      ((_user: string, key: string) => store.get(key) ?? {}) as never
    )
    window.history.replaceState({}, '', '/')
  })

  it('returns the seeded user id and keeps user_id out of the filters', () => {
    window.history.replaceState({}, '', '/?search=jane%40epam.com&user_id=u-1')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.highlightedUserId).toBe('u-1')
    expect(result.current.filters).toEqual({ ...FILTER_INITIAL_STATE, search: 'jane@epam.com' })
    expect(result.current.filters).not.toHaveProperty('user_id')
  })

  it('returns null for user_id without a search seed', () => {
    window.history.replaceState({}, '', '/?user_id=u-1')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.highlightedUserId).toBeNull()
  })

  it('returns null when the URL has a search seed but no user_id', () => {
    window.history.replaceState({}, '', '/?search=jane')

    const { result } = renderHook(() => useUsersManagementFilters())

    expect(result.current.highlightedUserId).toBeNull()
  })

  it('clears the highlighted user id when a filter is applied', () => {
    window.history.replaceState({}, '', '/?search=jane&user_id=u-1')
    const { result } = renderHook(() => useUsersManagementFilters())

    act(() => result.current.handleFilterChange({ ...result.current.filters, search: 'bob' }))

    expect(result.current.highlightedUserId).toBeNull()
  })

  it('clears the highlighted user id when filters are reset', () => {
    window.history.replaceState({}, '', '/?search=jane&user_id=u-1')
    const { result } = renderHook(() => useUsersManagementFilters())

    act(() => result.current.handleFilterChange({ ...FILTER_INITIAL_STATE }))

    expect(result.current.highlightedUserId).toBeNull()
  })

  it('never persists user_id as a stored filter', () => {
    window.history.replaceState({}, '', '/?search=jane&user_id=u-1')
    const first = renderHook(() => useUsersManagementFilters())

    act(() =>
      first.result.current.handleFilterChange({ ...first.result.current.filters, is_active: false })
    )

    expect(USERS_FILTER_KEYS.simple).not.toContain('user_id')
    expect(FILTER_INITIAL_STATE).not.toHaveProperty('user_id')
    expect(getFilters(FILTER_ENTITY.USERS_MANAGEMENT, USERS_FILTER_KEYS)).not.toHaveProperty(
      'user_id'
    )

    window.history.replaceState({}, '', '/')
    const second = renderHook(() => useUsersManagementFilters())
    expect(second.result.current.highlightedUserId).toBeNull()
    expect(second.result.current.filters).not.toHaveProperty('user_id')
  })
})
