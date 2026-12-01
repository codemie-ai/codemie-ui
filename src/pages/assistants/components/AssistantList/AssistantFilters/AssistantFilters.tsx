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

import isNil from 'lodash/isNil'
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSnapshot } from 'valtio'

import Announcement from '@/components/Announcement/Announcement'
import Filters from '@/components/Filters'
import UserFilter from '@/components/UserFilter'
import { CATEGORIES, CREATED_BY, NOT_SHARED, SHARED, GLOBAL } from '@/constants'
import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { useAllIntegrationTypeOptions } from '@/hooks/useAllIntegrationTypeOptions'
import { useAnnouncementQueue } from '@/hooks/useAnnouncementQueue'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { useMcpServerOptions } from '@/hooks/useMcpServerOptions'
import { useProjectOptions } from '@/hooks/useProjectOptions'
import { useResolvedProjectOptions } from '@/hooks/useResolvedProjectOptions'
import type { AssistantFilters as AssistantFiltersType } from '@/pages/assistants/hooks/useAssistantFilters'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'
import { FilterDefinition, FilterDefinitionType, FilterOption } from '@/types/filters'
import { checkEmptyFilters } from '@/utils/filters'
import { createdBy, pluralize } from '@/utils/helpers'

interface AssistantFiltersProps {
  onFilterChange: (filters: Record<string, unknown>) => void
  filters: AssistantFiltersType
  activeScope: string
}

const USER_VISIBLE_FILTER_KEYS: (keyof AssistantFiltersType)[] = [
  'search',
  'project',
  'mcp_config_ids',
  'categories',
  'created_by',
  'shared',
  'is_global',
]

