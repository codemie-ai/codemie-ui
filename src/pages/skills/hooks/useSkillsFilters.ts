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

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import { SKILL_FILTER_INITIAL_STATE } from '@/constants/skills'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { skillCategorySource } from '@/pages/skills/utils/skillCategories'
import { skillsStore } from '@/store/skills'
import { SkillsFilters } from '@/types/entity/skill'
import { categoryIdsKey, keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import {
  FILTER_ENTITY,
  FilterKeys,
  getFilters,
  removeFilterValues,
  setFilters,
} from '@/utils/filters'
import { cleanObject } from '@/utils/helpers'

interface UseSkillsFiltersProps {
  scope: string
}

// Explicit so mcp_config_ids (and any other Skills-only key) stays scoped to Skills instead of
// defaulting onto unrelated callers of getFilters/getFiltersFromUrl (DataSourcesPage,
// UserSettings, ProjectSettings via useTableFilters) — see EPMCDME-15653 CR-005.
const SKILLS_FILTER_KEYS: FilterKeys = {
  simple: ['search', 'created_by'],
  boolean: [],
  multiple: ['project', 'categories', 'mcp_config_ids'],
}

/**
 * Centralized hook for managing skills filters
 * Handles getting saved filters, reacting to scope changes, and providing filter change callback
 */
export const useSkillsFilters = ({ scope }: UseSkillsFiltersProps) => {
  const [mcpConnectEnabled, mcpLoaded] = useMcpEnabled()
  // Only treat MCP as disabled once feature flags are known, so persisted filters survive load.
  const mcpDisabled = mcpLoaded && !mcpConnectEnabled
  const getFilterKey = useCallback(() => `${FILTER_ENTITY.SKILLS}.${scope}`, [scope])

  const getSavedFilters = useCallback(() => {
    return getFilters<SkillsFilters>(getFilterKey(), SKILLS_FILTER_KEYS)
  }, [getFilterKey])

  const [prevScope, setPrevScope] = useState(scope)
  const [filterState, setFilterState] = useState(getSavedFilters)

  // Render-phase reset: avoids a stale render cycle that would fire a duplicate API request
  if (prevScope !== scope) {
    setPrevScope(scope)
    setFilterState(getSavedFilters())
  }

  // Merge saved filters with initial state to ensure all keys exist
  const filters = useMemo(() => {
    const result = Object.keys(SKILL_FILTER_INITIAL_STATE).reduce((acc, key) => {
      if (filterState[key] !== undefined) {
        acc[key] = filterState[key]
      } else {
        acc[key] = SKILL_FILTER_INITIAL_STATE[key]
      }
      return acc
    }, {} as SkillsFilters)
    if (mcpDisabled) result.mcp_config_ids = []
    return result
  }, [filterState, mcpDisabled])

  // Clear the saved MCP filter when the feature is disabled
  useEffect(() => {
    if (!mcpDisabled) return
    const { mcp_config_ids: mcpConfigIds, ...rest } = getSavedFilters()
    if (mcpConfigIds?.length) setFilters(getFilterKey(), rest)
  }, [mcpDisabled, getSavedFilters, getFilterKey])

  // A saved or linked category id of a deleted category would keep filtering the list to nothing.
  // The cached list may predate a category created elsewhere, so an id it lacks is removed (from
  // the URL and the saved filters, that field only) only when a fresh list lacks it too; a failed
  // load removes nothing. No loaded flag gates this: a cache loaded at startup may be stale.
  const { skillCategories } = useSnapshot(skillsStore)
  const knownCategoriesKey = useMemo(
    () => categoryIdsKey(skillCategories.map(({ value }) => ({ id: value }))),
    [skillCategories]
  )
  useEffect(() => {
    let cancelled = false
    const savedIds = getSavedFilters().categories ?? []
    keepConfirmedCategoryIds(savedIds, skillCategorySource).then((kept) => {
      if (cancelled || !kept || kept.length === savedIds.length) return
      removeFilterValues(
        getFilterKey(),
        'categories',
        savedIds.filter((id) => !kept.includes(id))
      )
      setFilterState(getSavedFilters())
    })
    return () => {
      cancelled = true
    }
  }, [knownCategoriesKey, getSavedFilters, getFilterKey])

  // Handle filter changes
  const handleFilterChange = useCallback(
    async (newFilters: Record<string, unknown>) => {
      const cleanFilters = cleanObject(newFilters)

      try {
        // Check if all filter values are empty (reset scenario)
        const isReset = Object.values(newFilters).every((value) => {
          if (Array.isArray(value)) return value.length === 0
          if (typeof value === 'string') return value === ''
          if (value === null) return true
          return !value
        })

        if (isReset) {
          // Reset to initial state (not empty object) for consistent filter values
          setFilters(getFilterKey(), SKILL_FILTER_INITIAL_STATE)
          setFilterState(SKILL_FILTER_INITIAL_STATE as SkillsFilters)
        } else {
          setFilters(getFilterKey(), cleanFilters)
          setFilterState(cleanFilters as SkillsFilters)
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
