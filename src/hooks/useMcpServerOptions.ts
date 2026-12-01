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

import { useState, useCallback, useEffect, useMemo } from 'react'

import { mcpStore } from '@/store/mcp'
import { FilterOption } from '@/types/filters'

const MCP_OPTIONS_PAGE_SIZE = 50

/**
 * Server-searchable MCP server options for filter multiselects.
 *
 * `mcpServerOptions` is the current search result plus any selected id that is missing from it
 * (a persisted/URL selection, or one made before the search term changed), labelled with the
 * server name so the selection never degrades to a raw id. Ids that cannot be resolved
 * (deleted/inaccessible) fall back to the id itself.
 */
export const useMcpServerOptions = (selectedIds: string[] = []) => {
  const [searchResults, setSearchResults] = useState<FilterOption[]>([])
  const [resolvedNames, setResolvedNames] = useState<Record<string, string>>({})

  const loadMcpServerOptions = useCallback(async (value = '') => {
    try {
      const configs = await mcpStore.searchConfigs(value, MCP_OPTIONS_PAGE_SIZE)
      setSearchResults(configs.map((config) => ({ label: config.name, value: config.id })))
    } catch (error) {
      console.error('Error loading MCP server options:', error)
    }
  }, [])

  const missingKey = useMemo(() => {
    const loaded = new Set(searchResults.map((option) => option.value))
    return JSON.stringify(selectedIds.filter((id) => !!id && !loaded.has(id)))
  }, [searchResults, selectedIds])

  useEffect(() => {
    const missing = (JSON.parse(missingKey) as string[]).filter((id) => !resolvedNames[id])
    let cancelled = false

    if (missing.length > 0) {
      Promise.allSettled(
        missing.map((id) => mcpStore.getCachedConfig(id) ?? mcpStore.getConfig(id))
      ).then((results) => {
        if (cancelled) return
        const names: Record<string, string> = {}
        results.forEach((result, index) => {
          if (result.status === 'fulfilled' && result.value?.name) {
            names[missing[index]] = result.value.name
          }
        })
        if (Object.keys(names).length) setResolvedNames((prev) => ({ ...prev, ...names }))
      })
    }

    return () => {
      cancelled = true
    }
    // resolvedNames intentionally omitted: it only gates already-resolved ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey])

  const mcpServerOptions = useMemo(() => {
    const loaded = new Set(searchResults.map((option) => option.value))
    const extras = (JSON.parse(missingKey) as string[])
      .filter((id) => !loaded.has(id))
      .map((id) => ({ label: resolvedNames[id] ?? id, value: id }))
    return [...searchResults, ...extras]
  }, [searchResults, missingKey, resolvedNames])

  return { mcpServerOptions, loadMcpServerOptions }
}
