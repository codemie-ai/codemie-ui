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

import { describe, it, expect, vi, beforeEach } from 'vitest'

import { projectBudgetsStore } from '@/store/projectBudgets'
import {
  BulkMemberOverrideClearItem,
  BulkMemberOverrideItem,
  BulkMemberOverrideResponse,
} from '@/types/entity/projectBudget'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

describe('projectBudgetsStore.bulkOverrideMemberAllocations', () => {
  const items: BulkMemberOverrideItem[] = [
    { budget_id: 'b-1', user_id: 'u-1', allocated_max_budget: 10, allocated_soft_budget: 5 },
    {
      budget_id: 'b-1',
      user_id: 'u-2',
      allocated_max_budget: 20,
      allocated_soft_budget: 8,
      override_reason: 'because',
    },
  ]

  beforeEach(() => {
    vi.restoreAllMocks()
    projectBudgetsStore.loading = false
    projectBudgetsStore.error = null
  })

  it('posts the items to the bulk endpoint without the global error toast and returns the response', async () => {
    const data: BulkMemberOverrideResponse = {
      results: [
        { budget_id: 'b-1', user_id: 'u-1', status: 'ok' },
        { budget_id: 'b-1', user_id: 'u-2', status: 'failed', code: 400, message: 'nope' },
      ],
      budgets: [],
    }
    const spy = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ json: async () => data } as unknown as Response)

    const result = await projectBudgetsStore.bulkOverrideMemberAllocations(items)

    expect(spy).toHaveBeenCalledWith(
      'v1/admin/project-budgets/member-overrides/bulk',
      { items },
      { skipErrorHandling: true }
    )
    expect(result).toEqual(data)
    expect(projectBudgetsStore.loading).toBe(false)
  })

  it('rethrows a rejected request, records the error and does not toast', async () => {
    const error = { parsedError: { message: 'Forbidden' } }
    vi.spyOn(api, 'post').mockRejectedValue(error)
    const toastSpy = vi.spyOn(toaster, 'error').mockImplementation(() => undefined as never)

    await expect(projectBudgetsStore.bulkOverrideMemberAllocations(items)).rejects.toBe(error)

    expect(projectBudgetsStore.error).toBe('Forbidden')
    expect(projectBudgetsStore.loading).toBe(false)
    expect(toastSpy).not.toHaveBeenCalled()
  })
})

describe('projectBudgetsStore.bulkClearMemberOverrides', () => {
  const bulkUrl = 'v1/admin/project-budgets/member-overrides/bulk'

  const buildItems = (count: number): BulkMemberOverrideClearItem[] =>
    Array.from({ length: count }, (_, index) => ({
      budget_id: `b-${index % 3}`,
      user_id: `u-${index}`,
    }))

  const respondWith = (data: BulkMemberOverrideResponse) =>
    ({ json: async () => data } as unknown as Response)

  beforeEach(() => {
    vi.restoreAllMocks()
    projectBudgetsStore.loading = false
    projectBudgetsStore.error = null
  })

  it('deletes the items at the bulk endpoint without the global error toast and returns the response', async () => {
    const items = buildItems(2)
    const data: BulkMemberOverrideResponse = {
      results: [
        { budget_id: 'b-0', user_id: 'u-0', status: 'ok' },
        { budget_id: 'b-1', user_id: 'u-1', status: 'failed', code: 502, message: 'provider down' },
      ],
      budgets: [],
    }
    const spy = vi.spyOn(api, 'delete').mockResolvedValue(respondWith(data))

    const result = await projectBudgetsStore.bulkClearMemberOverrides(items)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(bulkUrl, { items }, { skipErrorHandling: true })
    expect(result).toEqual(data)
    expect(projectBudgetsStore.loading).toBe(false)
  })

  it('splits 2500 items into sequential requests of 1000, 1000 and 500 and merges the responses', async () => {
    const items = buildItems(2500)
    const resolvers: Array<(response: Response) => void> = []
    const spy = vi.spyOn(api, 'delete').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(resolve)
        })
    )
    const chunkResponse = (chunk: BulkMemberOverrideClearItem[], balance: number) =>
      respondWith({
        results: chunk.map((item) => ({ ...item, status: 'ok' as const })),
        budgets: [{ budget_id: 'b-0', balance } as never],
      })

    const pending = projectBudgetsStore.bulkClearMemberOverrides(items)

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    expect(spy.mock.calls[0][1]).toEqual({ items: items.slice(0, 1000) })
    resolvers[0](chunkResponse(items.slice(0, 1000), 1))

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    expect(spy.mock.calls[1][1]).toEqual({ items: items.slice(1000, 2000) })
    resolvers[1](chunkResponse(items.slice(1000, 2000), 2))

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(3))
    expect(spy.mock.calls[2][1]).toEqual({ items: items.slice(2000) })
    resolvers[2](chunkResponse(items.slice(2000), 3))

    const result = await pending

    expect(result.results.map((entry) => entry.user_id)).toEqual(items.map((item) => item.user_id))
    expect(result.budgets).toEqual([{ budget_id: 'b-0', balance: 3 }])
  })

  it('makes no request for an empty list and returns an empty response', async () => {
    const spy = vi.spyOn(api, 'delete')

    const result = await projectBudgetsStore.bulkClearMemberOverrides([])

    expect(spy).not.toHaveBeenCalled()
    expect(result).toEqual({ results: [], budgets: [] })
  })

  it('rethrows a rejected chunk, records the error, sends no later chunk and does not toast', async () => {
    const error = { parsedError: { message: 'Forbidden' } }
    const spy = vi
      .spyOn(api, 'delete')
      .mockResolvedValueOnce(respondWith({ results: [], budgets: [] }))
      .mockRejectedValueOnce(error)
    const toastSpy = vi.spyOn(toaster, 'error').mockImplementation(() => undefined as never)

    await expect(projectBudgetsStore.bulkClearMemberOverrides(buildItems(2500))).rejects.toBe(error)

    expect(spy).toHaveBeenCalledTimes(2)
    expect(projectBudgetsStore.error).toBe('Forbidden')
    expect(projectBudgetsStore.loading).toBe(false)
    expect(toastSpy).not.toHaveBeenCalled()
  })

  it('attaches the results of committed chunks to a later chunk rejection', async () => {
    const items = buildItems(2500)
    const firstChunkResults = items
      .slice(0, 1000)
      .map((item) => ({ ...item, status: 'ok' as const }))
    const error: Record<string, unknown> = { parsedError: { message: 'Bad gateway' } }
    vi.spyOn(api, 'delete')
      .mockResolvedValueOnce(respondWith({ results: firstChunkResults, budgets: [] }))
      .mockRejectedValueOnce(error)

    await expect(projectBudgetsStore.bulkClearMemberOverrides(items)).rejects.toBe(error)

    expect(error.completedResults).toEqual(firstChunkResults)
  })

  it('attaches no committed results when the first chunk rejects', async () => {
    const error: Record<string, unknown> = { parsedError: { message: 'Forbidden' } }
    vi.spyOn(api, 'delete').mockRejectedValueOnce(error)

    await expect(projectBudgetsStore.bulkClearMemberOverrides(buildItems(2))).rejects.toBe(error)

    expect(error).not.toHaveProperty('completedResults')
  })
})
