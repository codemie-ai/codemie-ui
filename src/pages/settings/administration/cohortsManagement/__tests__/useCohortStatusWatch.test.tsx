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

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Cohort, cohortsStore } from '@/store/cohorts'
import toaster from '@/utils/toaster'

import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

const cohort = (over: Partial<Cohort> = {}): Cohort => ({
  id: 'c1',
  name: 'Java UA',
  type: 'custom',
  attributes: {},
  member_count: null,
  models: null,
  status: 'Creating',
  failure_reason: null,
  ...over,
})

const tick = () => act(async () => vi.advanceTimersByTimeAsync(5000))

describe('useCohortStatusWatch', () => {
  let getCohort: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    cohortsStore.creatingIds.clear()
    getCohort = vi.spyOn(cohortsStore, 'getCohort')
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    getCohort.mockRestore()
  })

  it('makes no request when nothing is Creating', async () => {
    renderHook(() => useCohortStatusWatch())
    await tick()
    expect(getCohort).not.toHaveBeenCalled()
  })

  it('toasts success once and calls onSettled when Creating becomes Ready', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockResolvedValue(cohort({ status: 'Ready', member_count: 3 }))
    const onSettled = vi.fn()
    renderHook(() => useCohortStatusWatch(onSettled))

    await tick()
    await tick()

    expect(toaster.success).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(cohortsStore.creatingIds.has('c1')).toBe(false)
    expect(getCohort).toHaveBeenCalledTimes(1)
  })

  it('stays silent while the cohort is still Creating', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockResolvedValue(cohort())
    const onSettled = vi.fn()
    renderHook(() => useCohortStatusWatch(onSettled))

    await tick()

    expect(toaster.success).not.toHaveBeenCalled()
    expect(toaster.error).not.toHaveBeenCalled()
    expect(onSettled).not.toHaveBeenCalled()
    expect(cohortsStore.creatingIds.has('c1')).toBe(true)
  })

  it('toasts the failure reason when Creating becomes Failed', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockResolvedValue(cohort({ status: 'Failed', failure_reason: 'Timed out' }))
    const onSettled = vi.fn()
    renderHook(() => useCohortStatusWatch(onSettled))

    await tick()

    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(toaster.error).mock.calls[0][0]).toContain('Timed out')
    expect(toaster.success).not.toHaveBeenCalled()
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(cohortsStore.creatingIds.has('c1')).toBe(false)
  })

  it('drops a cohort deleted elsewhere on 404 without a toast', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }))
    renderHook(() => useCohortStatusWatch())

    await tick()
    await tick()

    expect(cohortsStore.creatingIds.has('c1')).toBe(false)
    expect(toaster.success).not.toHaveBeenCalled()
    expect(toaster.error).not.toHaveBeenCalled()
    expect(getCohort).toHaveBeenCalledTimes(1)
  })

  it('keeps watching after a transient error', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockRejectedValue(Object.assign(new Error('Boom'), { status: 500 }))
    renderHook(() => useCohortStatusWatch())

    await tick()

    expect(cohortsStore.creatingIds.has('c1')).toBe(true)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('stops watching after five consecutive errors', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockRejectedValue(Object.assign(new Error('Boom'), { status: 500 }))
    renderHook(() => useCohortStatusWatch())

    await act(async () => vi.advanceTimersByTimeAsync(8 * 5000))

    expect(cohortsStore.creatingIds.has('c1')).toBe(false)
    expect(getCohort).toHaveBeenCalledTimes(5)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('does not toast the same transition twice with two watchers mounted', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockResolvedValue(cohort({ status: 'Ready' }))
    renderHook(() => useCohortStatusWatch())
    renderHook(() => useCohortStatusWatch())

    await tick()
    await tick()

    expect(toaster.success).toHaveBeenCalledTimes(1)
  })

  it('does not toast again after a remount once the id is settled', async () => {
    cohortsStore.creatingIds.add('c1')
    getCohort.mockResolvedValue(cohort({ status: 'Ready' }))
    const first = renderHook(() => useCohortStatusWatch())
    await tick()
    first.unmount()

    renderHook(() => useCohortStatusWatch())
    await tick()

    expect(toaster.success).toHaveBeenCalledTimes(1)
  })
})
