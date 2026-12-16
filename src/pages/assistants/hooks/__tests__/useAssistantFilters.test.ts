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

import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'
import { keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import * as filtersModule from '@/utils/filters'

import { useAssistantFilters } from '../useAssistantFilters'

vi.mock('@/utils/filters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/filters')>()
  return {
    ...actual,
    getFilters: vi.fn(),
    setFilters: vi.fn(),
    removeFilterValues: vi.fn(),
    updateUrlWithFilters: vi.fn(),
  }
})

// The fresh-list check: by default the fresh list is the cached one.
vi.mock('@/utils/categoryFilters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/categoryFilters')>()
  return { ...actual, keepConfirmedCategoryIds: vi.fn() }
})

vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useFeatureFlags')>()
  return {
    ...actual,
    useMcpEnabled: vi.fn(() => [true, true]),
  }
})

describe('useAssistantFilters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userStore.user = {
      userId: 'test-user-id',
      name: 'Test User',
      username: 'testuser',
    } as any
    vi.mocked(filtersModule.getFilters).mockReturnValue({})
    assistantsStore.assistantCategories = []
    assistantsStore.assistantCategoriesLoaded = false
    vi.mocked(keepConfirmedCategoryIds).mockImplementation(async (ids) => {
      const known = new Set(assistantsStore.assistantCategories.map(({ id }) => id))
      return ids.filter((id) => known.has(id))
    })
  })

  describe('saved category ids', () => {
    const SAVED = { categories: ['gone', 'keep'], search: 'x' } as any
    const scope = ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER

    it('drops the ids of a category that no longer exists once the list has loaded', async () => {
      // What removeFilterValues removes is gone from the next read, as with the real storage.
      let stored = SAVED
      vi.mocked(filtersModule.getFilters).mockImplementation(() => stored)
      vi.mocked(filtersModule.removeFilterValues).mockImplementation((_key, field, values) => {
        stored = { ...stored, [field]: stored[field].filter((id) => !values.includes(id)) }
      })
      assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }] as never
      assistantsStore.assistantCategoriesLoaded = true

      const { result } = renderHook(() => useAssistantFilters({ scope }))

      // Only the category field changes: a link's other filters are not copied into saved ones.
      await waitFor(() =>
        expect(vi.mocked(filtersModule.removeFilterValues)).toHaveBeenCalledWith(
          `assistants.${scope}`,
          'categories',
          ['gone']
        )
      )
      expect(vi.mocked(filtersModule.setFilters)).not.toHaveBeenCalled()
      expect(result.current.filters.categories).toEqual(['keep'])
      expect(result.current.filters.search).toBe('x')
    })

    it('keeps every saved id when the fresh list cannot confirm which are gone', async () => {
      vi.mocked(filtersModule.getFilters).mockReturnValue(SAVED)
      vi.mocked(keepConfirmedCategoryIds).mockResolvedValue(null)
      assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }] as never
      assistantsStore.assistantCategoriesLoaded = true

      const { result } = renderHook(() => useAssistantFilters({ scope }))

      await waitFor(() =>
        expect(vi.mocked(keepConfirmedCategoryIds)).toHaveBeenCalledWith(['gone', 'keep'])
      )
      expect(vi.mocked(filtersModule.removeFilterValues)).not.toHaveBeenCalled()
      expect(result.current.filters.categories).toEqual(['gone', 'keep'])
    })

    it('waits for the list: an empty list that never loaded saves and drops nothing', () => {
      vi.mocked(filtersModule.getFilters).mockReturnValue(SAVED)

      const { result } = renderHook(() => useAssistantFilters({ scope }))

      expect(vi.mocked(filtersModule.removeFilterValues)).not.toHaveBeenCalled()
      expect(result.current.filters.categories).toEqual(['gone', 'keep'])
    })

    it('rewrites nothing when every saved id is known', async () => {
      vi.mocked(filtersModule.getFilters).mockReturnValue({ categories: ['keep'] } as any)
      assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }] as never
      assistantsStore.assistantCategoriesLoaded = true

      renderHook(() => useAssistantFilters({ scope }))
      await waitFor(() => expect(vi.mocked(keepConfirmedCategoryIds)).toHaveBeenCalled())

      expect(vi.mocked(filtersModule.removeFilterValues)).not.toHaveBeenCalled()
    })

    it('keeps its check when a fetch stores the same categories in a new array', async () => {
      vi.mocked(filtersModule.getFilters).mockReturnValue(SAVED)
      assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }] as never
      assistantsStore.assistantCategoriesLoaded = true
      let finish: (kept: string[]) => void = () => {}
      vi.mocked(keepConfirmedCategoryIds).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )

      renderHook(() => useAssistantFilters({ scope }))
      await waitFor(() => expect(vi.mocked(keepConfirmedCategoryIds)).toHaveBeenCalledTimes(1))
      // The fetch behind the check replaces the array; its ids are the same.
      await act(async () => {
        assistantsStore.assistantCategories = [{ id: 'keep', name: 'Keep' }] as never
      })
      await act(async () => {
        finish(['keep'])
      })

      expect(vi.mocked(keepConfirmedCategoryIds)).toHaveBeenCalledTimes(1)
      expect(vi.mocked(filtersModule.removeFilterValues)).toHaveBeenCalledWith(
        `assistants.${scope}`,
        'categories',
        ['gone']
      )
    })
  })

  it('strips persisted sort_by for non-marketplace scopes', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({
      sort_by: 'usage',
      sort_order: 'asc',
    } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    expect(result.current.filters.sort_by).toBeNull()
  })

  it('preserves sort_by for marketplace scope', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({
      sort_by: 'usage',
      sort_order: 'asc',
    } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.MARKETPLACE })
    )

    expect(result.current.filters.sort_by).toBe('usage')
    expect(result.current.filters.sort_order).toBe('asc')
  })

  it('reads multiple mcp_config_ids values from URL as an array', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({
      mcp_config_ids: ['a', 'b'],
    } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    expect(result.current.filters.mcp_config_ids).toEqual(['a', 'b'])
  })

  it('treats mcp_config_ids as active filter for reset detection', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({
      mcp_config_ids: ['config-id-1'],
    } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    const { handleFilterChange } = result.current
    handleFilterChange({ mcp_config_ids: [] })

    expect(vi.mocked(filtersModule.setFilters)).toHaveBeenCalledWith(expect.any(String), {})
  })

  it('preserves mcp_config_ids on search', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({
      mcp_config_ids: ['config-id-1'],
      search: '',
    } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    const { handleFilterChange } = result.current
    handleFilterChange({ mcp_config_ids: ['config-id-1'], search: 'test' })

    expect(vi.mocked(filtersModule.setFilters)).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        mcp_config_ids: ['config-id-1'],
        search: 'test',
      })
    )
  })

  it('clears mcp_config_ids when scope is not visible_to_user', () => {
    vi.mocked(filtersModule.getFilters).mockReturnValue({ mcp_config_ids: ['a'] } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.MARKETPLACE })
    )

    expect(result.current.filters.mcp_config_ids).toEqual([])
  })

  it('clears mcp_config_ids when MCP Connect is disabled', () => {
    vi.mocked(useMcpEnabled).mockReturnValue([false, true] as any)
    vi.mocked(filtersModule.getFilters).mockReturnValue({ mcp_config_ids: ['a'] } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    expect(result.current.filters.mcp_config_ids).toEqual([])
    vi.mocked(useMcpEnabled).mockReturnValue([true, true] as any)
  })

  it('keeps mcp_config_ids and saved storage while feature flags are still loading', () => {
    vi.mocked(useMcpEnabled).mockReturnValue([false, false] as any)
    vi.mocked(filtersModule.getFilters).mockReturnValue({ mcp_config_ids: ['a'] } as any)

    const { result } = renderHook(() =>
      useAssistantFilters({ scope: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER })
    )

    expect(result.current.filters.mcp_config_ids).toEqual(['a'])
    expect(vi.mocked(filtersModule.setFilters)).not.toHaveBeenCalled()
    vi.mocked(useMcpEnabled).mockReturnValue([true, true] as any)
  })
})