const AssistantFilters: React.FC<AssistantFiltersProps> = ({
  onFilterChange,
  filters,
  activeScope,
}) => {
  const { projectOptions, loadProjectOptions } = useProjectOptions()
  const { mcpServerOptions, loadMcpServerOptions } = useMcpServerOptions(
    filters.mcp_config_ids ?? []
  )
  const integrationTypeOptions = useAllIntegrationTypeOptions()
  const [projectSearchTerm, setProjectSearchTerm] = useState('')
  const [mcpSearchTerm, setMcpSearchTerm] = useState('')
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [isChecked, setIsChecked] = useState(false)
  const [mcpConnectEnabled] = useMcpEnabled()
  const resolvedProjectOptions = useResolvedProjectOptions(projectOptions, filters.project ?? [])
  const projectFilterTerm = useRef('')
  const { announce, announcement } = useAnnouncementQueue()
  const [createdByOptions, setCreatedByOptions] = useState<FilterOption[]>([])
  const [categoriesOptions, setCategoriesOptions] = useState<FilterOption[]>([])
  const { assistantCategories } = useSnapshot(assistantsStore)

  const areFiltersEmpty = useMemo(() => {
    const userFilters = USER_VISIBLE_FILTER_KEYS.reduce((acc, key) => {
      acc[key] = filters[key]
      return acc
    }, {} as Partial<AssistantFiltersType>)
    return checkEmptyFilters(userFilters)
  }, [filters])

  const statusOptions: FilterOption[] = [
    {
      label: 'All',
      value: null,
    },
    {
      label: 'With Project',
      value: SHARED,
    },
    {
      label: 'Not Shared',
      value: NOT_SHARED,
    },
  ]

  const applyProjectSearch = useCallback(async () => {
    await loadProjectOptions(projectSearchTerm)
    setIsLoadingProjects(false)
  }, [projectSearchTerm, loadProjectOptions])

  const handleProjectFilter = useCallback((value: string) => {
    projectFilterTerm.current = value
    setIsLoadingProjects(true)
    setProjectSearchTerm(value)
  }, [])
  useDebouncedApply(projectSearchTerm, 1000, applyProjectSearch)

  // CR-003: announce the raw search-result count (projectOptions), not the augmented count
  // (resolvedProjectOptions) which inflates the number by including pre-selected items.
  useEffect(() => {
    if (!projectFilterTerm.current) return
    announce(
      projectOptions.length > 0
        ? `${projectOptions.length} ${pluralize(projectOptions.length, 'result')} found`
        : 'No results found'
    )
  }, [projectOptions])

  const applyMcpSearch = useCallback(async () => {
    await loadMcpServerOptions(mcpSearchTerm)
  }, [mcpSearchTerm, loadMcpServerOptions])

  const handleMcpFilter = useCallback((value: string) => {
    setMcpSearchTerm(value)
  }, [])
  useDebouncedApply(mcpSearchTerm, 1000, applyMcpSearch)

  const loadCreatedByOptions = useCallback(async () => {
    try {
      const scopeForUsers =
        activeScope === ASSISTANT_INDEX_SCOPES.FAVORITES
          ? ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER
          : activeScope
      const users = await userStore.loadAssistantsUsers({
        scope: scopeForUsers,
      })
      const options = users.map((user: any) => ({
        label: createdBy(user),
        value: user.name,
        id: user.username,
      }))
      setCreatedByOptions(options)
    } catch (error) {
      console.error('Error loading created by options:', error)
    }
  }, [])

  useEffect(() => {
    const options = assistantCategories.map((category: any) => ({
      label: category.name,
      value: category.id,
      description: category.description,
    }))
    setCategoriesOptions(options)
  }, [assistantCategories])

  const getStatusInitialValue = useCallback(() => {
    if (filters.is_global) {
      return GLOBAL
    }
    if (isNil(filters.shared)) {
      return null
    }
    return filters.shared ? SHARED : NOT_SHARED
  }, [filters.is_global, filters.shared])

  const filterDefinitions = useMemo<FilterDefinition[]>(
    () =>
      [
        {
          name: 'project',
          label: 'Project',
          type: FilterDefinitionType.Multiselect,
          value: filters.project || [],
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
        ...(activeScope === ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER && mcpConnectEnabled
          ? [
              {
                name: 'mcp_config_ids',
                label: 'MCP servers',
                type: FilterDefinitionType.Multiselect,
                value: filters.mcp_config_ids || [],
                options: mcpServerOptions,
                config: {
                  maxSelectedLabels: 3,
                  filter: true,
                  filterPlaceholder: 'Search for MCP servers',
                  onFilter: handleMcpFilter,
                  emptyFilterMessage: undefined,
                },
              } as FilterDefinition,
            ]
          : []),
        {
          name: CATEGORIES,
          label: 'Categories',
          type: FilterDefinitionType.Multiselect,
          value: filters.categories || [],
          options: categoriesOptions,
          config: {
            maxSelectedLabels: 3,
            filter: true,
            filterPlaceholder: 'Search for categories',
            onFilter: () => {},
          },
        },
        {
          name: 'integration_type',
          label: 'Integration Type',
          type: FilterDefinitionType.Multiselect,
          value: filters.integration_type,
          options: integrationTypeOptions,
          config: {
            maxSelectedLabels: 3,
            filter: true,
            filterPlaceholder: 'Search for integration type',
          },
        },
        {
          name: CREATED_BY,
          label: 'Created by',
          type: FilterDefinitionType.Custom,
          value: filters.created_by || '',
          options: createdByOptions || [],
        },
        {
          name: 'status',
          label: 'Shared',
          type: FilterDefinitionType.RadioGroup,
          value: getStatusInitialValue(),
          options: statusOptions,
          config: {
            defaultValue: statusOptions[0],
          },
        },
        {
          name: 'sort_by',
          label: 'Sort by',
          type: FilterDefinitionType.Select,
          value: filters.sort_by,
          options: [
            { label: 'Usage', value: 'usage' },
            { label: 'Likes', value: 'likes' },
            { label: 'Dislikes', value: 'dislikes' },
            { label: 'Name', value: 'name' },
          ],
        },
        {
          name: 'sort_order',
          label: 'Sort order',
          type: FilterDefinitionType.RadioGroup,
          value: filters.sort_order,
          options: [
            { label: 'Descending', value: 'desc' },
            { label: 'Ascending', value: 'asc' },
          ],
          config: { defaultValue: 'desc' },
        },
      ].filter((definition) => {
        if (activeScope === ASSISTANT_INDEX_SCOPES.TEMPLATES) {
          return false
        }
        if (activeScope === ASSISTANT_INDEX_SCOPES.MARKETPLACE) {
          return (
            definition.name === CREATED_BY ||
            definition.name === CATEGORIES ||
            definition.name === 'sort_by' ||
            definition.name === 'sort_order'
          )
        }
        return definition.name !== 'sort_by' && definition.name !== 'sort_order'
      }),
    [
      filters.project,
      filters.created_by,
      filters.categories,
      filters.sort_by,
      filters.sort_order,
      filters.integration_type,
      filters.mcp_config_ids,
      integrationTypeOptions,
      resolvedProjectOptions,
      mcpServerOptions,
      isLoadingProjects,
      createdByOptions,
      categoriesOptions,
      getStatusInitialValue,
      activeScope,
      handleMcpFilter,
      mcpConnectEnabled,
    ]
  )

  const handleFiltersApply = useCallback(
    (values: Record<string, unknown>) => {
      const { status, ...filterValues } = values
      const statusValues: Record<string, unknown> = {}

      if (status === GLOBAL) {
        statusValues.is_global = true
      } else if (status === SHARED) {
        statusValues.shared = true
      } else if (status === NOT_SHARED) {
        statusValues.shared = false
      }

      const appliedFilters = {
        ...filterValues,
        ...statusValues,
      }

      onFilterChange(appliedFilters)
    },
    [onFilterChange]
  )

  useEffect(() => {
    const loadData = async () => {
      if (activeScope === ASSISTANT_INDEX_SCOPES.MARKETPLACE) {
        assistantsStore.getAssistantCategories()
        await loadCreatedByOptions()
      } else if (activeScope !== ASSISTANT_INDEX_SCOPES.TEMPLATES) {
        await loadProjectOptions('')
        await loadCreatedByOptions()
        if (mcpConnectEnabled) {
          await loadMcpServerOptions('')
        }
      }
    }
    loadData()
  }, [
    activeScope,
    loadProjectOptions,
    loadCreatedByOptions,
    loadMcpServerOptions,
    mcpConnectEnabled,
  ])

  return (
    <>
      <Filters
        refreshOnValuesUpdate
        key={activeScope}
        areFiltersEmpty={areFiltersEmpty}
        searchKey="search"
        searchValue={filters?.search || ''}
        searchPlaceholder="Search"
        onApply={handleFiltersApply}
        filterDefinitions={filterDefinitions}
        renderCustomFilter={(definition, _value, updateValue) => {
          if (definition.name === 'created_by') {
            return (
              <UserFilter
                setIsChecked={setIsChecked}
                isChecked={isChecked}
                definition={definition}
                value={definition.value as string}
                onChange={(newValue) => updateValue(newValue)}
              />
            )
          }
          return null
        }}
      />
      <Announcement announcement={announcement} />
    </>
  )
}

export default AssistantFilters
