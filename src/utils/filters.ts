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

import isEqual from 'lodash/isEqual'

import { parseSearchParams, replace } from '@/hooks/useVueRouter'
import { userStore } from '@/store/user'

import storage from './storage'

const FILTERS_PREFIX = 'filters'

/**
 * Returns the localStorage key for a given filter entity.
 * Exposes the private FILTERS_PREFIX format so callers can write to the
 * correct key directly without duplicating the prefix constant.
 */
export const getFilterStorageKey = (entityKey: string): string => `${FILTERS_PREFIX}_${entityKey}`

export enum FILTER_ENTITY {
  ASSISTANTS = 'assistants',
  SKILLS = 'skills',
  WORKFLOWS = 'workflows',
  DATASOURCES = 'datasources',
  KATAS = 'katas',
  ANALYTICS = 'analytics',
  ANALYTICS_LEADERBOARD = 'analytics_leaderboard',
  CLI_ANALYTICS = 'local_analytics',
  USERS_MANAGEMENT = 'users_management',
  FAVORITES = 'favorites',
  PROJECTS = 'projects',
  INTEGRATIONS = 'integrations',
  COHORTS = 'cohorts',
  SCHEDULERS = 'schedulers',
}

export type FilterKeys = {
  simple: string[]
  boolean: string[]
  multiple: string[]
}

const knownFilterKeys: FilterKeys = {
  simple: [
    'search',
    'name',
    'created_by',
    'status',
    'level',
    'author',
    'time_period',
    'start_date',
    'end_date',
    'user_type',
    'platform_role',
  ],
  boolean: ['is_global', 'shared'],
  multiple: [
    'project',
    'index_type',
    'type',
    'categories',
    'roles',
    'tags',
    'users',
    'projects',
    'budgets',
    'integration_type',
  ],
}

/**
 * Workflows-specific URL parameter schema. `mcp_config_ids` is scoped here rather
 * than appended to `knownFilterKeys` because that list is the default `filterKeys`
 * for every `getFilters()`/`getFiltersFromUrl()` call that doesn't pass its own
 * keys (e.g. DataSourcesPage, DataSourceFilters, useTableFilters) — appending it
 * there would leak a stray `mcp_config_ids` URL/storage value into those entities'
 * filters and, for DataSourcesPage, into its API request payload.
 */
export const WORKFLOWS_FILTER_KEYS: FilterKeys = {
  ...knownFilterKeys,
  multiple: [...knownFilterKeys.multiple, 'mcp_config_ids'],
}
/**
 * URL parameter schema per entity, for entities whose params differ from `knownFilterKeys`.
 * `getFilters` picks the entry for the entity it is given.
 */
const ENTITY_FILTER_KEYS: Record<string, FilterKeys> = {
  [FILTER_ENTITY.INTEGRATIONS]: {
    simple: ['search', 'created_by', 'scope'],
    boolean: ['is_global'],
    multiple: ['project', 'type'],
  },
  [FILTER_ENTITY.COHORTS]: {
    simple: [],
    boolean: [],
    multiple: ['type', 'country', 'job_title', 'primary_skill', 'job_title_group'],
  },
  [FILTER_ENTITY.SCHEDULERS]: {
    simple: ['search', 'resourceType', 'status', 'lastRunStatus', 'scope'],
    boolean: [],
    multiple: ['projectId', 'resourceId'],
  },
}

/**
 * URL marker of a drill-down link: the list opens with the URL filters only, and they replace
 * the saved ones.
 */
export const FILTERS_ONLY_PARAM = 'filters_only'

/** Removes the marker so that it applies once and cannot overwrite filters saved later. */
const consumeFiltersOnlyMarker = (): boolean => {
  const url = new URL(window.location.href)
  if (url.searchParams.get(FILTERS_ONLY_PARAM) !== 'true') return false

  url.searchParams.delete(FILTERS_ONLY_PARAM)
  window.history.replaceState(window.history.state, '', url)
  return true
}

/**
 * Get filters for a specific entity, prioritizing URL filters over storage filters.
 * A URL carrying `FILTERS_ONLY_PARAM` first replaces the saved filters with the URL ones.
 * @param entityKey - Entity key (e.g. 'assistants')
 * @param filterKeys - URL parameter schema for this entity. Defaults to the entity's entry in
 *   `ENTITY_FILTER_KEYS`, else `knownFilterKeys`, so the global list is not polluted.
 * @returns Combined filters from URL and localStorage
 */
