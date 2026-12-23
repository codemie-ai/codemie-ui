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
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FILTER_ENTITY, getFilterStorageKey } from '@/utils/filters'
import storage from '@/utils/storage'

import { useCohortsFilters } from '../hooks/useCohortsFilters'

const saved = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))

vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'u1' } } }))
vi.mock('@/utils/storage', () => ({
  default: { getObject: vi.fn(() => saved.value), put: vi.fn(), remove: vi.fn() },
}))

describe('useCohortsFilters', () => {
  afterEach(() => {
    saved.value = {}
    window.history.replaceState(null, '', '/')
  })

  it('restores the saved type and attribute filters of the cohorts list', () => {
    saved.value = { type: ['custom'], country: ['PL'] }
    const { result } = renderHook(() => useCohortsFilters())
    expect(storage.getObject).toHaveBeenCalledWith('u1', getFilterStorageKey(FILTER_ENTITY.COHORTS))
    expect(result.current.filters).toEqual({
      type: ['custom'],
      country: ['PL'],
      job_title: [],
      primary_skill: [],
      job_title_group: [],
    })
    expect(result.current.hasActiveFilters).toBe(true)
  })

  it('restores repeated filter keys from the URL', () => {
    window.history.replaceState(null, '', '/?type=predefined&primary_skill=Java&primary_skill=Go')
    const { result } = renderHook(() => useCohortsFilters())
    expect(result.current.filters.type).toEqual(['predefined'])
    expect(result.current.filters.primary_skill).toEqual(['Java', 'Go'])
  })

  it('drops unknown type values', () => {
    saved.value = { type: ['custom', 'bogus'], job_title_group: ['Eng'] }
    const { result } = renderHook(() => useCohortsFilters())
    expect(result.current.filters.type).toEqual(['custom'])
    expect(result.current.filters.job_title_group).toEqual(['Eng'])
  })
})
