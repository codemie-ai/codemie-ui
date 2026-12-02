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

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useChatDatasourcesSelector } from '../useChatDatasourcesSelector'

const { store } = vi.hoisted(() => ({ store: { getDataSourceOptions: vi.fn() } }))

vi.mock('@/store/dataSources', () => ({ dataSourceStore: store }))
vi.mock('@/utils/indexing', () => ({ getContextTypeLabel: (t: string) => `label-${t}` }))

const row = (id: string) => ({ id, repo_name: `name-${id}`, index_type: 'code' })

beforeEach(() => {
  vi.useFakeTimers()
  store.getDataSourceOptions.mockReset()
  store.getDataSourceOptions.mockResolvedValue([row('1')])
})

afterEach(() => vi.useRealTimers())

describe('useChatDatasourcesSelector', () => {
  it('loads completed datasources without a project filter and maps them with ids', async () => {
    const { result } = renderHook(() => useChatDatasourcesSelector())
    await act(async () => {
      await result.current.initialLoad()
    })
    expect(store.getDataSourceOptions).toHaveBeenCalledWith({ status: 'completed' })
    expect(result.current.options).toEqual([
      { id: '1', name: 'name-1', context_type: 'label-code' },
    ])
    expect(result.current.loading).toBe(false)
  })

  it('debounces a search into one call that carries the query', async () => {
    const { result } = renderHook(() => useChatDatasourcesSelector())
    act(() => {
      result.current.setSearchQuery('a')
      result.current.setSearchQuery('ab')
    })
    expect(result.current.searchQuery).toBe('ab')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(store.getDataSourceOptions).toHaveBeenCalledTimes(1)
    expect(store.getDataSourceOptions).toHaveBeenCalledWith({ query: 'ab', status: 'completed' })
  })

  it('ignores a slower older response', async () => {
    let resolveFirst: (v: any) => void = () => undefined
    store.getDataSourceOptions
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockResolvedValueOnce([row('2')])
    const { result } = renderHook(() => useChatDatasourcesSelector())
    act(() => {
      result.current.initialLoad()
    })
    act(() => {
      result.current.setSearchQuery('x')
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    await act(async () => {
      resolveFirst([row('1')])
    })
    expect(result.current.options.map((o) => o.id)).toEqual(['2'])
    expect(result.current.loading).toBe(false)
  })

  it('gives an empty list when the request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    store.getDataSourceOptions.mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() => useChatDatasourcesSelector())
    await act(async () => {
      await result.current.initialLoad()
    })
    expect(result.current.options).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('reset clears the query and the options', async () => {
    const { result } = renderHook(() => useChatDatasourcesSelector())
    await act(async () => {
      await result.current.initialLoad()
    })
    act(() => result.current.reset())
    expect(result.current.options).toEqual([])
    expect(result.current.searchQuery).toBe('')
  })
})
