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

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSnapshot } from 'valtio'

import { ASSISTANT_INDEX_SCOPES, FILTER_INITIAL_STATE } from '@/constants/assistants'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'
import { categoryIdsKey, keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import {
  FILTER_ENTITY,
  FilterKeys,
  getFilters,
  removeFilterValues,
  setFilters,
  updateUrlWithFilters,
} from '@/utils/filters'
import { cleanObject } from '@/utils/helpers'

interface UseAssistantFiltersProps {
  scope: string
}

export interface AssistantFilters extends Record<string, unknown> {
  search: string
  project: string[]
  created_by: string
  is_global: boolean | null
  shared: boolean | null
  categories: string[]
  sort_by: string | null
  sort_order: string
  integration_type: string[]
  mcp_config_ids: string[]
}

// Explicit so mcp_config_ids stays scoped to Assistants instead of defaulting onto unrelated
// callers of getFilters/getFiltersFromUrl.
const ASSISTANT_FILTER_KEYS: FilterKeys = {
  simple: ['search', 'created_by'],
  boolean: ['is_global', 'shared'],
  multiple: ['project', 'categories', 'integration_type', 'mcp_config_ids'],
}

/**
 * Centralized hook for managing assistant filters
 * Handles getting saved filters, reacting to scope changes, and providing filter change callback
 */
export const useAssistantFilters = ({ scope }: UseAssistantFiltersProps) => {
  const [mcpConnectEnabled, mcpLoaded] = useMcpEnabled()
  // Only treat MCP as disabled once feature flags are known, so persisted filters survive load.
  const mcpDisabled = mcpLoaded && !mcpConnectEnabled
  const getFilterKey = useCallback(() => `${FILTER_ENTITY.ASSISTANTS}.${scope}`, [scope])

  const getSavedFilters = useCallback(() => {
    return getFilters<AssistantFilters>(getFilterKey(), ASSISTANT_FILTER_KEYS)
  }, [getFilterKey])

  const [filterState, setFilterState] = useState(getSavedFilters())

  // When scope changes, synchronously reset filterState to the new scope's saved filters.
  // This prevents the parent's load-effect from firing once with the previous scope's stale
  // state before the async useEffect below gets a chance to correct it (race condition where
  // the wrong API call could resolve last and overwrite the correct results).
  const [prevScope, setPrevScope] = useState(scope)
  if (prevScope !== scope) {
    setPrevScope(scope)
    setFilterState(getSavedFilters())
  }

  // Merge saved filters with initial state to ensure all keys exist
  const filters = useMemo(() => {
    const result = Object.keys(FILTER_INITIAL_STATE).reduce((result, key) => {
      if (filterState[key] !== undefined) {
        result[key] = filterState[key]
      } else {
        result[key] = FILTER_INITIAL_STATE[key]
      }
      return result
    }, {} as AssistantFilters)
    result[scope] = null

    // Marketplace-only sorting must not leak into other scopes via persisted state
    if (scope !== ASSISTANT_INDEX_SCOPES.MARKETPLACE) {
      result.sort_by = null
    }

    // MCP config filter only applies on the ALL tab when MCP Connect is enabled
    if (scope !== ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER || mcpDisabled) {
      result.mcp_config_ids = []
    }

    return result
  }, [filterState, scope, mcpDisabled])

  // Clear MCP filter from localStorage when feature is disabled
  useEffect(() => {
    if (scope === ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER && mcpDisabled) {
      const filterKey = getFilterKey()
      const saved = getFilters<AssistantFilters>(filterKey, ASSISTANT_FILTER_KEYS)
      if (saved.mcp_config_ids && saved.mcp_config_ids.length > 0) {
        const updated: Record<string, any> = { ...saved }
        delete updated.mcp_config_ids
        setFilters(filterKey, updated)
      }
    }
  }, [scope, mcpDisabled, getFilterKey])

  // Saved category ids of a deleted category would keep filtering the list to nothing. Only a
  // loaded list can say an id is unknown, and an id it lacks is dropped only once a fresh list
  // confirms it (the cached one may predate a category created elsewhere). Only the confirmed-gone
  // ids are removed, from the URL and the saved filters each, so a link's other filters are not
  // saved.
  const { assistantCategories, assistantCategoriesLoaded } = useSnapshot(assistantsStore)
  const knownCategoriesKey = useMemo(
    () => categoryIdsKey(assistantCategories),
    [assistantCategories]
  )
  useEffect(() => {
    let cancelled = false
    if (assistantCategoriesLoaded) {
      const filterKey = getFilterKey()
      const savedIds =
        getFilters<AssistantFilters>(filterKey, ASSISTANT_FILTER_KEYS).categories ?? []
      keepConfirmedCategoryIds(savedIds).then((kept) => {
        if (cancelled || !kept || kept.length === savedIds.length) return
        removeFilterValues(
          filterKey,
          'categories',
          savedIds.filter((id) => !kept.includes(id))
        )
        setFilterState(getFilters<AssistantFilters>(filterKey, ASSISTANT_FILTER_KEYS))
      })
    }
    return () => {
      cancelled = true
    }
  }, [knownCategoriesKey, assistantCategoriesLoaded, getFilterKey])

  // Re-read filters from storage once userId becomes available (handles initial page load
  // where userStore.user is null at mount time and getFilters returns {} as a result).
  // Also syncs the URL to reflect the restored filters so that ?search=value reappears
  // after navigating away and back (clearUrlFilters strips it on navigation, so we restore it here).
  const { user } = useSnapshot(userStore)
  useEffect(() => {
    if (user?.userId) {
      const saved = getSavedFilters()
      setFilterState(saved)
      if (Object.keys(saved).length > 0) {
        updateUrlWithFilters(saved)
      }
    }
  }, [user?.userId, getSavedFilters])

  // Handle filter changes
  const handleFilterChange = useCallback(
    async (newFilters: Record<string, unknown>) => {
      const cleanFilters = cleanObject(newFilters)

      // sort_order is only meaningful when sort_by is set; strip it when sort_by is absent
      // so the default 'desc' value does not mark the filter state as non-empty.
      if (!cleanFilters.sort_by) {
        delete cleanFilters.sort_order
      }

      try {
        // Check if all filter values are empty (reset scenario).
        // Use cleanFilters (post-deletion) so that the stripped sort_order default
        // does not prevent isReset from going true when the user clears all filters.
        const isReset = Object.values(cleanFilters).every((value) => {
          if (Array.isArray(value)) return value.length === 0
          if (typeof value === 'string') return value === ''
          if (typeof value === 'boolean') return false
          if (value === null) return true
          return !value
        })

        const filtersToApply = isReset ? FILTER_INITIAL_STATE : cleanFilters

        if (isReset) {
          setFilters(getFilterKey(), {})
          setFilterState({} as AssistantFilters)
        } else {
          setFilters(getFilterKey(), filtersToApply)
          setFilterState(filtersToApply as AssistantFilters)
        }
      } catch (error) {
        console.error('Error applying filters:', error)
      }
    },
    [getFilterKey]
  )

  return {
    filters,
    handleFilterChange,
  }
}
