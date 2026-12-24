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

import { assistantsStore } from '@/store/assistants'

/**
 * The saved category ids that still name a category, in their saved order. Call it only once a
 * category list has loaded: before that an empty list means "unknown", not "none exist".
 */
export const withoutUnknownCategoryIds = (
  ids: string[],
  categories: readonly { id: string }[]
): string[] => {
  const known = new Set(categories.map(({ id }) => id))
  return ids.filter((id) => known.has(id))
}

/**
 * A key that changes only when the set of category ids changes. Every fetch stores a new array,
 * so an effect that depends on the array itself would rerun (and cancel its own check) after each
 * fetch, even when nothing changed.
 */
export const categoryIdsKey = (categories: readonly { id: string }[]): string =>
  categories.map(({ id }) => id).join('\n')

/** Where a category list comes from: its cached list and a way to fetch it again. */
export interface CategorySource {
  list: () => readonly { id: string }[]
  refresh: () => Promise<unknown>
}

const assistantsSource: CategorySource = {
  list: () => assistantsStore.assistantCategories,
  refresh: () => assistantsStore.getAssistantCategories({ skipErrorHandling: true }),
}

// One request per source shared by every caller while it is in flight; cleared once it settles,
// so a later call never reuses an old answer.
const refreshes = new Map<CategorySource, Promise<void>>()

/** Fetches the category list again, sharing a request that is already in flight. */
export const refreshCategories = (source: CategorySource = assistantsSource): Promise<void> => {
  const inFlight = refreshes.get(source)
  if (inFlight) return inFlight
  const request = Promise.resolve()
    .then(() => source.refresh())
    .then(() => undefined)
    .finally(() => {
      if (refreshes.get(source) === request) refreshes.delete(source)
    })
  refreshes.set(source, request)
  return request
}

/** Test-only: forget the shared requests. */
export const resetCategoriesRefresh = () => {
  refreshes.clear()
}

/**
 * The ids that still name a category. The cached list may predate a category created elsewhere,
 * so an id it lacks is dropped only when a fresh list lacks it too. Resolves null when the fresh
 * list cannot be fetched: then nothing may be dropped.
 */
export const keepConfirmedCategoryIds = async (
  ids: string[],
  source: CategorySource = assistantsSource
): Promise<string[] | null> => {
  if (withoutUnknownCategoryIds(ids, source.list()).length === ids.length) {
    return ids
  }
  try {
    await refreshCategories(source)
  } catch {
    return null
  }
  return withoutUnknownCategoryIds(ids, source.list())
}
