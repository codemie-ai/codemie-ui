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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import CrossIcon from '@/assets/icons/cross.svg?react'
import Filters from '@/components/Filters'
import UserFilter from '@/components/UserFilter'
import { CREATED_BY } from '@/constants'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useProjectOptions } from '@/hooks/useProjectOptions'
import { useResolvedProjectOptions } from '@/hooks/useResolvedProjectOptions'
import { userStore } from '@/store/user'
import type { User } from '@/types/entity/user'
import { FilterDefinitionType, type FilterDefinition, type FilterOption } from '@/types/filters'
import { categoryIdsKey, keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import { createdBy } from '@/utils/helpers'

import {
  HOSTED_COLLECTIONS,
  HOSTED_FILTER_KEYS,
  HOSTED_FILTERS,
  hasHostedFilters,
  readHostedCatalogSearch,
  type HostedCollectionId,
  type HostedVisibleFilterKey,
} from './hostedCollections'
import { HostedCategoriesNotice, useHostedCategories } from './useHostedCategories'

interface Props {
  query: string
  scope: HostedCollectionId
}

const MAX_FILTER_LENGTH = 200

const SHARED_OPTIONS: FilterOption[] = [
  { label: 'All', value: null },
  { label: 'Not shared', value: 'private' },
  { label: 'With people', value: 'people' },
  { label: 'With project', value: 'project' },
]
const STATUS_OPTIONS: FilterOption[] = [
  { label: 'All', value: null },
  { label: 'Draft', value: 'draft' },
  { label: 'Published', value: 'published' },
  { label: 'Unpublished', value: 'unpublished' },
]

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim().slice(0, MAX_FILTER_LENGTH) : ''

const PROJECT_CREATED_LABEL = 'Project-created apps only'

const HostedCatalogFilters = ({ query, scope }: Props) => {
  const [search, setSearch] = useSearchParams()
  const accepted = HOSTED_COLLECTIONS[scope].filters
  const visible = useMemo(() => accepted.filter((key) => !HOSTED_FILTERS[key].hidden), [accepted])
  const catalogSearch = readHostedCatalogSearch(search, scope)
  const { project, category, createdBy: creator, shared, status } = catalogSearch
  const projectKey = JSON.stringify(project)
  // Stable while the selected projects stay the same.
  const selectedProjects = useMemo<string[]>(() => JSON.parse(projectKey), [projectKey])
  const categoryKey = JSON.stringify(category)
  const selectedCategories = useMemo<string[]>(() => JSON.parse(categoryKey), [categoryKey])
  const {
    categories,
    status: categoriesStatus,
    retry: retryCategories,
    loaded: categoriesLoaded,
  } = useHostedCategories()
  // A category id in the URL that no category has (deleted, or typed by hand) is dropped once the
  // list has loaded and a fresh list confirms it is gone: the cached list may predate a category
  // created elsewhere. The URL changes in place.
  const knownCategoriesKey = useMemo(() => categoryIdsKey(categories), [categories])
  useEffect(() => {
    let cancelled = false
    if (categoriesLoaded) {
      keepConfirmedCategoryIds(selectedCategories).then((kept) => {
        if (cancelled || !kept || kept.length === selectedCategories.length) return
        setSearch(
          (previous) => {
            const next = new URLSearchParams(previous)
            next.delete('category')
            for (const id of kept) next.append('category', id)
            return next
          },
          { replace: true }
        )
      })
    }
    return () => {
      cancelled = true
    }
  }, [categoriesLoaded, knownCategoriesKey, selectedCategories, setSearch])
  const categoryOptions = useMemo<FilterOption[]>(
    () => categories.map(({ id, name }) => ({ label: name, value: id })),
    [categories]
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

  // Creators belong to the tab: each scope lists the people whose apps it shows.
  useEffect(() => {
    let current = true
    userStore.loadHostedApplicationsUsers(HOSTED_COLLECTIONS[scope].scope).then((users: User[]) => {
      if (!current) return
      // The API matches `created_by` against the display name, as skills do.
      setCreatedByOptions(
        users
          .filter((user) => !!user.name)
          .map((user) => ({ label: createdBy(user), value: user.name!, id: user.username }))
      )
    })
    return () => {
      current = false
    }
  }, [scope])

  const definitions = useMemo<FilterDefinition[]>(() => {
    const byKey: Record<HostedVisibleFilterKey, FilterDefinition> = {
      project: {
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
      created_by: {
        name: CREATED_BY,
        label: 'Created by',
        type: FilterDefinitionType.Custom,
        value: creator ?? '',
        options: createdByOptions,
      },
      category: {
        name: 'category',
        label: 'Categories',
        type: FilterDefinitionType.Multiselect,
        value: selectedCategories,
        options: categoryOptions,
        config: { maxSelectedLabels: 3 },
      },
      shared: {
        name: 'shared',
        label: 'Shared',
        type: FilterDefinitionType.RadioGroup,
        value: shared ?? null,
        options: SHARED_OPTIONS,
        config: { defaultValue: null },
      },
      status: {
        name: 'status',
        label: 'Status',
        type: FilterDefinitionType.RadioGroup,
        value: status ?? null,
        options: STATUS_OPTIONS,
        config: { defaultValue: null },
      },
    }
    return visible.map((key) => byKey[key as HostedVisibleFilterKey])
  }, [
    visible,
    selectedProjects,
    resolvedProjectOptions,
    handleProjectFilter,
    isLoadingProjects,
    creator,
    createdByOptions,
    selectedCategories,
    categoryOptions,
    shared,
    status,
  ])

  // Clear all empties the bar, which makes Filters apply once more on a URL that may still show the
  // hidden filter. The flag keeps that apply from putting it back; the next URL change resets it.
  const hiddenDropped = useRef(false)
  useEffect(() => {
    hiddenDropped.current = false
  }, [search])

  const apply = (values: Record<string, unknown>) =>
    setSearch(
      (previous) => {
        const next = new URLSearchParams(previous)
        const setText = (key: string, value: string) =>
          value ? next.set(key, value) : next.delete(key)
        setText('q', text(values.q))
        // Keys the tab does not declare are dropped, so they are never sent.
        for (const key of HOSTED_FILTER_KEYS) {
          const { hidden } = HOSTED_FILTERS[key]
          // A hidden filter has no control: Apply always leaves it as the link set it.
          // Only Clear all (onReset) and the chip's remove button drop it.
          if (!(hidden && accepted.includes(key) && !hiddenDropped.current)) {
            next.delete(key)
            if (accepted.includes(key) && !hidden) HOSTED_FILTERS[key].write(next, values[key])
          }
        }
        return next
      },
      { replace: true }
    )

  const dropHiddenFilters = () => {
    hiddenDropped.current = true
    setSearch(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const key of accepted) if (HOSTED_FILTERS[key].hidden) next.delete(key)
        return next
      },
      { replace: true }
    )
  }

  return (
    <>
      <Filters
        key={scope}
        refreshOnValuesUpdate
        searchKey="q"
        searchValue={query}
        searchPlaceholder="Search"
        filterDefinitions={definitions}
        onApply={apply}
        onReset={dropHiddenFilters}
        areFiltersEmpty={!query && !hasHostedFilters(scope, catalogSearch)}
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
      {catalogSearch.isGlobal === false && (
        <span className="inline-flex w-fit items-center gap-1.5 py-0.5 px-2 h-7 rounded-lg border border-border-structural bg-surface-base-secondary text-text-primary font-body text-xs leading-6 font-semibold">
          {PROJECT_CREATED_LABEL}
          <button
            type="button"
            aria-label={`Remove ${PROJECT_CREATED_LABEL}`}
            className="inline-flex rounded-md hover:text-text-quaternary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-secondary"
            onClick={dropHiddenFilters}
          >
            <CrossIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        </span>
      )}
      <HostedCategoriesNotice status={categoriesStatus} retry={retryCategories} />
    </>
  )
}
export default HostedCatalogFilters
