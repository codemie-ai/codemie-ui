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

import { subscribe } from 'valtio'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import type { ConfigItem } from '@/types/entity/configuration'

const mockGet = vi.fn()

vi.mock('@/utils/api', () => ({
  default: { get: (...args: unknown[]) => mockGet(...args) },
}))

const configItem = (id: string, enabled: boolean): ConfigItem => ({
  id,
  settings: { enabled },
})

const respond = (body: unknown) => ({ json: () => Promise.resolve(body) })

describe('appInfoStore.refreshCustomerConfig', () => {
  beforeEach(() => {
    mockGet.mockReset()
    vi.clearAllMocks()
    appInfoStore.configs = [configItem('features:codeminions', false)]
    appInfoStore.isConfigFetched = true
  })

  it('updates configs in place and returns the refreshed list', async () => {
    const next = [configItem('features:codeminions', true)]
    mockGet.mockResolvedValueOnce(respond(next))

    const result = await appInfoStore.refreshCustomerConfig()

    expect(mockGet).toHaveBeenCalledWith('v1/config')
    expect(result).toEqual(next)
    expect(appInfoStore.configs).toEqual(next)
    expect(appInfoStore.isConfigFetched).toBe(true)
  })

  it('never sets isConfigFetched to false while refreshing', async () => {
    let resolveRequest!: (value: ReturnType<typeof respond>) => void
    mockGet.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = resolve
      })
    )

    const observedFetchedValues: boolean[] = []
    const unsubscribe = subscribe(appInfoStore, () => {
      observedFetchedValues.push(appInfoStore.isConfigFetched)
    })

    try {
      const pending = appInfoStore.refreshCustomerConfig()
      expect(appInfoStore.isConfigFetched).toBe(true)

      resolveRequest(respond([configItem('features:codeminions', true)]))
      await pending

      expect(appInfoStore.isConfigFetched).toBe(true)
      expect(observedFetchedValues).not.toContain(false)
    } finally {
      unsubscribe()
    }
  })

  it('deduplicates concurrent calls and allows a fresh request after completion', async () => {
    let resolveFirst!: (value: ReturnType<typeof respond>) => void
    mockGet.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )

    const firstCall = appInfoStore.refreshCustomerConfig()
    const secondCall = appInfoStore.refreshCustomerConfig()
    expect(mockGet).toHaveBeenCalledTimes(1)

    const firstPayload = [configItem('features:codeminions', true)]
    resolveFirst(respond(firstPayload))

    const [r1, r2] = await Promise.all([firstCall, secondCall])
    expect(r1).toEqual(firstPayload)
    expect(r2).toEqual(firstPayload)

    const secondPayload = [configItem('features:codeminions', false)]
    mockGet.mockResolvedValueOnce(respond(secondPayload))
    const r3 = await appInfoStore.refreshCustomerConfig()
    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(r3).toEqual(secondPayload)
  })

  it('preserves existing configs and isConfigFetched when the request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const existing = [configItem('features:codeminions', true)]
    appInfoStore.configs = existing
    appInfoStore.isConfigFetched = true

    mockGet.mockRejectedValueOnce(new Error('network error'))

    const result = await appInfoStore.refreshCustomerConfig()

    expect(result).toEqual(existing)
    expect(appInfoStore.configs).toEqual(existing)
    expect(appInfoStore.isConfigFetched).toBe(true)
  })
})
