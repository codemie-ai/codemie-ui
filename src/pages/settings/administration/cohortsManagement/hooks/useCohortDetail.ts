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
import { useCallback, useEffect } from 'react'
import { useSnapshot } from 'valtio'

import { useVueRouter } from '@/hooks/useVueRouter'
import { Cohort, cohortsStore } from '@/store/cohorts'

const NO_COHORT = 'No cohort is selected.'

export interface UseCohortDetailResult {
  /** Empty when the route has no cohort id. */
  cohortId: string
  cohort: Cohort | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

/** The routed cohort, loaded through the store; a route without a cohort id loads nothing. */
export const useCohortDetail = (): UseCohortDetailResult => {
  const router = useVueRouter()
  const param = router.params.cohortId
  const cohortId = typeof param === 'string' && param ? param : undefined
  const { detail } = useSnapshot(cohortsStore)

  const reload = useCallback(async () => {
    if (cohortId) await cohortsStore.loadCohortDetail(cohortId)
  }, [cohortId])

  useEffect(() => {
    reload()
  }, [reload])

  if (!cohortId) return { cohortId: '', cohort: null, loading: false, error: NO_COHORT, reload }
  // Until the store has switched to this cohort, the previous one's state is not shown.
  const current = detail.id === cohortId ? detail : null
  return {
    cohortId,
    cohort: current?.cohort ?? null,
    loading: current?.loading ?? true,
    error: current?.error ?? null,
    reload,
  }
}
