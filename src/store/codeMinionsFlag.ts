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

import { subscribeKey } from 'valtio/utils'

import { isCodeMinionsEnabled } from '@/utils/featureFlags'

import { appInfoStore } from './appInfo'
import { HISTORY_READ_TIMEOUT_MS, withDeadline } from './utils/deadline'

let lastKnownCodeMinionsEnabled = false
/** A wait for the config ran out and the config is still not fetched: later reads do not wait again */
let configWaitTimedOut = false

/** The flag as last read while the config was loaded: a config refetch reads it as off for a moment */
export const codeMinionsEnabledNow = (): boolean => {
  if (appInfoStore.isConfigFetched) {
    lastKnownCodeMinionsEnabled = isCodeMinionsEnabled()
    configWaitTimedOut = false
  }
  return lastKnownCodeMinionsEnabled
}

/**
 * The flag once the config is fetched: an unfetched config is unknown, not off, so a read waits
 * for it. On timeout the flag reads as off, and later reads read it as off at once until the config
 * is fetched, so a config that never loads delays one read, not each.
 */
export const codeMinionsEnabledWhenReady = async (): Promise<boolean> => {
  if (!appInfoStore.isConfigFetched) {
    if (configWaitTimedOut) return false
    try {
      await withDeadline(
        (signal) =>
          new Promise<void>((resolve) => {
            const unsubscribe = subscribeKey(appInfoStore, 'isConfigFetched', (fetched) => {
              if (!fetched) return
              unsubscribe()
              resolve()
            })
            signal.addEventListener('abort', unsubscribe)
          }),
        HISTORY_READ_TIMEOUT_MS,
        `Config not fetched after ${HISTORY_READ_TIMEOUT_MS} ms`
      )
    } catch {
      configWaitTimedOut = true
      return false
    }
  }
  return codeMinionsEnabledNow()
}