export const getFilters = <T extends object>(
  entityKey: string,
  filterKeys: FilterKeys = ENTITY_FILTER_KEYS[entityKey] ?? knownFilterKeys
): T => {
  if (!entityKey) {
    throw new Error('Entity key is required for filter operations')
  }

  const userId = userStore.user?.userId
  if (!userId) return {} as T

  // Get filters from URL and storage
  const urlFilters = getFiltersFromUrl(filterKeys)
  const key = `${FILTERS_PREFIX}_${entityKey}`
  const filtersOnly = consumeFiltersOnlyMarker()
  if (filtersOnly) storage.put(userId, key, urlFilters)
  const storageFilters = filtersOnly ? ({} as T) : storage.getObject<T>(userId, key)

  // Create a result object to store the combined filters
  const result = {}

  // Process all filter keys by type
  Object.entries(filterKeys).forEach(([_type, keys]) => {
    keys.forEach((key) => {
      // Check if URL filter exists for this key
      const urlValue = urlFilters[key]
      const storageValue = storageFilters[key]
      if (key === 'is_global') {
        if (urlValue === undefined && storageValue === undefined) result[key] = null
        else result[key] = String(urlValue || storageValue)
        return
      }

      // Priority: URL filters > storage filters
      // If URL filter exists (not null or undefined), use it
      // Otherwise, use storage filter if it exists
      if (urlValue != null) {
        result[key] = urlValue
      } else if (storageValue != null) {
        result[key] = storageValue
      }
    })
  })

  return result as T
}

/**
 * Extract filters from URL query parameters
 * @param keys - URL parameter schema to parse. Defaults to `knownFilterKeys`.
 * @returns Filters object from URL or empty object if not found
 */
export const getFiltersFromUrl = (keys: FilterKeys = knownFilterKeys): Record<string, unknown> => {
  try {
    const { search } = window.location
    if (!search) return {}

    const searchParams = new URLSearchParams(search)

    return Object.entries(keys).reduce<Record<string, unknown>>((filters, [type, keys]) => {
      keys.forEach((key) => {
        const values = type === 'multiple' ? searchParams.getAll(key) : searchParams.get(key)

        if (type === 'simple' && values) {
          filters[key] = values
        } else if (type === 'boolean' && values === 'true') {
          filters[key] = true
        } else if (type === 'boolean' && values === 'false') {
          filters[key] = false
        } else if (type === 'multiple' && Array.isArray(values)) {
          const nonEmptyValues = values.filter(Boolean)
          if (nonEmptyValues.length > 0) {
            filters[key] = nonEmptyValues
          }
        }
      })

      return filters
    }, {})
  } catch (error) {
    console.error('Error parsing URL filters:', error)
    return {}
  }
}

/**
 * Set filters in URL and localStorage
 * @param entityKey - Entity key (e.g. 'assistants.visible_to_user')
 * @param filters - Filters object to store
 */
export const setFilters = <T extends object>(entityKey: string, filters: T): void => {
  if (!entityKey) {
    throw new Error('Entity key is required for filter operations')
  }

  const userId = userStore.user?.userId
  if (!userId) return

  // Update URL with filters
  updateUrlWithFilters(filters)

  // Also store in localStorage as fallback
  const key = `${FILTERS_PREFIX}_${entityKey}`
  storage.put(userId, key, filters)
}

/**
 * Removes values from one multi-value filter in each place it is kept. The URL entry is replaced
 * in place with every other parameter left as it is, and the stored filters change in that field
 * only. Unlike `setFilters`, nothing a link put in the URL is copied into the saved filters.
 * @param entityKey - Entity key (e.g. 'workflows.all')
 * @param field - Multi-value filter key (e.g. 'categories')
 * @param values - Values to remove
 */
export const removeFilterValues = (entityKey: string, field: string, values: string[]): void => {
  const userId = userStore.user?.userId
  if (!userId || values.length === 0) return
  const removed = new Set(values)

  const params = new URLSearchParams(globalThis.location.search)
  const urlValues = params.getAll(field)
  if (urlValues.some((value) => removed.has(value))) {
    params.delete(field)
    urlValues.filter((value) => !removed.has(value)).forEach((value) => params.append(field, value))
    replace({ query: parseSearchParams(params) })
  }

  const key = getFilterStorageKey(entityKey)
  const stored = storage.getObject<Record<string, unknown>>(userId, key)
  const storedValues = stored[field]
  if (Array.isArray(storedValues) && storedValues.some((value) => removed.has(value))) {
    storage.put(userId, key, {
      ...stored,
      [field]: storedValues.filter((value) => !removed.has(value)),
    })
  }
}

