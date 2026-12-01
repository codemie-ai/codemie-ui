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

import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { useMcpServerOptions } from '../useMcpServerOptions'

const mockSearchConfigs = vi.fn()
const mockGetCachedConfig = vi.fn()
const mockGetConfig = vi.fn()

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    searchConfigs: (...args: unknown[]) => mockSearchConfigs(...args),
    getCachedConfig: (...args: unknown[]) => mockGetCachedConfig(...args),
    getConfig: (...args: unknown[]) => mockGetConfig(...args),
  },
}))

describe('useMcpServerOptions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockSearchConfigs.mockResolvedValue([])
  })

  it('starts with no options', () => {
    const { result } = renderHook(() => useMcpServerOptions())

    expect(result.current.mcpServerOptions).toEqual([])
  })

  it('maps search results to label/value options and forwards the term and page size', async () => {
    mockSearchConfigs.mockResolvedValue([
      { id: 'mcp-1', name: 'GitHub MCP' },
      { id: 'mcp-2', name: 'Jira MCP' },
    ])
    const { result } = renderHook(() => useMcpServerOptions())

    await act(async () => {
      await result.current.loadMcpServerOptions('git')
    })

    expect(mockSearchConfigs).toHaveBeenCalledWith('git', 50)
    expect(result.current.mcpServerOptions).toEqual([
      { label: 'GitHub MCP', value: 'mcp-1' },
      { label: 'Jira MCP', value: 'mcp-2' },
    ])
  })

  it('defaults the search term to empty', async () => {
    const { result } = renderHook(() => useMcpServerOptions())

    await act(async () => {
      await result.current.loadMcpServerOptions()
    })

    expect(mockSearchConfigs).toHaveBeenCalledWith('', 50)
  })

  it('keeps previous options and logs when the search fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockSearchConfigs.mockResolvedValueOnce([{ id: 'mcp-1', name: 'GitHub MCP' }])
    const { result } = renderHook(() => useMcpServerOptions())
    await act(async () => {
      await result.current.loadMcpServerOptions('a')
    })

    mockSearchConfigs.mockRejectedValueOnce(new Error('boom'))
    await act(async () => {
      await result.current.loadMcpServerOptions('b')
    })

    expect(result.current.mcpServerOptions).toEqual([{ label: 'GitHub MCP', value: 'mcp-1' }])
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('does not duplicate a selected id that is already in the results', async () => {
    mockSearchConfigs.mockResolvedValue([{ id: 'mcp-1', name: 'GitHub MCP' }])
    mockGetCachedConfig.mockReturnValue({ id: 'mcp-1', name: 'GitHub MCP' })
    const { result } = renderHook(() => useMcpServerOptions(['mcp-1']))

    await act(async () => {
      await result.current.loadMcpServerOptions('')
    })

    expect(result.current.mcpServerOptions).toEqual([{ label: 'GitHub MCP', value: 'mcp-1' }])
    expect(mockGetConfig).not.toHaveBeenCalled()
  })

  it('labels a selected id missing from the results with its cached server name', async () => {
    mockGetCachedConfig.mockReturnValue({ id: 'mcp-9', name: 'Cached MCP' })

    const { result } = renderHook(() => useMcpServerOptions(['mcp-9']))

    await waitFor(() =>
      expect(result.current.mcpServerOptions).toEqual([{ label: 'Cached MCP', value: 'mcp-9' }])
    )
    expect(mockGetConfig).not.toHaveBeenCalled()
  })

  it('fetches the server by id when it is not cached', async () => {
    mockGetCachedConfig.mockReturnValue(undefined)
    mockGetConfig.mockResolvedValue({ id: 'mcp-9', name: 'Fetched MCP' })

    const { result } = renderHook(() => useMcpServerOptions(['mcp-9']))

    await waitFor(() =>
      expect(result.current.mcpServerOptions).toEqual([{ label: 'Fetched MCP', value: 'mcp-9' }])
    )
    expect(mockGetConfig).toHaveBeenCalledWith('mcp-9')
  })

  it('falls back to the raw id when the server cannot be resolved', async () => {
    mockGetCachedConfig.mockReturnValue(undefined)
    mockGetConfig.mockRejectedValue(new Response(null, { status: 404 }))

    const { result } = renderHook(() => useMcpServerOptions(['gone']))

    await waitFor(() => expect(mockGetConfig).toHaveBeenCalledWith('gone'))
    expect(result.current.mcpServerOptions).toEqual([{ label: 'gone', value: 'gone' }])
  })

  it('appends unresolved selections after the search results', async () => {
    mockSearchConfigs.mockResolvedValue([{ id: 'mcp-1', name: 'GitHub MCP' }])
    mockGetCachedConfig.mockReturnValue({ id: 'mcp-9', name: 'Cached MCP' })
    const { result } = renderHook(() => useMcpServerOptions(['mcp-9']))

    await act(async () => {
      await result.current.loadMcpServerOptions('')
    })

    await waitFor(() =>
      expect(result.current.mcpServerOptions).toEqual([
        { label: 'GitHub MCP', value: 'mcp-1' },
        { label: 'Cached MCP', value: 'mcp-9' },
      ])
    )
  })

  it('ignores empty selected ids', () => {
    renderHook(() => useMcpServerOptions(['']))

    expect(mockGetCachedConfig).not.toHaveBeenCalled()
    expect(mockGetConfig).not.toHaveBeenCalled()
  })

  it('does not refetch a resolved name when re-rendered with an equal selection', async () => {
    mockGetCachedConfig.mockReturnValue(undefined)
    mockGetConfig.mockResolvedValue({ id: 'mcp-9', name: 'Fetched MCP' })

    const { result, rerender } = renderHook(({ ids }) => useMcpServerOptions(ids), {
      initialProps: { ids: ['mcp-9'] },
    })
    await waitFor(() => expect(result.current.mcpServerOptions[0].label).toBe('Fetched MCP'))

    rerender({ ids: ['mcp-9'] })

    expect(mockGetConfig).toHaveBeenCalledTimes(1)
  })
})
