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

import { analyticsStore } from '@/store/analytics'
import api from '@/utils/api'

describe('analytics fetchWithState error handling', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    analyticsStore.error = {}
    analyticsStore.loading = {}
  })

  it('stores the response status on the error', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({
      status: 404,
      parsedError: { message: 'Not found' },
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await analyticsStore.fetchSummaries('status-key')

    expect(analyticsStore.error['status-key']?.status).toBe(404)
    expect(analyticsStore.error['status-key']?.message).toBe('Not found')
  })

  it('does not let a superseded failing request overwrite the latest request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let rejectFirst: (reason: unknown) => void = () => {}
    const first = new Promise((_, reject) => {
      rejectFirst = reject
    })
    const second = Promise.resolve({ json: async () => ({ ok: true }) } as unknown as Response)
    vi.spyOn(api, 'get')
      .mockReturnValueOnce(first as Promise<Response>)
      .mockReturnValueOnce(second)

    const firstCall = analyticsStore.fetchSummaries('race-key')
    const secondResult = await analyticsStore.fetchSummaries('race-key')
    rejectFirst({ status: 500, parsedError: { message: 'late failure' } })
    await firstCall

    expect(secondResult).toEqual({ ok: true })
    expect(analyticsStore.error['race-key']).toBeNull()
    expect(analyticsStore.loading['race-key']).toBe(false)
  })
})
