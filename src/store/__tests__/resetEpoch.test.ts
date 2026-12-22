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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resetEpoch } from '../resetEpoch'

const flush = async () => {
  await Promise.resolve()
}

describe('resetEpoch', () => {
  const run = vi.fn()

  beforeEach(() => {
    resetEpoch.reset()
    run.mockReset()
    resetEpoch.onChange(run)
  })

  it('reloads once on a higher epoch after the baseline', async () => {
    resetEpoch.observeState('c', 1)
    resetEpoch.observeState('c', 2)
    await flush()
    await flush()

    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith('c')
  })

  it.each([
    ['first', [3]],
    ['equal', [3, 3]],
    ['lower', [3, 1]],
    ['zero', [0, 0]],
    ['absent', [undefined, undefined]],
  ])('reloads nothing on a %s value', async (_, epochs) => {
    epochs.forEach((epoch) => resetEpoch.observeState('c', epoch))
    await flush()

    expect(run).not.toHaveBeenCalled()
  })

  it('keeps chats apart', async () => {
    resetEpoch.observeState('a', 1)
    resetEpoch.observeState('b', 5)
    resetEpoch.observeState('a', 2)
    await flush()

    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith('a')
  })

  it.each([
    ['a stream feeds the chat', 1],
    ['the last of two streams', 2],
  ])('defers while %s and runs when it ends', async (_, streams) => {
    resetEpoch.observeState('c', 1)
    Array.from({ length: streams }).forEach(() => resetEpoch.streamStarted('c'))
    resetEpoch.observeState('c', 2)
    await flush()
    Array.from({ length: streams - 1 }).forEach(() => resetEpoch.streamEnded('c'))
    expect(run).not.toHaveBeenCalled()

    resetEpoch.streamEnded('c')

    expect(run).toHaveBeenCalledTimes(1)
  })

  it('runs nothing at stream end when nothing is pending', () => {
    resetEpoch.streamStarted('c')
    resetEpoch.streamEnded('c')

    expect(run).not.toHaveBeenCalled()
  })

  describe('hold', () => {
    it.each([
      ['discards the change when the held Clear succeeds', false, 0],
      ['runs the change when the held Clear fails', true, 1],
    ])('%s', async (_, failed, runs) => {
      resetEpoch.observeState('c', 1)
      const release = resetEpoch.hold('c')
      resetEpoch.observeState('c', 2)
      await flush()
      release(failed)
      await flush()

      expect(run).toHaveBeenCalledTimes(runs)
    })

    it('runs nothing on a failed Clear when no higher epoch came', () => {
      resetEpoch.observeState('c', 1)
      resetEpoch.hold('c')(true)

      expect(run).not.toHaveBeenCalled()
    })

    it('keeps waiters and the pending action until the last of two holds is released', async () => {
      const done = vi.fn()
      resetEpoch.observeState('c', 1)
      const first = resetEpoch.hold('c')
      const second = resetEpoch.hold('c')
      resetEpoch.observeState('c', 2)
      await flush()
      const waiting = resetEpoch.whenReleased('c').then(done)

      first(true)
      await flush()
      expect(done).not.toHaveBeenCalled()
      expect(run).not.toHaveBeenCalled()

      second(false)
      await waiting

      expect(done).toHaveBeenCalledTimes(1)
      expect(run).toHaveBeenCalledTimes(1)
    })

    it('ignores a second call of the same release', async () => {
      const done = vi.fn()
      const first = resetEpoch.hold('c')
      resetEpoch.hold('c')
      first(false)
      first(false)
      resetEpoch.whenReleased('c').then(done)
      await flush()

      expect(done).not.toHaveBeenCalled()
    })
  })

  describe('observeHistory', () => {
    it('says to replace the cached history on a higher epoch, without another read', async () => {
      resetEpoch.observeHistory('c', 1)

      expect(resetEpoch.observeHistory('c', 2)).toBe(true)
      await flush()
      expect(run).not.toHaveBeenCalled()
    })

    it('does not count the first, an equal or an absent epoch', () => {
      expect(resetEpoch.observeHistory('c', 4)).toBe(false)
      expect(resetEpoch.observeHistory('c', 4)).toBe(false)
      expect(resetEpoch.observeHistory('c', undefined)).toBe(false)
    })

    it('clears a pending change it already answers', async () => {
      resetEpoch.observeState('c', 1)
      resetEpoch.streamStarted('c')
      resetEpoch.observeState('c', 2)
      resetEpoch.streamEnded('c')
      resetEpoch.streamStarted('c')
      resetEpoch.observeState('c', 3)
      resetEpoch.streamEnded('c')
      run.mockClear()
      resetEpoch.observeHistory('c', 4)
      resetEpoch.streamStarted('c')
      resetEpoch.streamEnded('c')

      expect(run).not.toHaveBeenCalled()
    })

    it('defers while streaming: the cache stays and the change waits', () => {
      resetEpoch.observeHistory('c', 1)
      resetEpoch.streamStarted('c')

      expect(resetEpoch.observeHistory('c', 2)).toBe(false)
      resetEpoch.streamEnded('c')

      expect(run).toHaveBeenCalledTimes(1)
    })
  })

  describe('whenReleased', () => {
    it.each([
      ['no Clear holds the chat', () => {}],
      ['a Clear holds another chat', () => resetEpoch.hold('a')],
    ])('resolves at once when %s', async (_, prelude) => {
      prelude()

      await expect(resetEpoch.whenReleased('c')).resolves.toBeUndefined()
    })

    it('waits for the held Clear to end, whether it succeeds or fails', async () => {
      const done = vi.fn()
      const release = resetEpoch.hold('c')
      const waiting = resetEpoch.whenReleased('c').then(done)
      await flush()
      expect(done).not.toHaveBeenCalled()

      release(true)
      await waiting

      expect(done).toHaveBeenCalledTimes(1)
    })
  })
})
