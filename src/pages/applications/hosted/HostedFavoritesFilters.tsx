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

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

import Filters from '@/components/Filters'
import UserFilter from '@/components/UserFilter'
import { CREATED_BY } from '@/constants'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useProjectOptions } from '@/hooks/useProjectOptions'
import { useResolvedProjectOptions } from '@/hooks/useResolvedProjectOptions'
import { userStore } from '@/store/user'
import type { FavoritesFilters } from '@/types/entity/favorites'
import type { HostedScope } from '@/types/entity/hostedApplication'
import type { User } from '@/types/entity/user'
import { FilterDefinitionType, type FilterDefinition, type FilterOption } from '@/types/filters'
import { createdBy } from '@/utils/helpers'

import { HOSTED_FILTERS } from './hostedCollections'
import { HostedCategoriesNotice, useHostedCategories } from './useHostedCategories'

const MAX_FILTER_LENGTH = 200

// Favorites can include apps from any catalog tab, so creators are gathered across every scope
// (unlike HostedCatalogFilters, which lists only the creators of its own tab).
const HOSTED_SCOPES: readonly HostedScope[] = ['mine', 'project', 'marketplace', 'shared']

// Yes/no on whether the app is shared with its project. It is not the catalog's three-way
// "Shared" scope, so it has its own URL key and label.
export const SHARED_WITH_PROJECT = 'shared_with_project'

const SHARED_WITH_PROJECT_OPTIONS: FilterOption[] = [
  { label: 'All', value: null },
  { label: 'Yes', value: 'true' },
  { label: 'No', value: 'false' },
]

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim().slice(0, MAX_FILTER_LENGTH) : ''

/** Reads the URL filters this tab accepts into FavoritesFilters shape. The page and the filter
 *  bar both call this so they agree on what "the current filters" means. */
export const readHostedFavoritesSearch = (search: URLSearchParams): Partial<FavoritesFilters> => {
  const { project = [] } = HOSTED_FILTERS.project.read(search)
  const { category = [] } = HOSTED_FILTERS.category.read(search)
  const { createdBy: creator = '' } = HOSTED_FILTERS.created_by.read(search)
  const sharedRaw = search.get(SHARED_WITH_PROJECT)
  let shared: boolean | null = null
  if (sharedRaw === 'true') shared = true
  else if (sharedRaw === 'false') shared = false
  return {
    search: text(search.get('q')),
    project,
    categories: category,
    created_by: creator,
    shared,
  }
}

/** True when any of the favorites filters is set, so the page can tell "no favorites at all"
 *  apart from "the current filters matched none" (mirrors HostedCatalogResults' `filtered`). */
export const hasHostedFavoritesFilters = (filters: Partial<FavoritesFilters>): boolean =>
  !!filters.search ||
  !!filters.project?.length ||
  !!filters.categories?.length ||
  !!filters.created_by ||
  (filters.shared !== null && filters.shared !== undefined)

