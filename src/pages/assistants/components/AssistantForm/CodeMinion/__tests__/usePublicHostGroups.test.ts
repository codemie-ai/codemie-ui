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

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PublicHostGroup } from '@/types/entity/codeminion'

import { usePublicHostGroups } from '../usePublicHostGroups'

const mockList = vi.fn()

vi.mock('@/store/codeminions', () => ({
  codeminionsClient: { listPublicHostGroups: (...args: unknown[]) => mockList(...args) },
}))

const group: PublicHostGroup = {
  id: 'npm',
  label: 'npm',
  hosts: ['registry.npmjs.org'],
  available: true,
}

describe('usePublicHostGroups', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns groups after the fetch resolves', async () => {
    mockList.mockResolvedValue([group])

    const { result } = renderHook(() => usePublicHostGroups())

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.groups).toEqual([group])
    expect(result.current.error).toBe(false)
  })

  it('reports error and empty groups when the fetch fails', async () => {
    mockList.mockRejectedValue(new Error('boom'))

    const { result } = renderHook(() => usePublicHostGroups())

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.groups).toEqual([])
    expect(result.current.error).toBe(true)
  })

  it('does not set state after unmount', async () => {
    let resolve: (value: PublicHostGroup[]) => void = () => {}
    mockList.mockReturnValue(
      new Promise<PublicHostGroup[]>((r) => {
        resolve = r
      })
    )

    const { result, unmount } = renderHook(() => usePublicHostGroups())
    unmount()
    await act(async () => resolve([group]))

    expect(result.current.groups).toEqual([])
    expect(result.current.loading).toBe(true)
  })

  it('calls the client once without assistant_id', async () => {
    mockList.mockResolvedValue([])

    const { result, rerender } = renderHook(() => usePublicHostGroups())
    await waitFor(() => expect(result.current.loading).toBe(false))
    rerender()

    expect(mockList).toHaveBeenCalledTimes(1)
    expect(mockList).toHaveBeenCalledWith(undefined)
  })

  it('passes the assistant id to the client and refetches when it changes', async () => {
    mockList.mockResolvedValue([])

    const { result, rerender } = renderHook(({ id }) => usePublicHostGroups(id), {
      initialProps: { id: 'a-1' },
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockList).toHaveBeenCalledWith('a-1')

    rerender({ id: 'a-2' })
    await waitFor(() => expect(mockList).toHaveBeenCalledWith('a-2'))
    expect(mockList).toHaveBeenCalledTimes(2)
  })
})
