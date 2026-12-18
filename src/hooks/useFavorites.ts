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
import { useSnapshot } from 'valtio'

import { HOSTED_DEFAULT_PER_PAGE, RESOURCE_KEYS } from '@/constants/favorites'
import { favoritesStore } from '@/store/favorites'
import { preferencesStore } from '@/store/preferences'
import { FavoriteItem, FavoritesFilters, ResourceType } from '@/types/entity/favorites'

/** Star state of one resource, derived from the reactive preferences snapshot. */
export const useIsFavorited = (type: ResourceType, id: string): boolean => {
  const { preferences } = useSnapshot(preferencesStore)
  const { prefsKey } = RESOURCE_KEYS[type]
  return (preferences?.favorites?.[prefsKey] ?? []).includes(id)
}

export interface UseFavoriteToggleResult {
  isFavorited: boolean
  /** True while an add or remove write is in flight. */
  loading: boolean
  /** True while the removal confirmation is open. */
  showRemove: boolean
  cancelRemove: () => void
  /** Adds the favorite, or opens the removal confirmation when it already is one. */
  toggle: () => Promise<void>
  confirmRemove: () => Promise<void>
}

export interface UseFavoriteToggleOptions {
  onRemoved?: () => void
  /** Star state the item itself carries (`is_favorited`), used until preferences say so. */
  assumeFavorited?: boolean
}

/**
 * Star toggle with the removal confirmation. A second click while a write is in flight is ignored
 * (a ref, not state, so two clicks in the same tick cannot both start a write). Removing calls
 * `onRemoved` and closes the confirmation only when the removal succeeded, so a failure can be retried.
 */
export const useFavoriteToggle = (
  type: ResourceType,
  id: string,
  name: string,
  { onRemoved, assumeFavorited = false }: UseFavoriteToggleOptions = {}
): UseFavoriteToggleResult => {
  const isFavorited = useIsFavorited(type, id) || assumeFavorited
  const [showRemove, setShowRemove] = useState(false)
  const [loading, setLoading] = useState(false)
  const inFlight = useRef(false)

  const run = async <T>(action: () => Promise<T>): Promise<T | null> => {
    if (inFlight.current) return null
    inFlight.current = true
    setLoading(true)
    try {
      return await action()
    } finally {
      inFlight.current = false
      setLoading(false)
    }
  }

  const toggle = async () => {
    if (isFavorited) {
      setShowRemove(true)
      return
    }
    await run(() => favoritesStore.addFavorite(type, id, name))
  }

  const confirmRemove = async () => {
    const removed = await run(() => favoritesStore.removeFavorite(type, id))
    if (!removed) return
    setShowRemove(false)
    onRemoved?.()
  }

  return {
    isFavorited,
    loading,
    showRemove,
    cancelRemove: () => setShowRemove(false),
    toggle,
    confirmRemove,
  }
}

/**
 * Resource types whose favorites list fetch is guarded against out-of-order responses, and so the
 * only ones `useFavoritesPaging` accepts. Add a type here together with its `PAGE_FETCHES` entry.
 */
export type PagedFavoriteType = typeof ResourceType.HOSTED_APP

type FavoritesPageFetch = (
  filters: Partial<FavoritesFilters>,
  page: number,
  perPage: number
) => Promise<boolean | null>

const PAGE_FETCHES: Record<PagedFavoriteType, FavoritesPageFetch> = {
  [ResourceType.HOSTED_APP]: (filters, page, perPage) =>
    favoritesStore.fetchFavoriteHostedApps(filters, page, perPage),
}

const fetchFavoritesPage = (
  type: PagedFavoriteType,
  filters: Partial<FavoritesFilters>,
  page: number,
  perPage: number
) => PAGE_FETCHES[type](filters, page, perPage)

export interface UseFavoritesPagingResult {
  page: number
  perPage: number
  items: readonly FavoriteItem[]
  pagination: { page: number; perPage: number; totalPages: number }
  loadError: boolean
  /** True before any `loadPage` call has ever been attempted, and while one is in flight
   *  (including the step-back loop's intermediate fetches). False once a call settles. */
  loading: boolean
  /** False until the first load of this mount has settled, so a page can hold back cards cached
   *  by an earlier visit. Reset by `resetPage`. */
  ready: boolean
  /** Fetches `page` (defaulting perPage to the current one); jumps to the last page while the
   *  result is an empty, successfully-fetched page past page 0. Sets `loadError` from the fetch's
   *  own ok/fail result, not from "empty". */
  loadPage: (page: number, perPage?: number) => Promise<void>
  /** Resets local page/perPage to 0 / the given value, without fetching. For a consumer (the
   *  global "all" Favorites view) that fetches through a different, bundled call and only needs
   *  this hook's page bookkeeping reset to match. */
  resetPage: (perPage?: number) => void
}

/** Paging of one favorites list; compiles only for the types in `PagedFavoriteType` (hosted apps today). */
export const useFavoritesPaging = (
  type: PagedFavoriteType,
  filters: Partial<FavoritesFilters>,
  initialPerPage: number = HOSTED_DEFAULT_PER_PAGE
): UseFavoritesPagingResult => {
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(initialPerPage)
  const [loadError, setLoadError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const aliveRef = useRef(true)
  const loadSequenceRef = useRef(0)
  const { storeKey } = RESOURCE_KEYS[type]
  const snapshot = useSnapshot(favoritesStore)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      loadSequenceRef.current += 1
    }
  }, [])

  const loadPage = useCallback(
    async (requestedPage: number, requestedPerPage = perPage) => {
      loadSequenceRef.current += 1
      const sequence = loadSequenceRef.current
      const isCurrent = () => aliveRef.current && sequence === loadSequenceRef.current
      setLoading(true)
      let current = requestedPage
      setPage(current)
      setPerPage(requestedPerPage)
      let ok = await fetchFavoritesPage(type, filters, current, requestedPerPage)
      if (!isCurrent() || ok === null) return
      setLoadError(!ok)
      while (ok && current > 0 && favoritesStore[storeKey].length === 0) {
        const lastPage = Math.max(0, favoritesStore[`${storeKey}Pagination`].totalPages - 1)
        current = lastPage < current ? lastPage : current - 1
        setPage(current)
        // biome-ignore lint/performance/noAwaitInLoops: requests must run sequentially
        ok = await fetchFavoritesPage(type, filters, current, requestedPerPage)
        if (!isCurrent() || ok === null) return
        setLoadError(!ok)
      }
      if (isCurrent()) {
        setLoading(false)
        setReady(true)
      }
    },
    [type, storeKey, filters, perPage]
  )

  const resetPage = useCallback(
    (nextPerPage = initialPerPage) => {
      loadSequenceRef.current += 1
      setPage(0)
      setPerPage(nextPerPage)
      setReady(false)
    },
    [initialPerPage]
  )

  return {
    page,
    perPage,
    items: snapshot[storeKey],
    pagination: snapshot[`${storeKey}Pagination`],
    loadError,
    loading,
    ready,
    loadPage,
    resetPage,
  }
}