const HostedFavoritesFilters: React.FC = () => {
  const [search, setSearch] = useSearchParams()
  const favoritesSearch = readHostedFavoritesSearch(search)
  const { project = [], categories = [], created_by: creator = '', shared = null } = favoritesSearch
  const projectKey = JSON.stringify(project)
  // Stable while the selected projects stay the same.
  const selectedProjects = useMemo<string[]>(() => JSON.parse(projectKey), [projectKey])
  const categoryKey = JSON.stringify(categories)
  const selectedCategories = useMemo<string[]>(() => JSON.parse(categoryKey), [categoryKey])
  const {
    categories: categoryList,
    status: categoriesStatus,
    retry: retryCategories,
  } = useHostedCategories()
  const categoryOptions = useMemo<FilterOption[]>(
    () => categoryList.map(({ id, name }) => ({ label: name, value: id })),
    [categoryList]
  )

  const { projectOptions, loadProjectOptions } = useProjectOptions()
  const resolvedProjectOptions = useResolvedProjectOptions(projectOptions, selectedProjects)
  const [projectSearchTerm, setProjectSearchTerm] = useState('')
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [isChecked, setIsChecked] = useState(false)
  const [createdByOptions, setCreatedByOptions] = useState<FilterOption[]>([])

  const applyProjectSearch = useCallback(async () => {
    await loadProjectOptions(projectSearchTerm)
    setIsLoadingProjects(false)
  }, [projectSearchTerm, loadProjectOptions])
  const handleProjectFilter = useCallback((value: string) => {
    setIsLoadingProjects(true)
    setProjectSearchTerm(value)
  }, [])
  useDebouncedApply(projectSearchTerm, 1000, applyProjectSearch)

  useEffect(() => {
    loadProjectOptions('')
  }, [loadProjectOptions])

  // The favorites list is not scoped to one catalog tab, so creators are merged across all four
  // scopes and deduped by username (the identity key HostedCatalogFilters already uses here).
  useEffect(() => {
    let current = true
    Promise.all(HOSTED_SCOPES.map((scope) => userStore.loadHostedApplicationsUsers(scope))).then(
      (results: User[][]) => {
        if (!current) return
        const byUsername = new Map<string, User>()
        for (const users of results) {
          for (const user of users) {
            if (user.name && user.username) byUsername.set(user.username, user)
          }
        }
        setCreatedByOptions(
          [...byUsername.values()].map((user) => ({
            label: createdBy(user),
            value: user.name!,
            id: user.username,
          }))
        )
      }
    )
    return () => {
      current = false
    }
  }, [])

  const definitions = useMemo<FilterDefinition[]>(
    () => [
      {
        name: 'project',
        label: 'Project',
        type: FilterDefinitionType.Multiselect,
        value: selectedProjects,
        options: resolvedProjectOptions,
        config: {
          maxSelectedLabels: 3,
          filter: true,
          filterPlaceholder: 'Search for projects',
          onFilter: handleProjectFilter,
          loading: isLoadingProjects,
          emptyFilterMessage: isLoadingProjects ? 'Loading...' : undefined,
        },
      },
      {
        name: CREATED_BY,
        label: 'Created by',
        type: FilterDefinitionType.Custom,
        value: creator,
        options: createdByOptions,
      },
      {
        name: 'category',
        label: 'Categories',
        type: FilterDefinitionType.Multiselect,
        value: selectedCategories,
        options: categoryOptions,
        config: { maxSelectedLabels: 3 },
      },
      {
        name: SHARED_WITH_PROJECT,
        label: 'Shared with project',
        type: FilterDefinitionType.RadioGroup,
        value: shared === null ? null : String(shared),
        options: SHARED_WITH_PROJECT_OPTIONS,
        config: { defaultValue: null },
      },
    ],
    [
      selectedProjects,
      resolvedProjectOptions,
      handleProjectFilter,
      isLoadingProjects,
      creator,
      createdByOptions,
      selectedCategories,
      categoryOptions,
      shared,
    ]
  )

  const apply = (values: Record<string, unknown>) =>
    setSearch(
      (previous) => {
        const next = new URLSearchParams(previous)
        const setText = (key: string, value: string) =>
          value ? next.set(key, value) : next.delete(key)
        setText('q', text(values.q))
        next.delete('project')
        HOSTED_FILTERS.project.write(next, values.project)
        next.delete(CREATED_BY)
        HOSTED_FILTERS.created_by.write(next, values[CREATED_BY])
        next.delete('category')
        HOSTED_FILTERS.category.write(next, values.category)
        const sharedValue = values[SHARED_WITH_PROJECT]
        if (typeof sharedValue === 'string' && sharedValue) {
          next.set(SHARED_WITH_PROJECT, sharedValue)
        } else {
          next.delete(SHARED_WITH_PROJECT)
        }
        return next
      },
      { replace: true }
    )

  return (
    <>
      <Filters
        refreshOnValuesUpdate
        searchKey="q"
        searchValue={favoritesSearch.search}
        searchPlaceholder="Search"
        filterDefinitions={definitions}
        onApply={apply}
        areFiltersEmpty={
          !favoritesSearch.search &&
          !project.length &&
          !categories.length &&
          !creator &&
          shared === null
        }
        renderCustomFilter={(definition, _value, updateValue) =>
          definition.name === CREATED_BY ? (
            <UserFilter
              setIsChecked={setIsChecked}
              isChecked={isChecked}
              definition={definition}
              value={definition.value as string}
              onChange={(value) => updateValue(value)}
            />
          ) : null
        }
      />
      <HostedCategoriesNotice status={categoriesStatus} retry={retryCategories} />
    </>
  )
}
export default HostedFavoritesFilters
