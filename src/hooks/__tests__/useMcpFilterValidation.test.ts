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

import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMcpFilterValidation } from '@/hooks/useMcpFilterValidation'
import { mcpStore } from '@/store/mcp'

const mockApiGet = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const notFound = () => new Response(JSON.stringify({ message: 'Not found' }), { status: 404 })

describe('useMcpFilterValidation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.clearCache()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('ignores an empty id entry and does not query the API for it', async () => {
    mockApiGet.mockResolvedValueOnce({ json: async () => ({ id: 'mcp-1', name: 'GitHub MCP' }) })

    const { result } = renderHook(() => useMcpFilterValidation(['', 'mcp-1']))

    await waitFor(() => {
      expect(result.current.invalidMcpFilter).toBe(false)
    })

    expect(mockApiGet).toHaveBeenCalledTimes(1)
    // Silent lookup: the list's empty state is the only message for an unknown id.
    expect(mockApiGet).toHaveBeenCalledWith('v1/mcp-configs/mcp-1', { skipErrorHandling: true })
  })

  it('marks the filter invalid when any selected id 404s', async () => {
    mockApiGet
      .mockResolvedValueOnce({ json: async () => ({ id: 'mcp-1', name: 'GitHub MCP' }) })
      .mockRejectedValueOnce(notFound())

    const { result } = renderHook(() => useMcpFilterValidation(['mcp-1', 'missing-id']))

    await waitFor(() => {
      expect(result.current.invalidMcpFilter).toBe(true)
    })
  })

  it('does not mark the filter invalid when a selected id fails transiently (non-404)', async () => {
    mockApiGet
      .mockResolvedValueOnce({ json: async () => ({ id: 'mcp-1', name: 'GitHub MCP' }) })
      .mockRejectedValueOnce(new Response(JSON.stringify({ message: 'boom' }), { status: 500 }))

    const { result } = renderHook(() => useMcpFilterValidation(['mcp-1', 'flaky-id']))

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledTimes(2)
    })

    expect(result.current.invalidMcpFilter).toBe(false)
  })
})
