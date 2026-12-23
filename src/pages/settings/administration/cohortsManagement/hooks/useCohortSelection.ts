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

import { useState } from 'react'

import { CohortCreateBody, EnrichmentUser } from '@/store/cohorts'

import { COHORT_ATTRIBUTES, CohortFilters } from '../cohortAttributes'

type SelectionRequest = Omit<CohortCreateBody, 'name'>

interface SelectAllScope {
  filters: CohortFilters
  n: number
}

interface SelectionState {
  key: string
  scope: SelectAllScope | null
  exceptions: Set<string>
  chosen: Map<string, EnrichmentUser>
}

interface UseCohortSelectionParams {
  filters: CohortFilters
  search: string
  total: number
}

export interface UseCohortSelectionResult {
  /** Users the create request will add. */
  count: number
  isSelected: (user: EnrichmentUser) => boolean
  toggle: (user: EnrichmentUser) => void
  togglePage: (users: EnrichmentUser[]) => void
  canSelectAll: (pageRows: EnrichmentUser[]) => boolean
  /** Does nothing unless canSelectAll(pageRows) holds. */
  selectAll: (pageRows: EnrichmentUser[]) => void
  isAllSelected: boolean
  buildRequest: () => SelectionRequest
}

const SELECT_ALL_ATTRIBUTES = COHORT_ATTRIBUTES.filter((attribute) => attribute.onCreatePage)

// Only the attributes the backend resolves on create.
const toScopeFilters = (filters: CohortFilters): CohortFilters => {
  const scopeFilters: CohortFilters = {}
  SELECT_ALL_ATTRIBUTES.forEach(({ key }) => {
    const values = filters[key]
    if (values?.length) scopeFilters[key] = [...values]
  })
  return scopeFilters
}

// OR within an attribute, AND across attributes: the same group the create request names.
const matches = (user: EnrichmentUser, scope: SelectAllScope) =>
  Object.entries(scope.filters).every(([key, values]) => {
    const value = user[key as keyof CohortFilters]
    return value !== null && values.includes(value)
  })

export const useCohortSelection = ({
  filters,
  search,
  total,
}: UseCohortSelectionParams): UseCohortSelectionResult => {
  const scopeFilters = toScopeFilters(filters)
  // Compared by value: a new but equal filters object, or reordered values, keeps select-all.
  // The search is part of the key, so typing one ends select-all.
  const key = JSON.stringify([
    Object.entries(scopeFilters).map(([name, values]) => [
      name,
      [...values].sort((a, b) => a.localeCompare(b)),
    ]),
    search,
  ])

  const [state, setState] = useState<SelectionState>(() => ({
    key,
    scope: null,
    exceptions: new Set(),
    chosen: new Map(),
  }))

  // A filter or search change ends select-all; hand-chosen users stay.
  let current = state
  if (state.key !== key) {
    current = { ...state, key, scope: null, exceptions: new Set() }
    setState(current)
  }
  const { scope, exceptions, chosen } = current

  const matchesScope = (user: EnrichmentUser) => scope !== null && matches(user, scope)

  const isSelected = (user: EnrichmentUser) =>
    chosen.has(user.email) || (matchesScope(user) && !exceptions.has(user.email))

  const setSelected = (users: EnrichmentUser[], selected: boolean) => {
    setState((prev) => {
      const nextExceptions = new Set(prev.exceptions)
      const nextChosen = new Map(prev.chosen)
      users.forEach((user) => {
        if (selected) {
          nextExceptions.delete(user.email)
          nextChosen.set(user.email, user)
        } else {
          nextChosen.delete(user.email)
          if (prev.scope && matches(user, prev.scope)) nextExceptions.add(user.email)
        }
      })
      return { ...prev, exceptions: nextExceptions, chosen: nextChosen }
    })
  }

  const toggle = (user: EnrichmentUser) => setSelected([user], !isSelected(user))

  const togglePage = (users: EnrichmentUser[]) => {
    const allSelected = users.length > 0 && users.every(isSelected)
    setSelected(allSelected ? users : users.filter((user) => !isSelected(user)), !allSelected)
  }

  // Offered on a fully ticked page while more users match, and only when the create request can
  // name that group: by at least one attribute filter and no search (the request has no search).
  const canSelectAll = (pageRows: EnrichmentUser[]) =>
    scope === null &&
    Object.keys(scopeFilters).length > 0 &&
    !search &&
    pageRows.length > 0 &&
    total > pageRows.length &&
    pageRows.every(isSelected)

  const selectAll = (pageRows: EnrichmentUser[]) => {
    if (!canSelectAll(pageRows)) return
    setState((prev) => ({
      ...prev,
      scope: { filters: scopeFilters, n: total },
      exceptions: new Set(),
    }))
  }

  const chosenOutsideScope = [...chosen.values()].filter((user) => !matchesScope(user)).length
  const count = scope ? scope.n - exceptions.size + chosenOutsideScope : chosen.size

  const buildRequest = (): SelectionRequest => ({
    filters: scope ? scope.filters : {},
    exceptions: [...exceptions],
    // A chosen user inside the scope is already selected by its filters; sending them again
    // would leave the created size to the backend's dedupe instead of matching the count.
    chosen_ids: [...chosen.values()].filter((user) => !matchesScope(user)).map((u) => u.email),
  })

  return {
    count,
    isSelected,
    toggle,
    togglePage,
    canSelectAll,
    selectAll,
    isAllSelected: scope !== null,
    buildRequest,
  }
}
