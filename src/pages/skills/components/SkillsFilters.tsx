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

import React, { useState, useEffect, useCallback, useMemo } from 'react'

import Filters from '@/components/Filters'
import UserFilter from '@/components/UserFilter'
import { CREATED_BY } from '@/constants'
import { SKILL_INDEX_SCOPES } from '@/constants/skills'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { useMcpServerOptions } from '@/hooks/useMcpServerOptions'
import { useProjectOptions } from '@/hooks/useProjectOptions'
import { useResolvedProjectOptions } from '@/hooks/useResolvedProjectOptions'
import { skillsStore } from '@/store/skills'
import { userStore } from '@/store/user'
import { SkillsFilters, SkillVisibility } from '@/types/entity/skill'
import { User } from '@/types/entity/user'
import { FilterDefinition, FilterDefinitionType, FilterOption } from '@/types/filters'
import { checkEmptyFilters } from '@/utils/filters'
import { createdBy } from '@/utils/helpers'

interface SkillsFiltersProps {
  onFilterChange: (filters: Record<string, unknown>) => void
  filters: SkillsFilters
  activeScope: string
}

const VISIBILITY_OPTIONS: FilterOption[] = [
  { label: 'All', value: null },
  { label: 'Private', value: SkillVisibility.PRIVATE },
  { label: 'Project', value: SkillVisibility.PROJECT },
]

const VISIBILITY_OPTIONS_WITH_PUBLIC: FilterOption[] = [
  ...VISIBILITY_OPTIONS,
  { label: 'Public', value: SkillVisibility.PUBLIC },
]

const SkillsFiltersComponent: React.FC<SkillsFiltersProps> = ({
  onFilterChange,
  filters,
  activeScope,
}) => {
  const { projectOptions, loadProjectOptions } = useProjectOptions()
  const [projectSearchTerm, setProjectSearchTerm] = useState('')
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [isChecked, setIsChecked] = useState(false)
  const [createdByOptions, setCreatedByOptions] = useState<FilterOption[]>([])
  const [categoryOptions, setCategoryOptions] = useState<FilterOption[]>([])
  const [mcpSearchTerm, setMcpSearchTerm] = useState('')
  const [isLoadingMcp, setIsLoadingMcp] = useState(false)
  const { mcpServerOptions, loadMcpServerOptions } = useMcpServerOptions(
    filters.mcp_config_ids ?? []
  )
  const [mcpConnectEnabled] = useMcpEnabled()
  const resolvedProjectOptions = useResolvedProjectOptions(projectOptions, filters.project ?? [])

  const applyProjectSearch = useCallback(async () => {
    await loadProjectOptions(projectSearchTerm)
    setIsLoadingProjects(false)
  }, [projectSearchTerm, loadProjectOptions])

  const handleProjectFilter = useCallback((value: string) => {
    setIsLoadingProjects(true)
    setProjectSearchTerm(value)
  }, [])

  useDebouncedApply(projectSearchTerm, 1000, applyProjectSearch)

  const areFiltersEmpty = useMemo(() => {
    return checkEmptyFilters(filters)
  }, [filters])

  const loadCreatedByOptions = useCallback(async () => {
    try {
      const users = await userStore.loadSkillsUsers()
      const options = users.map((u: User) => ({
        label: createdBy(u),
        value: u.name,
        id: u.username,
      }))
      setCreatedByOptions(options)
    } catch (error) {
      console.error('Error loading created by options:', error)
    }
  }, [])

  const loadCategoryOptions = useCallback(async () => {
    try {
      const categories = await skillsStore.getSkillCategories()
      const options = categories.map((category) => ({
        label: category.label,
        value: category.value,
      }))
      setCategoryOptions(options)
    } catch (error) {
      console.error('Error loading category options:', error)
    }
  }, [])

  const applyMcpSearch = useCallback(async () => {
    await loadMcpServerOptions(mcpSearchTerm)
    setIsLoadingMcp(false)
  }, [mcpSearchTerm, loadMcpServerOptions])

  const handleMcpFilter = useCallback((value: string) => {
    setIsLoadingMcp(true)
    setMcpSearchTerm(value)
  }, [])

  useDebouncedApply(mcpSearchTerm, 1000, applyMcpSearch)

  useEffect(() => {
    const loadData = async () => {
      await loadProjectOptions('')
      await loadCreatedByOptions()
      await loadCategoryOptions()
      await loadMcpServerOptions('')
    }
    loadData()
  }, [loadProjectOptions, loadCreatedByOptions, loadCategoryOptions, loadMcpServerOptions])

  const filterDefinitions = useMemo<FilterDefinition[]>(
    () =>
      [
        {
          name: 'project',
          label: 'Project',
          type: FilterDefinitionType.Multiselect,
          value: filters.project ?? [],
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
          name: 'categories',
          label: 'Categories',
          type: FilterDefinitionType.Multiselect,
          value: filters.categories ?? [],
          options: categoryOptions,
          config: {
            maxSelectedLabels: 3,
          },
        },
        {
          name: 'mcp_config_ids',
          label: 'MCP Servers',
          type: FilterDefinitionType.Multiselect,
          value: filters.mcp_config_ids ?? [],
          options: mcpServerOptions,
          config: {
            maxSelectedLabels: 3,
            filter: true,
            filterPlaceholder: 'Search for MCP servers',
            onFilter: handleMcpFilter,
            loading: isLoadingMcp,
            emptyFilterMessage: isLoadingMcp ? 'Loading...' : undefined,
          },
        },
        {
          name: CREATED_BY,
          label: 'Created by',
          type: FilterDefinitionType.Custom,
          value: filters.created_by ?? '',
          options: createdByOptions ?? [],
        },
        {
          name: 'visibility',
          label: 'Visibility',
          type: FilterDefinitionType.RadioGroup,
          value: filters.visibility ?? null,
          options:
            activeScope === SKILL_INDEX_SCOPES.FAVORITES
              ? VISIBILITY_OPTIONS_WITH_PUBLIC
              : VISIBILITY_OPTIONS,
          config: {
            defaultValue: null,
          },
        },
      ].filter((definition) => {
        // For Marketplace, show only Created by and Categories
        if (activeScope === SKILL_INDEX_SCOPES.MARKETPLACE) {
          return definition.name === CREATED_BY || definition.name === 'categories'
        }
        // Favorites endpoints do not apply mcp_config_ids; the flag gates the filter everywhere.
        if (definition.name === 'mcp_config_ids') {
          return mcpConnectEnabled && activeScope !== SKILL_INDEX_SCOPES.FAVORITES
        }
        return true
      }),
    [
      filters.project,
      filters.categories,
      filters.mcp_config_ids,
      filters.visibility,
      filters.created_by,
      resolvedProjectOptions,
      isLoadingProjects,
      createdByOptions,
      categoryOptions,
      mcpServerOptions,
      handleMcpFilter,
      isLoadingMcp,
      activeScope,
      mcpConnectEnabled,
    ]
  )

  const handleFiltersApply = useCallback(
    (values: Record<string, unknown>) => {
      onFilterChange(values)
    },
    [onFilterChange]
  )

  return (
    <Filters
      refreshOnValuesUpdate
      key={activeScope}
      areFiltersEmpty={areFiltersEmpty}
      searchKey="search"
      searchValue={filters?.search ?? ''}
      searchPlaceholder="Search"
      onApply={handleFiltersApply}
      filterDefinitions={filterDefinitions}
      renderCustomFilter={(definition, _value, updateValue) => {
        if (definition.name === CREATED_BY) {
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
  )
}

export default SkillsFiltersComponent
