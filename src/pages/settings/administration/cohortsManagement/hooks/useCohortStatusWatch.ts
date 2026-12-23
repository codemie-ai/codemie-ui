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

import { useCallback, useRef } from 'react'
import { useSnapshot } from 'valtio'

import { HTTP_STATUS } from '@/constants'
import { usePolling } from '@/hooks/usePolling'
import { cohortsStore } from '@/store/cohorts'

// A persistent non-404 error (e.g. 403/500) stops being polled after this many failures in a row.
const MAX_CONSECUTIVE_FAILURES = 5

/**
 * Polls cohorts that are still Creating; the store's settleCohort announces when they become Ready
 * or Failed, once per transition. Nothing is persisted.
 */
export const useCohortStatusWatch = (onSettled?: () => void): void => {
  const { creatingIds } = useSnapshot(cohortsStore)
  const onSettledRef = useRef(onSettled)
  onSettledRef.current = onSettled
  const failuresRef = useRef(new Map<string, number>())

  const checkOne = useCallback(async (id: string): Promise<void> => {
    try {
      const cohort = await cohortsStore.getCohort(id)
      failuresRef.current.delete(id)
      if (cohort.status === 'Creating') return
      // Another watcher may have settled this id while the request was in flight.
      if (!cohortsStore.settleCohort(cohort)) return
      onSettledRef.current?.()
    } catch (error) {
      // Deleted elsewhere: stop watching, say nothing. Other errors retry on the next tick, up to
      // a cap. Logout is a full document navigation, which wipes creatingIds with the module.
      const failures = (failuresRef.current.get(id) ?? 0) + 1
      failuresRef.current.set(id, failures)
      const notFound = (error as { status?: number })?.status === HTTP_STATUS.NOT_FOUND
      if (notFound || failures >= MAX_CONSECUTIVE_FAILURES) {
        failuresRef.current.delete(id)
        cohortsStore.creatingIds.delete(id)
      }
    }
  }, [])

  const fetchFn = useCallback(
    () => Promise.all([...cohortsStore.creatingIds].map(checkOne)),
    [checkOne]
  )

  usePolling({ fetchFn, enabled: creatingIds.size > 0, pauseWhenHidden: true })
}
