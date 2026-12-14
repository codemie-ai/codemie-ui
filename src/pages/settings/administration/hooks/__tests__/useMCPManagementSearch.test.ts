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

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { MCP_SEARCH_DEBOUNCE_MS } from '@/constants/mcp'

import { useMCPManagementSearch } from '../useMCPManagementSearch'

describe('useMCPManagementSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const advance = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }

  it('does not apply anything on mount', () => {
    const onApply = vi.fn()
    const { result } = renderHook(() => useMCPManagementSearch(onApply))

    advance(MCP_SEARCH_DEBOUNCE_MS * 2)

    expect(result.current.searchText).toBe('')
    expect(result.current.activeSearch).toBeUndefined()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('keeps the raw text immediately and applies the trimmed text after the debounce', () => {
    const onApply = vi.fn()
    const { result } = renderHook(() => useMCPManagementSearch(onApply))

    act(() => {
      result.current.setSearchText('  git  ')
    })
    expect(result.current.searchText).toBe('  git  ')
    expect(result.current.activeSearch).toBeUndefined()
    expect(onApply).not.toHaveBeenCalled()

    advance(MCP_SEARCH_DEBOUNCE_MS)

    expect(result.current.activeSearch).toBe('git')
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply).toHaveBeenCalledWith('git')
  })

  it('applies only the last text typed inside one debounce window', () => {
    const onApply = vi.fn()
    const { result } = renderHook(() => useMCPManagementSearch(onApply))

    act(() => {
      result.current.setSearchText('a')
    })
    advance(100)
    act(() => {
      result.current.setSearchText('ab')
    })
    advance(MCP_SEARCH_DEBOUNCE_MS)

    expect(onApply.mock.calls.map((call) => call[0])).toEqual(['ab'])
  })

  it('applies undefined for whitespace-only text', () => {
    const onApply = vi.fn()
    const { result } = renderHook(() => useMCPManagementSearch(onApply))

    act(() => {
      result.current.setSearchText('   ')
    })
    advance(MCP_SEARCH_DEBOUNCE_MS)

    expect(result.current.activeSearch).toBeUndefined()
    expect(onApply).toHaveBeenLastCalledWith(undefined)
  })

  it('clears the text and applies an empty search after the debounce', () => {
    const onApply = vi.fn()
    const { result } = renderHook(() => useMCPManagementSearch(onApply))

    act(() => {
      result.current.setSearchText('git')
    })
    advance(MCP_SEARCH_DEBOUNCE_MS)
    expect(result.current.activeSearch).toBe('git')

    act(() => {
      result.current.clearSearch()
    })
    expect(result.current.searchText).toBe('')
    expect(result.current.activeSearch).toBe('git')

    advance(MCP_SEARCH_DEBOUNCE_MS)

    expect(result.current.activeSearch).toBeUndefined()
    expect(onApply).toHaveBeenLastCalledWith(undefined)
  })

  it('does not apply again when the caller re-renders with a new callback and unchanged text', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { result, rerender } = renderHook(({ onApply }) => useMCPManagementSearch(onApply), {
      initialProps: { onApply: first },
    })

    act(() => {
      result.current.setSearchText('git')
    })
    advance(MCP_SEARCH_DEBOUNCE_MS)
    rerender({ onApply: second })
    advance(MCP_SEARCH_DEBOUNCE_MS * 2)

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).not.toHaveBeenCalled()
  })
})