/**
 * Update URL with filters
 * @param filters - Filters object to add to URL
 */
export const updateUrlWithFilters = <T extends object>(filters: T): void => {
  try {
    const { search } = window.location
    const searchParams = new URLSearchParams()

    // Always preserve tab from current URL
    if (search) {
      const currentParams = new URLSearchParams(search)
      const tab = currentParams.get('tab')
      if (tab) searchParams.set('tab', tab)
    }

    // Add all filters except tab
    Object.entries(filters).forEach(([key, value]) => {
      if (key === 'tab' || value === null || value === undefined || value === '') return

      if (Array.isArray(value)) {
        if (value.length > 0) {
          value.forEach((item) => searchParams.append(key, String(item)))
        }
      } else {
        searchParams.set(key, String(value))
      }
    })

    replace({ query: parseSearchParams(searchParams) })
  } catch (error) {
    console.error('Error updating URL with filters:', error)
  }
}

/**
 * Clear filters from URL and localStorage
 * @param entityKey - Entity key (e.g. 'assistants.visible_to_user')
 */
export const clearFilters = (entityKey: string): void => {
  if (!entityKey) {
    throw new Error('Entity key is required for filter operations')
  }

  const userId = userStore.user?.userId
  if (!userId) return

  // Clear URL filters
  clearUrlFilters()

  // Clear localStorage filters
  const key = `${FILTERS_PREFIX}_${entityKey}`
  storage.remove(userId, key)
}

/**
 * Clear all filters from URL
 * Works with both React and Vue router by manipulating the URL directly
 */
const PRESERVED_PARAMS = ['tab']

export const clearUrlFilters = (): void => {
  try {
    const { pathname, search, hash } = window.location

    if (!search) return

    const existingParams = new URLSearchParams(search)
    const preservedParams = new URLSearchParams()

    // Preserve specified parameters
    PRESERVED_PARAMS.forEach((param) => {
      const value = existingParams.get(param)
      if (value) {
        preservedParams.set(param, value)
      }
    })

    const preservedString = preservedParams.toString()
    const newUrl = `${pathname}${preservedString ? `?${preservedString}` : ''}${hash}`

    window.history.replaceState({}, '', newUrl)
  } catch (error) {
    console.error('Error clearing URL filters:', error)
  }
}

/**
 * Update filters in URL and localStorage
 * @param entityKey - Entity key (e.g. 'assistants.visible_to_user')
 * @param filterUpdates - Filters updates to apply
 */
export const updateFilters = (entityKey: string, filterUpdates: Record<string, unknown>): void => {
  if (!entityKey) {
    throw new Error('Entity key is required for filter operations')
  }

  const userId = userStore.user?.userId
  if (!userId) return

  // Get current filters (prioritizing URL filters)
  const currentFilters = getFilters(entityKey)
  const updatedFilters = { ...currentFilters, ...filterUpdates }

  // Update both URL and localStorage
  setFilters(entityKey, updatedFilters)
}

export const getChangedKeys = (
  a: Record<string, string | string[]>,
  b: Record<string, string | string[]>
): string[] => {
  return Object.keys(a).filter((key) => {
    const aVal = Array.isArray(a[key]) ? a[key] : [a[key]]
    const bVal = Array.isArray(b[key]) ? b[key] : [b[key]]
    return !isEqual(aVal, bVal)
  })
}

export const getInitialAssistantFilters = (queryFilterValues) => ({
  search: queryFilterValues.search || '',
  project: queryFilterValues.project || [],
  created_by: queryFilterValues.created_by || '',
  is_global: queryFilterValues.is_global ?? false,
  shared: queryFilterValues.shared ?? null,
  categories: queryFilterValues.categories || [],
})

export const checkEmptyFilters = (filters) => {
  return Object.values(filters).every(
    (value) =>
      value === null ||
      value === undefined ||
      value === '' ||
      (Array.isArray(value) && value.length === 0)
  )
}

export const createEmptyFilters = (filters) => {
  return Object.keys(filters).reduce((acc, key) => {
    if (Array.isArray(filters[key])) {
      acc[key] = []
    } else if (typeof filters[key] === 'string') {
      acc[key] = ''
    } else {
      acc[key] = null
    }
    return acc
  }, {} as Record<string, unknown>)
}

export default {
  getFilters,
  setFilters,
  clearFilters,
  updateFilters,
  getChangedKeys,
  FILTER_ENTITY,
  checkEmptyFilters,
}
