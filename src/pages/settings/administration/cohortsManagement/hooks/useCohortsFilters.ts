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

import { useCallback, useEffect, useRef, useState } from 'react'

import { FILTER_ENTITY, getFilters, setFilters as saveFilters } from '@/utils/filters'

import { CohortAttribute } from '../cohortAttributes'

export type CohortTypeFilter = 'custom' | 'predefined'

export type CohortListFilters = { type: CohortTypeFilter[] } & Record<CohortAttribute, string[]>

const EMPTY_FILTERS: CohortListFilters = {
  type: [],
  country: [],
  job_title: [],
  primary_skill: [],
  job_title_group: [],
}

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []

const getInitialFilters = (): CohortListFilters => {
  const saved = getFilters<Record<string, unknown>>(FILTER_ENTITY.COHORTS)
  return {
    type: asStrings(saved.type).filter(
      (v): v is CohortTypeFilter => v === 'custom' || v === 'predefined'
    ),
    country: asStrings(saved.country),
    job_title: asStrings(saved.job_title),
    primary_skill: asStrings(saved.primary_skill),
    job_title_group: asStrings(saved.job_title_group),
  }
}

/** Type and attribute filters of the cohorts list; the only cohort state that is persisted. */
export const useCohortsFilters = () => {
  const [filters, setFilters] = useState<CohortListFilters>(getInitialFilters)
  const isMounted = useRef(false)

  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true
      return
    }
    const toStore: Partial<CohortListFilters> = {}
    ;(Object.keys(filters) as (keyof CohortListFilters)[]).forEach((key) => {
      if (filters[key].length) (toStore as Record<string, string[]>)[key] = filters[key]
    })
    saveFilters(FILTER_ENTITY.COHORTS, toStore)
  }, [filters])

  const setFilter = useCallback(
    <K extends keyof CohortListFilters>(key: K, value: CohortListFilters[K]) =>
      setFilters((prev) => ({ ...prev, [key]: value })),
    []
  )

  const clearAll = useCallback(() => setFilters(EMPTY_FILTERS), [])

  const hasActiveFilters = Object.values(filters).some((v) => v.length > 0)

  return { filters, setFilter, clearAll, hasActiveFilters }
}
