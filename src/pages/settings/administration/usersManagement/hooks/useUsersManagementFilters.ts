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

import { useState, useCallback, useMemo } from 'react'

import {
  FILTER_INITIAL_STATE,
  PlatformRole,
  UsersManagementFilters,
} from '@/pages/settings/administration/usersManagement/constants'
import {
  FILTER_ENTITY,
  FilterKeys,
  getFilters,
  getFiltersFromUrl,
  setFilters,
} from '@/utils/filters'
import { cleanObject } from '@/utils/helpers'

export const USERS_FILTER_KEYS: FilterKeys = {
  simple: ['search', 'platform_role'],
  boolean: ['is_active'],
  multiple: ['projects', 'budgets'],
}

const VALID_PLATFORM_ROLES: PlatformRole[] = ['user', 'platform_admin', 'admin']

export const useUsersManagementFilters = () => {
  const getSavedFilters = useCallback(() => {
    // A URL search seed (e.g. from project member Details) must show exactly that member,
    // so stored filters from a previous Users page session are not merged in.
    // Likewise, a URL budgets seed (from the Budget management Users badge) must show exactly
    // that budget's users, so stored filters (e.g. a saved Project filter) are not merged in.
    const urlFilters = getFiltersFromUrl(USERS_FILTER_KEYS)
    const saved = (
      urlFilters.search || urlFilters.budgets
        ? urlFilters
        : getFilters<UsersManagementFilters>(FILTER_ENTITY.USERS_MANAGEMENT, USERS_FILTER_KEYS)
    ) as UsersManagementFilters
    if (saved.platform_role != null && !VALID_PLATFORM_ROLES.includes(saved.platform_role)) {
      saved.platform_role = null
    }
    if (saved.is_active != null && typeof saved.is_active !== 'boolean') {
      saved.is_active = null
    }
    return saved
  }, [])

  const [filterState, setFilterState] = useState(getSavedFilters())

  // A URL user_id seed (from project member Details) marks one row to highlight. It is read once,
  // kept apart from the filters, and honored only together with a search seed.
  const [highlightedUserId, setHighlightedUserId] = useState<string | null>(() => {
    const seed = getFiltersFromUrl({ simple: ['search', 'user_id'], boolean: [], multiple: [] })
    return seed.search && typeof seed.user_id === 'string' ? seed.user_id : null
  })

  const filters = useMemo(() => {
    const result = Object.keys(FILTER_INITIAL_STATE).reduce((result, key) => {
      if (filterState[key] === undefined) result[key] = FILTER_INITIAL_STATE[key]
      else result[key] = filterState[key]

      return result
    }, {} as UsersManagementFilters)
    return result
  }, [filterState])

  const handleFilterChange = useCallback((newFilters: UsersManagementFilters) => {
    const cleanFilters = cleanObject(newFilters)

    // Any filter change (apply, reset, saved-filter apply, search typing) ends the seeded highlight.
    setHighlightedUserId(null)

    try {
      const isReset = Object.values(newFilters).every((value) => {
        if (Array.isArray(value)) return value.length === 0
        if (typeof value === 'string') return value === ''
        if (typeof value === 'boolean') return false
        if (value === null) return true
        return !value
      })

      const filtersToApply = isReset ? FILTER_INITIAL_STATE : cleanFilters

      if (isReset) {
        setFilters(FILTER_ENTITY.USERS_MANAGEMENT, {})
        setFilterState({} as UsersManagementFilters)
      } else {
        setFilters(FILTER_ENTITY.USERS_MANAGEMENT, filtersToApply)
        setFilterState(filtersToApply as UsersManagementFilters)
      }
    } catch (error) {
      console.error('Error applying filters:', error)
    }
  }, [])

  return {
    filters,
    handleFilterChange,
    highlightedUserId,
  }
}
