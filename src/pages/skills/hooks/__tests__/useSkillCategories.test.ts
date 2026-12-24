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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { skillsStore } from '@/store/skills'

import { useSkillCategories } from '../useSkillCategories'

const LIST = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
]

describe('useSkillCategories', () => {
  let fetchCategories: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    skillsStore.skillCategories = []
    fetchCategories = vi.spyOn(skillsStore, 'fetchSkillCategories')
  })

  afterEach(() => {
    fetchCategories.mockRestore()
    skillsStore.skillCategories = []
  })

  it('is pending, then ready with the platform categories as options', async () => {
    let resolveFetch: (value: typeof LIST) => void = () => undefined
    fetchCategories.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        })
    )

    const { result } = renderHook(() => useSkillCategories())

    expect(result.current.status).toBe('pending')
    expect(result.current.options).toEqual([])

    await act(async () => {
      skillsStore.skillCategories = LIST
      resolveFetch(LIST)
    })

    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.options).toEqual(LIST)
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })

  it('is failed when the fetch rejects', async () => {
    fetchCategories.mockRejectedValue(new Error('500'))

    const { result } = renderHook(() => useSkillCategories())

    await waitFor(() => expect(result.current.status).toBe('failed'))
  })

  it('stays pending, not ready, for a cache that loaded before the fetch settles', async () => {
    skillsStore.skillCategories = LIST
    let resolveFetch: (value: typeof LIST) => void = () => undefined
    fetchCategories.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve
      })
    )

    const { result } = renderHook(() => useSkillCategories())

    expect(result.current.status).toBe('pending')
    expect(result.current.options).toEqual(LIST)

    await act(async () => resolveFetch(LIST))
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })

  it('goes back to pending when disabled again, so a reopened modal waits for a fresh list', async () => {
    fetchCategories.mockResolvedValue(LIST)

    const { result, rerender } = renderHook(({ enabled }) => useSkillCategories({ enabled }), {
      initialProps: { enabled: true },
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    rerender({ enabled: false })

    expect(result.current.status).toBe('pending')
  })

  it('shares one request between instances mounted together', async () => {
    fetchCategories.mockResolvedValue(LIST)

    const first = renderHook(() => useSkillCategories())
    const second = renderHook(() => useSkillCategories())

    await waitFor(() => expect(first.result.current.status).toBe('ready'))
    await waitFor(() => expect(second.result.current.status).toBe('ready'))
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })

  it('fetches again on a later mount, once the shared request has settled', async () => {
    fetchCategories.mockResolvedValue(LIST)

    const first = renderHook(() => useSkillCategories())
    await waitFor(() => expect(first.result.current.status).toBe('ready'))
    first.unmount()

    const second = renderHook(() => useSkillCategories())
    await waitFor(() => expect(second.result.current.status).toBe('ready'))

    expect(fetchCategories).toHaveBeenCalledTimes(2)
  })

  it('reports a shared failed request as failed in every instance', async () => {
    fetchCategories.mockRejectedValue(new Error('500'))

    const first = renderHook(() => useSkillCategories())
    const second = renderHook(() => useSkillCategories())

    await waitFor(() => expect(first.result.current.status).toBe('failed'))
    await waitFor(() => expect(second.result.current.status).toBe('failed'))
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })

  it('does not fetch while disabled, and fetches once it is enabled', async () => {
    fetchCategories.mockResolvedValue(LIST)

    const { result, rerender } = renderHook(({ enabled }) => useSkillCategories({ enabled }), {
      initialProps: { enabled: false },
    })

    expect(fetchCategories).not.toHaveBeenCalled()
    expect(result.current.status).toBe('pending')

    rerender({ enabled: true })

    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(fetchCategories).toHaveBeenCalledTimes(1)
  })
})
