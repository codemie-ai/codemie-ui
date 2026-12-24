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

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'

import {
  CategorySource,
  keepConfirmedCategoryIds,
  resetCategoriesRefresh,
  withoutUnknownCategoryIds,
} from '../categoryFilters'

describe('withoutUnknownCategoryIds', () => {
  const categories = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('keeps the known ids in their order', () => {
    expect(withoutUnknownCategoryIds(['c', 'a'], categories)).toEqual(['c', 'a'])
  })

  it('drops the ids no category has', () => {
    expect(withoutUnknownCategoryIds(['gone', 'b', 'also-gone'], categories)).toEqual(['b'])
  })

  it('drops everything when the list is empty', () => {
    expect(withoutUnknownCategoryIds(['a'], [])).toEqual([])
  })
})

describe('keepConfirmedCategoryIds', () => {
  let fetchCategories: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetCategoriesRefresh()
    assistantsStore.assistantCategories = [{ id: 'a', name: 'A' }] as never
    fetchCategories = vi.spyOn(assistantsStore, 'getAssistantCategories')
  })

  afterEach(() => {
    fetchCategories.mockRestore()
    assistantsStore.assistantCategories = []
  })

  it('returns the ids without a request when the cached list knows them all', async () => {
    await expect(keepConfirmedCategoryIds(['a'])).resolves.toEqual(['a'])
    expect(fetchCategories).not.toHaveBeenCalled()
  })

  it('keeps an id the cached list lacks when a fresh list has it (created elsewhere)', async () => {
    fetchCategories.mockImplementation(async () => {
      assistantsStore.assistantCategories = [
        { id: 'a', name: 'A' },
        { id: 'new', name: 'New' },
      ] as never
    })

    await expect(keepConfirmedCategoryIds(['new', 'a'])).resolves.toEqual(['new', 'a'])
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })

  it('drops an id only when the fresh list lacks it too', async () => {
    fetchCategories.mockResolvedValue(undefined)

    await expect(keepConfirmedCategoryIds(['gone', 'a'])).resolves.toEqual(['a'])
  })

  it('resolves null when the fresh list cannot be fetched, so nothing is dropped', async () => {
    fetchCategories.mockRejectedValue(new Error('502'))

    await expect(keepConfirmedCategoryIds(['gone', 'a'])).resolves.toBeNull()
  })

  it('shares one request between callers checking at the same time', async () => {
    fetchCategories.mockResolvedValue(undefined)

    await Promise.all([keepConfirmedCategoryIds(['x']), keepConfirmedCategoryIds(['y'])])
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })
})

describe('keepConfirmedCategoryIds with a custom source', () => {
  let cached: { id: string }[]
  let refresh: Mock<() => Promise<unknown>>
  let source: CategorySource
  let assistantsFetch: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetCategoriesRefresh()
    cached = [{ id: 'a' }]
    refresh = vi.fn<() => Promise<unknown>>()
    source = { list: () => cached, refresh }
    assistantsStore.assistantCategories = [{ id: 'z', name: 'Z' }] as never
    assistantsFetch = vi.spyOn(assistantsStore, 'getAssistantCategories')
  })

  afterEach(() => {
    assistantsFetch.mockRestore()
    assistantsStore.assistantCategories = []
  })

  it('reads its own list and never touches the assistants store', async () => {
    await expect(keepConfirmedCategoryIds(['a'], source)).resolves.toEqual(['a'])
    expect(refresh).not.toHaveBeenCalled()
    expect(assistantsFetch).not.toHaveBeenCalled()
  })

  it('refreshes its own source once for two concurrent calls', async () => {
    refresh.mockImplementation(async () => {
      cached = [{ id: 'a' }, { id: 'new' }]
    })

    const results = await Promise.all([
      keepConfirmedCategoryIds(['new'], source),
      keepConfirmedCategoryIds(['new', 'gone'], source),
    ])

    expect(results).toEqual([['new'], ['new']])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(assistantsFetch).not.toHaveBeenCalled()
  })

  it('resolves null when its refresh throws', async () => {
    refresh.mockRejectedValue(new Error('500'))

    await expect(keepConfirmedCategoryIds(['gone'], source)).resolves.toBeNull()
  })

  it('shares in-flight requests per source, not across sources', async () => {
    const otherRefresh = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined)
    const other: CategorySource = { list: () => [], refresh: otherRefresh }
    refresh.mockResolvedValue(undefined)

    await Promise.all([
      keepConfirmedCategoryIds(['x'], source),
      keepConfirmedCategoryIds(['x'], other),
    ])

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(otherRefresh).toHaveBeenCalledTimes(1)
  })
})
