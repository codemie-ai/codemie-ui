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

export type SelectionRequest = Omit<CohortCreateBody, 'name'>

interface SelectAllScope {
  filters: CohortFilters
  n: number
  members: number
  /** Unticked members that select-all ticked again; unticked once more when it ends. */
  cleared: Map<string, EnrichmentUser>
}

interface SelectionState {
  key: string
  scope: SelectAllScope | null
  /** Unticked members and, while select-all is on, unticked users of its group. */
  exceptions: Map<string, EnrichmentUser>
  chosen: Map<string, EnrichmentUser>
}

interface UseCohortSelectionParams {
  filters: CohortFilters
  search: string
  total: number
  /** Members of the edited cohort; 0 for a new one. */
  memberCount?: number
  /** Members among the `total` matching users. */
  memberTotal?: number
}

export interface UseCohortSelectionResult {
  /** Users the cohort will have. */
  count: number
  added: number
  removed: number
  hasChanges: boolean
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

const isMember = (user: EnrichmentUser) => user.in_cohort === true

// Only the attributes the backend resolves on create.
const toScopeFilters = (filters: CohortFilters): CohortFilters => {
  const scopeFilters: CohortFilters = {}
  SELECT_ALL_ATTRIBUTES.forEach(({ key }) => {
    const values = filters[key]
    if (values?.length) scopeFilters[key] = [...values]
  })
  return scopeFilters
}

// OR within an attribute, AND across attributes: the same group the request names.
const matches = (user: EnrichmentUser, filters: CohortFilters) =>
  Object.entries(filters).every(([key, values]) => {
    const value = user[key as keyof CohortFilters]
    return value !== null && values.includes(value)
  })

const keepExceptions = (
  exceptions: Map<string, EnrichmentUser>,
  keep: (user: EnrichmentUser) => boolean
) => new Map([...exceptions].filter(([, user]) => keep(user)))

export const useCohortSelection = ({
  filters,
  search,
  total,
  memberCount = 0,
  memberTotal = 0,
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
    exceptions: new Map(),
    chosen: new Map(),
  }))

  // A filter or search change ends select-all; hand-chosen users and unticked members stay.
  let current = state
  if (state.key !== key) {
    const unticked = keepExceptions(state.exceptions, isMember)
    current = {
      ...state,
      key,
      scope: null,
      exceptions: new Map([...unticked, ...(state.scope?.cleared ?? [])]),
    }
    setState(current)
  }
  const { scope, exceptions, chosen } = current

  const matchesScope = (user: EnrichmentUser) => scope !== null && matches(user, scope.filters)

  const isSelected = (user: EnrichmentUser) =>
    chosen.has(user.email) ||
    ((isMember(user) || matchesScope(user)) && !exceptions.has(user.email))

  const setSelected = (users: EnrichmentUser[], selected: boolean) => {
    setState((prev) => {
      const nextExceptions = new Map(prev.exceptions)
      const nextChosen = new Map(prev.chosen)
      const nextCleared = new Map(prev.scope?.cleared)
      users.forEach((user) => {
        if (selected) {
          nextExceptions.delete(user.email)
          nextCleared.delete(user.email)
          if (!isMember(user)) nextChosen.set(user.email, user)
        } else {
          nextChosen.delete(user.email)
          if (isMember(user) || (prev.scope && matches(user, prev.scope.filters)))
            nextExceptions.set(user.email, user)
        }
      })
      return {
        ...prev,
        scope: prev.scope && { ...prev.scope, cleared: nextCleared },
        exceptions: nextExceptions,
        chosen: nextChosen,
      }
    })
  }

  const toggle = (user: EnrichmentUser) => setSelected([user], !isSelected(user))

  const togglePage = (users: EnrichmentUser[]) => {
    const allSelected = users.length > 0 && users.every(isSelected)
    setSelected(allSelected ? users : users.filter((user) => !isSelected(user)), !allSelected)
  }

  const matchesFilters = (user: EnrichmentUser) => matches(user, scopeFilters)
  const matchingSelected =
    memberTotal -
    [...exceptions.values()].filter((user) => isMember(user) && matchesFilters(user)).length +
    [...chosen.values()].filter(matchesFilters).length

  // Offered on a fully ticked page while more users match, and only when the request can
  // name that group: by at least one attribute filter and no search (the request has no search).
  const canSelectAll = (pageRows: EnrichmentUser[]) =>
    scope === null &&
    Object.keys(scopeFilters).length > 0 &&
    !search &&
    pageRows.length > 0 &&
    total > pageRows.length &&
    total > matchingSelected &&
    pageRows.every(isSelected)

  const selectAll = (pageRows: EnrichmentUser[]) => {
    if (!canSelectAll(pageRows)) return
    setState((prev) => ({
      ...prev,
      scope: {
        filters: scopeFilters,
        n: total,
        members: memberTotal,
        cleared: keepExceptions(prev.exceptions, matchesFilters),
      },
      exceptions: keepExceptions(prev.exceptions, (user) => !matchesFilters(user)),
    }))
  }

  const chosenOutsideScope = [...chosen.values()].filter((user) => !matchesScope(user)).length
  const removed = [...exceptions.values()].filter(isMember).length
  const addedByScope = scope ? scope.n - scope.members - (exceptions.size - removed) : 0
  const added = addedByScope + chosenOutsideScope

  const buildRequest = (): SelectionRequest => ({
    filters: scope ? scope.filters : {},
    exceptions: [...exceptions.keys()],
    // A chosen user inside the scope is already selected by its filters; sending them again
    // would leave the resulting size to the backend's dedupe instead of matching the count.
    chosen_ids: [...chosen.values()].filter((user) => !matchesScope(user)).map((u) => u.email),
  })

  return {
    count: memberCount + added - removed,
    added,
    removed,
    hasChanges: added > 0 || removed > 0,
    isSelected,
    toggle,
    togglePage,
    canSelectAll,
    selectAll,
    isAllSelected: scope !== null,
    buildRequest,
  }
}
