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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import api from '@/utils/api'

import { toolkitGovernanceStore } from '../toolkitGovernance'

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), put: vi.fn() },
}))

describe('toolkitGovernanceStore', () => {
  beforeEach(() => {
    toolkitGovernanceStore.policy = null
    toolkitGovernanceStore.loading = false
    toolkitGovernanceStore.error = null
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('fetches the policy and stores it', async () => {
    const policy = { approved_toolkits: [{ toolkit: 'Git', tools: null }] }
    vi.mocked(api.get).mockResolvedValue({ json: () => Promise.resolve(policy) } as never)

    const result = await toolkitGovernanceStore.fetchPolicy()

    expect(api.get).toHaveBeenCalledWith('v1/toolkit-management/policy')
    expect(result).toEqual(policy)
    expect(toolkitGovernanceStore.policy).toEqual(policy)
    expect(toolkitGovernanceStore.loading).toBe(false)
  })

  it('records the error and rethrows when fetch fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network down'))

    await expect(toolkitGovernanceStore.fetchPolicy()).rejects.toThrow('network down')
    expect(toolkitGovernanceStore.error).toBe('network down')
    expect(toolkitGovernanceStore.loading).toBe(false)
  })

  it('saves the policy with skipErrorHandling and stores the response', async () => {
    const policy = { approved_toolkits: [{ toolkit: 'Git', tools: null }] }
    vi.mocked(api.put).mockResolvedValue({ json: () => Promise.resolve(policy) } as never)

    const result = await toolkitGovernanceStore.savePolicy(policy)

    expect(api.put).toHaveBeenCalledWith('v1/toolkit-management/policy', policy, {
      skipErrorHandling: true,
    })
    expect(result).toEqual(policy)
    expect(toolkitGovernanceStore.policy).toEqual(policy)
  })

  it('rethrows the rejected response unchanged on a validation failure', async () => {
    const fakeResponse = {
      status: 400,
      parsedError: { message: 'Unknown toolkit', details: "'Foo' is not a known built-in toolkit" },
    }
    vi.mocked(api.put).mockRejectedValue(fakeResponse)

    await expect(toolkitGovernanceStore.savePolicy({ approved_toolkits: [] })).rejects.toBe(
      fakeResponse
    )
    expect(toolkitGovernanceStore.loading).toBe(false)
  })
})
