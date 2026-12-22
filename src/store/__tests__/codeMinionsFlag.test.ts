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

import { FEATURE_FLAGS } from '@/constants/featureFlags'

import { appInfoStore } from '../appInfo'
import { codeMinionsEnabledNow, codeMinionsEnabledWhenReady } from '../codeMinionsFlag'
import { HISTORY_READ_TIMEOUT_MS } from '../utils/deadline'

const setFlag = (enabled: boolean, fetched = true) => {
  appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled } }] as never
  appInfoStore.isConfigFetched = fetched
}

describe('codeMinionsEnabledNow', () => {
  beforeEach(() => {
    setFlag(false)
    codeMinionsEnabledNow()
  })

  it('reads the flag while the config is loaded', () => {
    setFlag(true)
    expect(codeMinionsEnabledNow()).toBe(true)
    setFlag(false)
    expect(codeMinionsEnabledNow()).toBe(false)
  })

  it('keeps the last good value while the config refetches', () => {
    setFlag(true)
    codeMinionsEnabledNow()

    appInfoStore.configs = [] as never
    appInfoStore.isConfigFetched = false

    expect(codeMinionsEnabledNow()).toBe(true)
  })

  describe('codeMinionsEnabledWhenReady', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('reads the flag at once when the config is fetched', async () => {
      setFlag(true)
      await expect(codeMinionsEnabledWhenReady()).resolves.toBe(true)
    })

    it('waits for the config and then sees the flag on', async () => {
      vi.useFakeTimers()
      setFlag(false, false)
      let settled: boolean | undefined
      codeMinionsEnabledWhenReady().then((v) => {
        settled = v
      })
      await vi.advanceTimersByTimeAsync(100)
      expect(settled).toBeUndefined()

      setFlag(true)
      await vi.advanceTimersByTimeAsync(100)
      expect(settled).toBe(true)
    })

    it('reads as off on timeout, and later reads do not wait until the config is fetched', async () => {
      vi.useFakeTimers()
      setFlag(true)
      codeMinionsEnabledNow()
      setFlag(false, false)

      const first = codeMinionsEnabledWhenReady()
      await vi.advanceTimersByTimeAsync(HISTORY_READ_TIMEOUT_MS + 1)
      await expect(first).resolves.toBe(false)

      await expect(codeMinionsEnabledWhenReady()).resolves.toBe(false)

      setFlag(true)
      codeMinionsEnabledNow()
      await expect(codeMinionsEnabledWhenReady()).resolves.toBe(true)

      // A later refetch is waited for again
      setFlag(false, false)
      let settled: boolean | undefined
      codeMinionsEnabledWhenReady().then((v) => {
        settled = v
      })
      await vi.advanceTimersByTimeAsync(100)
      expect(settled).toBeUndefined()
      setFlag(true)
      await vi.advanceTimersByTimeAsync(100)
      expect(settled).toBe(true)
    })
  })
})
