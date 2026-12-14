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

import { useState, useCallback } from 'react'

import { MCP_SEARCH_DEBOUNCE_MS } from '@/constants/mcp'
import { useDebouncedApply } from '@/hooks/useDebounceApply'

export interface MCPManagementSearch {
  /** Raw search box text */
  searchText: string
  /** Trimmed text last applied to the list; undefined when empty */
  activeSearch: string | undefined
  setSearchText: (text: string) => void
  clearSearch: () => void
}

/**
 * Search box state for the MCP catalog. The typed text is applied after a debounce pause and is
 * passed to `onApply`, which the caller uses to reload the list. The hook does not fetch anything.
 */
export const useMCPManagementSearch = (
  onApply: (search: string | undefined) => void
): MCPManagementSearch => {
  const [searchText, setSearchText] = useState('')
  const [activeSearch, setActiveSearch] = useState<string | undefined>(undefined)

  // Reads the text from its closure: useDebouncedApply runs it with no arguments.
  const applySearch = useCallback(() => {
    const next = searchText.trim() || undefined
    setActiveSearch(next)
    onApply(next)
  }, [searchText, onApply])

  useDebouncedApply(searchText, MCP_SEARCH_DEBOUNCE_MS, applySearch)

  const clearSearch = useCallback(() => setSearchText(''), [])

  return { searchText, activeSearch, setSearchText, clearSearch }
}
