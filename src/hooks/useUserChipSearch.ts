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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import toaster from '@/utils/toaster'

const MIN_SEARCH_LENGTH = 2
const SEARCH_DEBOUNCE_MS = 300
const SEARCH_PAGE_SIZE = 100
const TARGET_RESULTS = 10
const MAX_SEARCH_PAGES = 10

export interface RawUser {
  id: string
  name: string | null
  email: string
}

export type UserSearchFn = (query: string, perPage: number, page: number) => Promise<RawUser[]>

interface UseUserChipSearchParams {
  search: UserSearchFn
  excludeIds: Set<string>
}

interface UserChipOption {
  label: string
  value: string
}

interface UseUserChipSearchResult {
  options: UserChipOption[]
  loading: boolean
  hint: boolean
  onFilter: (q: string) => void
  rememberSelected: (ids: string[]) => void
  labelFor: (id: string) => string | undefined
  reset: () => void
}

const toLabel = (u: RawUser) => (u.name ? `${u.name} (${u.email})` : u.email)

export const useUserChipSearch = ({
  search,
  excludeIds,
}: UseUserChipSearchParams): UseUserChipSearchResult => {
  const [rawUsers, setRawUsers] = useState<RawUser[]>([])
  const [capped, setCapped] = useState(false)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const requestIdRef = useRef(0)
  const rawUsersRef = useRef<RawUser[]>([])
  const retainedLabelsRef = useRef<Map<string, string>>(new Map())
  const excludeIdsRef = useRef(excludeIds)
  excludeIdsRef.current = excludeIds

  const clearResults = useCallback(() => {
    rawUsersRef.current = []
    setRawUsers([])
    setCapped(false)
  }, [])

  // Members are dropped as pages arrive, so a query whose first matches are all members still
  // reaches eligible users instead of stopping at the first page.
  const runSearch = useCallback(
    async (q: string) => {
      requestIdRef.current += 1
      const requestId = requestIdRef.current
      setLoading(true)
      try {
        const found: RawUser[] = []
        let eligible = 0
        let exhausted = false
        for (let page = 0; page < MAX_SEARCH_PAGES; page += 1) {
          // Sequential on purpose: stop paging as soon as enough eligible users were found
          // biome-ignore lint/performance/noAwaitInLoops: sequential on purpose
          const users = await search(q, SEARCH_PAGE_SIZE, page)
          if (requestId !== requestIdRef.current) return
          found.push(...users)
          eligible += users.filter((u) => !excludeIdsRef.current.has(u.id)).length
          if (users.length < SEARCH_PAGE_SIZE) {
            exhausted = true
            break
          }
          if (eligible >= TARGET_RESULTS) break
        }
        rawUsersRef.current = found
        setRawUsers(found)
        setCapped(!exhausted && eligible < TARGET_RESULTS)
      } catch (error: any) {
        if (requestId !== requestIdRef.current) return
        console.error('Failed to search users:', error)
        toaster.error(error?.parsedError?.message || error?.message || 'Failed to search users')
        clearResults()
      } finally {
        if (requestId === requestIdRef.current) setLoading(false)
      }
    },
    [search, clearResults]
  )

  // Every query change schedules a search, even one that returns to the last searched text: the
  // results were cleared on the edit, so skipping the search would leave the picker loading.
  useEffect(() => {
    if (query.length < MIN_SEARCH_LENGTH) return undefined
    const timer = setTimeout(() => runSearch(query), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query, runSearch])

  // Every query change drops the previous results and invalidates in-flight requests, so the
  // list never offers users that belong to an earlier search.
  const onFilter = useCallback(
    (q: string) => {
      setQuery(q)
      requestIdRef.current += 1
      clearResults()
      setLoading(q.length >= MIN_SEARCH_LENGTH)
    },
    [clearResults]
  )

  const options: UserChipOption[] = useMemo(
    () =>
      rawUsers
        .filter((u) => !excludeIds.has(u.id))
        .map((u) => ({ label: toLabel(u), value: u.id })),
    [rawUsers, excludeIds]
  )

  const hint = capped && options.length === 0

  const rememberSelected = useCallback((ids: string[]) => {
    ids.forEach((id) => {
      const user = rawUsersRef.current.find((u) => u.id === id)
      if (user) retainedLabelsRef.current.set(id, toLabel(user))
    })
  }, [])

  const labelFor = useCallback((id: string) => retainedLabelsRef.current.get(id), [])

  const reset = useCallback(() => {
    requestIdRef.current += 1
    retainedLabelsRef.current = new Map()
    clearResults()
    setLoading(false)
    setQuery('')
  }, [clearResults])

  return { options, loading, hint, onFilter, rememberSelected, labelFor, reset }
}
