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
import { describe, it, expect, vi } from 'vitest'

import { useEnforcementConfirmation } from '../useEnforcementConfirmation'

interface Payload {
  value: string
}

const setup = (
  overrides: Partial<Parameters<typeof useEnforcementConfirmation<Payload>>[0]> = {}
) => {
  const submit = vi.fn().mockResolvedValue(undefined)
  const onSubmitted = vi.fn()
  const onCancelled = vi.fn()
  const project = { id: 'p1' }
  const options = { visible: true, project, submit, onSubmitted, onCancelled, ...overrides }
  const hook = renderHook((props) => useEnforcementConfirmation<Payload>(props), {
    initialProps: options,
  })
  return { ...hook, submit, onSubmitted, onCancelled, options }
}

describe('useEnforcementConfirmation', () => {
  it('request stores the pending payload and next value', () => {
    const { result } = setup()

    act(() => result.current.request({ value: 'a' }, true))

    expect(result.current.pending).toEqual({ payload: { value: 'a' }, nextValue: true })
  })

  it('confirm submits once, then notifies, then clears pending', async () => {
    const order: string[] = []
    const submit = vi.fn().mockImplementation(async () => {
      order.push('submit')
    })
    const onSubmitted = vi.fn(() => order.push('submitted'))
    const { result } = setup({ submit, onSubmitted })

    act(() => result.current.request({ value: 'a' }, false))
    await act(async () => {
      await result.current.confirm()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith({ value: 'a' })
    expect(order).toEqual(['submit', 'submitted'])
    expect(result.current.pending).toBeNull()
    expect(result.current.isConfirming).toBe(false)
  })

  it('two synchronous confirm calls submit only once', async () => {
    let resolve: () => void = () => {}
    const submit = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolve = r
        })
    )
    const { result } = setup({ submit })

    act(() => result.current.request({ value: 'a' }, true))
    let first: Promise<void> = Promise.resolve()
    let second: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.confirm()
      second = result.current.confirm()
    })
    expect(result.current.isConfirming).toBe(true)
    await act(async () => {
      resolve()
      await Promise.all([first, second])
    })

    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('a rejected submit clears pending, resets isConfirming, skips onSubmitted and rethrows', async () => {
    const submit = vi.fn().mockRejectedValue(new Error('boom'))
    const { result, onSubmitted } = setup({ submit })

    act(() => result.current.request({ value: 'a' }, true))
    await act(async () => {
      await expect(result.current.confirm()).rejects.toThrow('boom')
    })

    expect(result.current.pending).toBeNull()
    expect(result.current.isConfirming).toBe(false)
    expect(onSubmitted).not.toHaveBeenCalled()
  })

  it('can request and confirm again after a rejected submit', async () => {
    const submit = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined)
    const { result } = setup({ submit })

    act(() => result.current.request({ value: 'a' }, true))
    await act(async () => {
      await result.current.confirm().catch(() => {})
    })
    act(() => result.current.request({ value: 'b' }, true))
    await act(async () => {
      await result.current.confirm()
    })

    expect(submit).toHaveBeenCalledTimes(2)
    expect(submit).toHaveBeenLastCalledWith({ value: 'b' })
  })

  it('cancel drops pending and calls onCancelled without submitting', () => {
    const { result, submit, onCancelled } = setup()

    act(() => result.current.request({ value: 'a' }, true))
    act(() => result.current.cancel())

    expect(result.current.pending).toBeNull()
    expect(onCancelled).toHaveBeenCalledTimes(1)
    expect(submit).not.toHaveBeenCalled()
  })

  it('ignores cancel while a confirmed save is in flight', async () => {
    let resolve: () => void = () => {}
    const submit = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolve = r
        })
    )
    const { result, onCancelled, onSubmitted } = setup({ submit })

    act(() => result.current.request({ value: 'a' }, true))
    let confirming: Promise<void> = Promise.resolve()
    act(() => {
      confirming = result.current.confirm()
    })
    act(() => result.current.cancel())

    expect(onCancelled).not.toHaveBeenCalled()
    expect(result.current.pending).not.toBeNull()

    await act(async () => {
      resolve()
      await confirming
    })

    expect(onSubmitted).toHaveBeenCalledTimes(1)
    expect(onCancelled).not.toHaveBeenCalled()
  })

  it('drops pending when the project changes', () => {
    const { result, rerender, options } = setup()

    act(() => result.current.request({ value: 'a' }, true))
    rerender({ ...options, project: { id: 'p2' } })

    expect(result.current.pending).toBeNull()
  })

  it('drops pending when the modal is hidden', () => {
    const { result, rerender, options } = setup()

    act(() => result.current.request({ value: 'a' }, true))
    rerender({ ...options, visible: false })

    expect(result.current.pending).toBeNull()
  })
  it('does not call onSubmitted when the submit resolves false', async () => {
    const submit = vi.fn().mockResolvedValue(false)
    const { result, onSubmitted } = setup({ submit })

    act(() => result.current.request({ value: 'a' }, true))
    await act(async () => {
      await result.current.confirm()
    })

    expect(submit).toHaveBeenCalledWith({ value: 'a' })
    expect(onSubmitted).not.toHaveBeenCalled()
    expect(result.current.pending).toBeNull()
  })
})
