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

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { AiAttributionFilter } from '@/types/entity/project'
import * as filtersModule from '@/utils/filters'

import { useProjectsFilters } from '../useProjectsFilters'

// In-memory store that simulates the localStorage-backed filters
const filterStore: Record<string, unknown> = {}

vi.mock('@/utils/filters', () => ({
  FILTER_ENTITY: { PROJECTS: 'projects' },
  getFilters: vi.fn(() => ({})),
  setFilters: vi.fn(),
}))

describe('useProjectsFilters', () => {
  beforeEach(() => {
    // Reset in-memory store
    Object.keys(filterStore).forEach((k) => delete filterStore[k])
    vi.clearAllMocks()

    // Default: getFilters returns current filterStore snapshot; setFilters updates it
    vi.mocked(filtersModule.getFilters).mockImplementation(() => ({ ...filterStore } as any))
    vi.mocked(filtersModule.setFilters).mockImplementation((_key, filters) => {
      Object.keys(filterStore).forEach((k) => delete filterStore[k])
      Object.assign(filterStore, filters)
    })
  })

  it('returns default values when nothing is stored', () => {
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.search).toBe('')
    expect(result.current.budgetAssignmentFilter).toBe('all')
    expect(result.current.budgetCategory).toBe('all')
  })

  it('restores search from localStorage', () => {
    Object.assign(filterStore, { search: 'my project' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.search).toBe('my project')
  })

  it('restores budgetAssignmentFilter from localStorage', () => {
    Object.assign(filterStore, { budget_assignment: 'assigned' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.budgetAssignmentFilter).toBe('assigned')
  })

  it('restores budgetCategory from localStorage', () => {
    Object.assign(filterStore, { budget_category: 'platform' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.budgetCategory).toBe('platform')
  })

  it('restores aiAttributionFilter from localStorage', () => {
    Object.assign(filterStore, { cli_analytics: 'enabled' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.aiAttributionFilter).toBe(AiAttributionFilter.ENABLED)
  })

  it('falls back to all for unknown stored aiAttributionFilter values', () => {
    Object.assign(filterStore, { cli_analytics: 'garbage' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.aiAttributionFilter).toBe(AiAttributionFilter.ALL)
  })

  it('persists aiAttributionFilter only when enabled', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setAiAttributionFilter(AiAttributionFilter.ENABLED)
    })
    expect(filterStore.cli_analytics).toBe(AiAttributionFilter.ENABLED)
    act(() => {
      result.current.setAiAttributionFilter(AiAttributionFilter.ALL)
    })
    expect(filterStore).not.toHaveProperty('cli_analytics')
  })

  it('setSearch updates the state', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setSearch('apollo')
    })
    expect(result.current.search).toBe('apollo')
  })

  it('setBudgetAssignmentFilter updates the state', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setBudgetAssignmentFilter('assigned')
    })
    expect(result.current.budgetAssignmentFilter).toBe('assigned')
  })

  it('setBudgetCategory updates the state', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setBudgetCategory('platform')
    })
    expect(result.current.budgetCategory).toBe('platform')
  })

  it('persists search change to localStorage', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setSearch('saved query')
    })
    expect(filterStore.search).toBe('saved query')
  })

  it('persists budgetAssignmentFilter change to localStorage', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setBudgetAssignmentFilter('assigned')
    })
    expect(filterStore.budget_assignment).toBe('assigned')
  })

  it('persists budgetCategory change to localStorage', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setBudgetCategory('platform')
    })
    expect(filterStore.budget_category).toBe('platform')
  })

  it('clearing search does not leave stale value in localStorage', () => {
    Object.assign(filterStore, { search: 'foo' })
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setSearch('')
    })
    expect(filterStore.search).toBeUndefined()
  })

  it('unknown value for budgetAssignmentFilter falls back to "all"', () => {
    Object.assign(filterStore, { budget_assignment: 'bogus' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.budgetAssignmentFilter).toBe('all')
  })

  it('restores sort from localStorage', () => {
    Object.assign(filterStore, { sort_by: 'name', sort_order: 'desc' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.sort).toEqual({ sortKey: 'name', sortOrder: 'desc' })
  })

  it('ignores a stored sort with an unknown order', () => {
    Object.assign(filterStore, { sort_by: 'name', sort_order: 'sideways' })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.sort).toEqual({})
  })

  it('persists sort change to localStorage', () => {
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setSort({ sortKey: 'name', sortOrder: 'asc' })
    })
    expect(result.current.sort).toEqual({ sortKey: 'name', sortOrder: 'asc' })
    expect(filterStore).toEqual({ sort_by: 'name', sort_order: 'asc' })
  })

  it('resetting the sort removes it from localStorage', () => {
    Object.assign(filterStore, { search: 'foo', sort_by: 'name', sort_order: 'asc' })
    const { result } = renderHook(() => useProjectsFilters())
    act(() => {
      result.current.setSort({})
    })
    expect(filterStore).toEqual({ search: 'foo' })
  })
  it('restores and persists valid cost-center UUID selections', () => {
    Object.assign(filterStore, {
      cost_center_ids: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        'not-a-uuid',
      ],
    })
    const { result } = renderHook(() => useProjectsFilters())
    expect(result.current.costCenterIds).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ])

    act(() => result.current.setCostCenterIds(['22222222-2222-4222-8222-222222222222']))
    expect(filterStore.cost_center_ids).toEqual(['22222222-2222-4222-8222-222222222222'])

    act(() => result.current.setCostCenterIds([]))
    expect(filterStore.cost_center_ids).toBeUndefined()
  })
})
