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

import { useState, useEffect, useCallback, useRef } from 'react'

import {
  BudgetCategory,
  BudgetCategoryFilter,
  BUDGET_CATEGORY_OPTIONS,
} from '@/types/entity/budget'
import { AiAttributionFilter } from '@/types/entity/project'
import type { SortState } from '@/types/table'
import { FILTER_ENTITY, FilterKeys, getFilters, setFilters } from '@/utils/filters'

const PROJECT_FILTER_KEYS: FilterKeys = {
  simple: [
    'search',
    'budget_assignment',
    'budget_category',
    'cli_analytics',
    'sort_by',
    'sort_order',
  ],
  boolean: [],
  multiple: ['cost_center_ids'],
}

interface StoredProjectFilters {
  search?: string
  budget_assignment?: string
  budget_category?: string
  cli_analytics?: string
  sort_by?: string
  sort_order?: string
  cost_center_ids?: string[]
}

const parseBudgetAssignment = (value: unknown): 'all' | 'assigned' =>
  value === 'assigned' ? 'assigned' : 'all'

const parseAiAttribution = (value: unknown): AiAttributionFilter =>
  value === AiAttributionFilter.ENABLED ? AiAttributionFilter.ENABLED : AiAttributionFilter.ALL

const parseBudgetCategory = (value: unknown): BudgetCategoryFilter =>
  BUDGET_CATEGORY_OPTIONS.some((o) => o.value === value) ? (value as BudgetCategory) : 'all'

const parseSort = (sortBy: unknown, sortOrder: unknown): SortState =>
  typeof sortBy === 'string' && sortBy && (sortOrder === 'asc' || sortOrder === 'desc')
    ? { sortKey: sortBy, sortOrder }
    : {}

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const getInitialFilters = () => {
  const saved = getFilters<StoredProjectFilters>(FILTER_ENTITY.PROJECTS, PROJECT_FILTER_KEYS)
  return {
    search: typeof saved.search === 'string' ? saved.search : '',
    budgetAssignmentFilter: parseBudgetAssignment(saved.budget_assignment),
    budgetCategory: parseBudgetCategory(saved.budget_category),
    aiAttributionFilter: parseAiAttribution(saved.cli_analytics),
    sort: parseSort(saved.sort_by, saved.sort_order),
    costCenterIds: Array.isArray(saved.cost_center_ids) ? saved.cost_center_ids.filter(isUuid) : [],
  }
}

export const useProjectsFilters = () => {
  const [
    {
      search: initialSearch,
      budgetAssignmentFilter: initialAssignment,
      budgetCategory: initialCategory,
      aiAttributionFilter: initialAiAttribution,
      sort: initialSort,
      costCenterIds: initialCostCenterIds,
    },
  ] = useState(getInitialFilters)

  const [search, setSearch] = useState<string>(initialSearch)
  const [budgetAssignmentFilter, setBudgetAssignmentFilter] = useState<'all' | 'assigned'>(
    initialAssignment
  )
  const [budgetCategory, setBudgetCategory] = useState<BudgetCategoryFilter>(initialCategory)
  const [aiAttributionFilter, setAiAttributionFilter] =
    useState<AiAttributionFilter>(initialAiAttribution)
  const [sort, setSort] = useState<SortState>(initialSort)
  const [costCenterIds, setCostCenterIds] = useState<string[]>(initialCostCenterIds)

  const isMounted = useRef(false)

  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true
      return
    }
    const toStore: StoredProjectFilters = {}
    if (search) toStore.search = search
    if (budgetAssignmentFilter === 'assigned') toStore.budget_assignment = budgetAssignmentFilter
    if (budgetCategory !== 'all') toStore.budget_category = budgetCategory
    if (aiAttributionFilter === AiAttributionFilter.ENABLED)
      toStore.cli_analytics = aiAttributionFilter
    if (sort.sortKey && sort.sortOrder) {
      toStore.sort_by = sort.sortKey
      toStore.sort_order = sort.sortOrder
    }
    if (costCenterIds.length) toStore.cost_center_ids = costCenterIds
    setFilters(FILTER_ENTITY.PROJECTS, toStore)
  }, [
    search,
    budgetAssignmentFilter,
    budgetCategory,
    aiAttributionFilter,
    sort.sortKey,
    sort.sortOrder,
    costCenterIds,
  ])

  const handleSetSearch = useCallback((value: string) => setSearch(value), [])
  const handleSetBudgetAssignmentFilter = useCallback(
    (value: 'all' | 'assigned') => setBudgetAssignmentFilter(value),
    []
  )
  const handleSetBudgetCategory = useCallback(
    (value: BudgetCategoryFilter) => setBudgetCategory(value),
    []
  )
  const handleSetAiAttributionFilter = useCallback(
    (value: AiAttributionFilter) => setAiAttributionFilter(value),
    []
  )
  const handleSetCostCenterIds = useCallback((value: string[]) => setCostCenterIds(value), [])

  return {
    search,
    budgetAssignmentFilter,
    budgetCategory,
    aiAttributionFilter,
    sort,
    costCenterIds,
    setSearch: handleSetSearch,
    setBudgetAssignmentFilter: handleSetBudgetAssignmentFilter,
    setBudgetCategory: handleSetBudgetCategory,
    setAiAttributionFilter: handleSetAiAttributionFilter,
    setSort,
    setCostCenterIds: handleSetCostCenterIds,
  }
}
