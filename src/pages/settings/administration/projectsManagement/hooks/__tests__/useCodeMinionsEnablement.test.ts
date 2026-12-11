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

import { useCodeMinionsEnablement } from '../useCodeMinionsEnablement'

const store = vi.hoisted(() => ({
  rows: [] as { project: string; enabled: boolean }[],
  load: vi.fn(),
}))

vi.mock('@/store/codeminionsAdmin', () => ({ codeminionsAdminStore: store }))

const deferred = () => {
  let resolve!: (value: boolean) => void
  const promise = new Promise<boolean>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('useCodeMinionsEnablement', () => {
  beforeEach(() => {
    store.rows = []
    store.load.mockReset()
  })

  it('applies nothing when the modal closes while the load is in flight', async () => {
    const pending = deferred()
    store.load.mockReturnValue(pending.promise)
    store.rows = [{ project: 'alpha', enabled: true }]
    const { result, rerender } = renderHook(
      ({ visible }) => useCodeMinionsEnablement(visible, 'alpha', true),
      { initialProps: { visible: true } }
    )

    rerender({ visible: false })
    await act(async () => {
      pending.resolve(true)
    })

    expect(result.current.enabled).toBeUndefined()
  })

  it('never reports the previous project name result after the project changes', async () => {
    const alpha = deferred()
    store.load.mockReturnValueOnce(alpha.promise).mockResolvedValueOnce(true)
    store.rows = [
      { project: 'alpha', enabled: true },
      { project: 'beta', enabled: false },
    ]
    const { result, rerender } = renderHook(
      ({ name }) => useCodeMinionsEnablement(true, name, true),
      { initialProps: { name: 'alpha' as string | undefined } }
    )

    rerender({ name: 'beta' })
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => {
      alpha.resolve(true)
    })

    expect(result.current.enabled).toBe(false)
  })
})
