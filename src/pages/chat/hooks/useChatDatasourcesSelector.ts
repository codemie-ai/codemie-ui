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

import { useCallback, useEffect, useRef, useState } from 'react'

import { INDEX_STATUSES } from '@/constants/dataSources'
import { dataSourceStore } from '@/store/dataSources'
import { ContextOverrideItem } from '@/utils/chatStorageUtils'
import { getContextTypeLabel } from '@/utils/indexing'

const SEARCH_DEBOUNCE_MS = 250

interface UseChatDatasourcesSelectorReturn {
  options: ContextOverrideItem[]
  loading: boolean
  searchQuery: string
  setSearchQuery: (query: string) => void
  initialLoad: () => Promise<void>
  reset: () => void
}

/**
 * Datasource list for the chat datasource modal: completed datasources accessible to the user (any project), searched on
 * the server. Only the latest request may update the list.
 */
export const useChatDatasourcesSelector = (): UseChatDatasourcesSelectorReturn => {
  const [options, setOptions] = useState<ContextOverrideItem[]>([])
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const latestRequest = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = undefined
  }, [])

  const load = useCallback(async (query: string) => {
    latestRequest.current += 1
    const requestId = latestRequest.current
    setLoading(true)
    try {
      const indexes = await dataSourceStore.getDataSourceOptions({
        ...(query && { query }),
        status: INDEX_STATUSES.COMPLETED,
      })
      if (requestId !== latestRequest.current) return
      setOptions(
        indexes.map((index: any) => ({
          id: index.id,
          name: index.repo_name,
          context_type: getContextTypeLabel(index.index_type),
        }))
      )
    } catch (error) {
      console.error('[useChatDatasourcesSelector] Error fetching datasources:', error)
      if (requestId === latestRequest.current) setOptions([])
    } finally {
      if (requestId === latestRequest.current) setLoading(false)
    }
  }, [])

  const search = useCallback(
    (query: string) => {
      setSearchQuery(query)
      clearTimer()
      timer.current = setTimeout(() => load(query), SEARCH_DEBOUNCE_MS)
    },
    [load, clearTimer]
  )

  const initialLoad = useCallback(async () => {
    clearTimer()
    setSearchQuery('')
    await load('')
  }, [load, clearTimer])

  const reset = useCallback(() => {
    clearTimer()
    latestRequest.current += 1
    setOptions([])
    setLoading(false)
    setSearchQuery('')
  }, [clearTimer])

  useEffect(() => clearTimer, [clearTimer])

  return { options, loading, searchQuery, setSearchQuery: search, initialLoad, reset }
}
