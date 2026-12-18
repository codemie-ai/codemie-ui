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

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Filters from '@/components/Filters'
import UserFilter from '@/components/UserFilter'
import { CREATED_BY } from '@/constants'
import { PLUGIN_CREDENTIAL_TYPE } from '@/constants/settings'
import { useAllIntegrationTypeOptions } from '@/hooks/useAllIntegrationTypeOptions'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import { useMcpServerOptions } from '@/hooks/useMcpServerOptions'
import { useProjectOptions } from '@/hooks/useProjectOptions'
import { useResolvedProjectOptions } from '@/hooks/useResolvedProjectOptions'
import { useVueRoute, useVueRouter } from '@/hooks/useVueRouter'
import {
  INITIAL_WORKFLOWS_FILTERS,
  WORKFLOW_LIST_SCOPE,
  WorkflowListScope,
} from '@/pages/workflows/constants'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'
import { workflowsStore } from '@/store/workflows'
import { FilterDefinition, FilterDefinitionType, FilterOption } from '@/types/filters'
import { categoryIdsKey, keepConfirmedCategoryIds } from '@/utils/categoryFilters'
import {
  FILTER_ENTITY,
  FILTERS_ONLY_PARAM,
  getFilters,
  removeFilterValues,
  setFilters,
  updateUrlWithFilters,
  WORKFLOWS_FILTER_KEYS,
} from '@/utils/filters'
import { createdBy } from '@/utils/helpers'
import { getOriginalCredentialType } from '@/utils/settings'
import { makeCleanObject } from '@/utils/utils'

interface WorkflowsFilters {
  name?: string
  project?: string[]
  shared?: string
  created_by?: string
  categories?: string[]
  integration_type?: string[]
  mcp_config_ids?: string[]
}

interface WorkflowsFiltersProps {
  scope: WorkflowListScope
  onApply?: (filters: Record<string, unknown>) => void
}

const WorkflowsFilters: React.FC<WorkflowsFiltersProps> = ({ scope, onApply }) => {
  const router = useVueRouter()
  const route = useVueRoute()
  const { assistantCategories, assistantCategoriesLoaded } = useSnapshot(assistantsStore)
  const { workflowTemplates } = useSnapshot(workflowsStore)
  const { user } = useSnapshot(userStore)
  const { projectOptions, loadProjectOptions } = useProjectOptions()
  const [projectSearchTerm, setProjectSearchTerm] = useState('')
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [mcpConfigSearchTerm, setMcpConfigSearchTerm] = useState('')
  const [isLoadingMcpConfigs, setIsLoadingMcpConfigs] = useState(false)
  const [createdByOptions, setCreatedByOptions] = useState<FilterOption[]>([])
  const [isCreatedByMeChecked, setIsCreatedByMeChecked] = useState(false)
  // Filters keeps its values in state and reads props only on mount: bumping this key remounts
  // it, so a cleanup that rewrites the saved filters also reaches the form.
  const [filtersFormKey, setFiltersFormKey] = useState(0)

  // initialFilterValues is an IIFE that creates new array references on every render.
  // Stabilize the project list so useProjectDisplayNames doesn't re-run the effect every render.
  const persistedProject = useMemo(() => {
    const { project = INITIAL_WORKFLOWS_FILTERS.project } = getFilters<WorkflowsFilters>(
      `${FILTER_ENTITY.WORKFLOWS}.${scope}`,
      WORKFLOWS_FILTER_KEYS
    )
    if (Array.isArray(project)) return project
    return project ? [project] : []
  }, [scope])

  const persistedMcpConfigId = useMemo(() => {
    const { mcp_config_ids = INITIAL_WORKFLOWS_FILTERS.mcp_config_ids } =
      getFilters<WorkflowsFilters>(`${FILTER_ENTITY.WORKFLOWS}.${scope}`, WORKFLOWS_FILTER_KEYS)
    if (Array.isArray(mcp_config_ids)) return mcp_config_ids
    return mcp_config_ids ? [mcp_config_ids] : []
  }, [scope])

  const resolvedProjectOptions = useResolvedProjectOptions(projectOptions, persistedProject)
  const { mcpServerOptions, loadMcpServerOptions } = useMcpServerOptions(persistedMcpConfigId)
  const [mcpConnectEnabled, mcpLoaded] = useMcpEnabled()
  // Only treat MCP as disabled once feature flags are known, so persisted filters survive load.
  const mcpDisabled = mcpLoaded && !mcpConnectEnabled
  const disabledAtMount = useRef(mcpDisabled)
  const integrationTypeOptions = useAllIntegrationTypeOptions()

  const categoriesOptions = useMemo<FilterOption[]>(
    () => assistantCategories.map((c) => ({ label: c.name, value: c.id })),
    [assistantCategories]
  )

  const applyProjectSearch = useCallback(async () => {
    await loadProjectOptions(projectSearchTerm)
    setIsLoadingProjects(false)
  }, [projectSearchTerm, loadProjectOptions])

  const handleProjectFilter = useCallback((value: string) => {
    setIsLoadingProjects(true)
    setProjectSearchTerm(value)
  }, [])

  useDebouncedApply(projectSearchTerm, 1000, applyProjectSearch)

  const applyMcpConfigSearch = useCallback(async () => {
    await loadMcpServerOptions(mcpConfigSearchTerm)
    setIsLoadingMcpConfigs(false)
  }, [mcpConfigSearchTerm, loadMcpServerOptions])

  const handleMcpConfigFilter = useCallback((value: string) => {
    setIsLoadingMcpConfigs(true)
    setMcpConfigSearchTerm(value)
  }, [])

  useDebouncedApply(mcpConfigSearchTerm, 1000, applyMcpConfigSearch)

  const initialFilterValues = (() => {
    const {
      name = INITIAL_WORKFLOWS_FILTERS.name,
      project = INITIAL_WORKFLOWS_FILTERS.project,
      shared = INITIAL_WORKFLOWS_FILTERS.shared,
      created_by = INITIAL_WORKFLOWS_FILTERS.created_by,
      categories = INITIAL_WORKFLOWS_FILTERS.categories,
      integration_type = INITIAL_WORKFLOWS_FILTERS.integration_type,
      mcp_config_ids = INITIAL_WORKFLOWS_FILTERS.mcp_config_ids,
    } = getFilters<WorkflowsFilters>(`${FILTER_ENTITY.WORKFLOWS}.${scope}`, WORKFLOWS_FILTER_KEYS)

    return {
      name,
      project: Array.isArray(project) ? project : [project],
      shared: shared === '' ? '' : String(shared),
      created_by: created_by || '',
      categories: Array.isArray(categories) ? categories : [],
      integration_type: Array.isArray(integration_type) ? integration_type : [],
      mcp_config_ids: !mcpDisabled && Array.isArray(mcp_config_ids) ? mcp_config_ids : [],
    }
  })()

  const loadCreatedByOptions = useCallback(async (marketplaceScope = false) => {
    try {
      const users = await userStore.loadWorkflowsUsers(
        marketplaceScope ? { scope: 'marketplace' } : {}
      )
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
    if (scope === WORKFLOW_LIST_SCOPE.TEMPLATES) {
      if (!workflowsStore.workflowsTemplatesLoaded && !workflowsStore.workflowsTemplatesLoading) {
        workflowsStore.indexWorkflowTemplates()
      }
    } else if (scope === 'marketplace') {
      assistantsStore.getAssistantCategories()
      loadCreatedByOptions(true)
    } else {
      if (scope === WORKFLOW_LIST_SCOPE.MY || scope === WORKFLOW_LIST_SCOPE.ALL) {
        assistantsStore.getAssistantCategories()
      }
      loadProjectOptions('')
      loadMcpServerOptions('')
      if (scope === WORKFLOW_LIST_SCOPE.ALL || scope === WORKFLOW_LIST_SCOPE.FAVORITES) {
        loadCreatedByOptions()
      }
    }
  }, [loadProjectOptions, loadMcpServerOptions, loadCreatedByOptions, scope, user])

  useEffect(() => {
    if (scope !== WORKFLOW_LIST_SCOPE.TEMPLATES) return
    const seen = new Map<string, FilterOption>()
    for (const t of workflowTemplates) {
      const author = (t as any).created_by
      if (author?.name && !seen.has(author.name)) {
        seen.set(author.name, {
          label: createdBy(author),
          value: author.name,
          id: author.username ?? '',
        })
      }
    }
    setCreatedByOptions(Array.from(seen.values()))
  }, [workflowTemplates, scope])

  useEffect(() => {
    if (!onApply) {
      workflowsStore.setWorkflowsFilters(initialFilterValues)
      if (initialFilterValues.name && route.query?.name !== initialFilterValues.name) {
        updateUrlWithFilters(initialFilterValues)
      }
    }
  }, [initialFilterValues, onApply, route.query?.name])

  useEffect(() => {
    if (!onApply) {
      const page = route.query.page ? Number(route.query.page) - 1 : 0
      const perPage = route.query.perPage ? Number(route.query.perPage) : undefined
      workflowsStore.setWorkflowsPagination(page, perPage)
      workflowsStore.setWorkflowsFilters(initialFilterValues)
    }
  }, [onApply])

  // Clear the saved MCP filter when the feature is disabled
  useEffect(() => {
    if (!mcpDisabled || onApply) return
    const key = `${FILTER_ENTITY.WORKFLOWS}.${scope}`
    const { mcp_config_ids: mcpConfigIds, ...rest } = getFilters<WorkflowsFilters>(
      key,
      WORKFLOWS_FILTER_KEYS
    )
    if (!mcpConfigIds?.length) return
    setFilters(key, rest)
    // Flags that arrived late mean the list may already have been requested with the filter.
    if (!disabledAtMount.current) workflowsStore.indexWorkflows()
  }, [mcpDisabled, onApply, scope])

  // Saved ids of a deleted category would keep filtering the list to nothing. Only a loaded list
  // can say an id is unknown, and an id it lacks is dropped only once a fresh list confirms it
  // (the cached one may predate a category created elsewhere). Only the confirmed-gone ids are
  // removed, from the URL and the saved filters each, so a link's other filters are not saved.
  const knownCategoriesKey = useMemo(
    () => categoryIdsKey(assistantCategories),
    [assistantCategories]
  )
  useEffect(() => {
    let cancelled = false
    if (assistantCategoriesLoaded && !onApply) {
      const key = `${FILTER_ENTITY.WORKFLOWS}.${scope}`
      const saved = getFilters<WorkflowsFilters>(key, WORKFLOWS_FILTER_KEYS)
      const savedIds = Array.isArray(saved.categories) ? saved.categories : []
      keepConfirmedCategoryIds(savedIds).then((kept) => {
        if (cancelled || !kept || kept.length === savedIds.length) return
        removeFilterValues(
          key,
          'categories',
          savedIds.filter((id) => !kept.includes(id))
        )
        workflowsStore.setWorkflowsFilters({ categories: kept })
        workflowsStore.indexWorkflows()
        setFiltersFormKey((k) => k + 1)
      })
    }
    return () => {
      cancelled = true
    }
  }, [knownCategoriesKey, assistantCategoriesLoaded, onApply, scope])

  const statusOptions: FilterOption[] = [
    { label: 'All', value: '' },
    { label: 'With Project', value: 'true' },
    { label: 'Not Shared', value: 'false' },
  ]

  const filterDefinitions = useMemo<FilterDefinition[]>(
    () =>
      [
        {
          name: 'categories',
          label: 'Categories',
          type: FilterDefinitionType.Multiselect,
          value: initialFilterValues.categories || [],
          options: categoriesOptions,
          config: {
            maxSelectedLabels: 3,
          },
        },
        {
          name: 'project',
          label: 'Project',
          type: FilterDefinitionType.Multiselect,
          value: initialFilterValues.project || [],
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
          name: 'integration_type',
          label: 'Integration Type',
          type: FilterDefinitionType.Multiselect,
          value: initialFilterValues.integration_type || [],
          options: integrationTypeOptions.filter(
            (opt) => opt.value !== getOriginalCredentialType(PLUGIN_CREDENTIAL_TYPE)
          ),
          config: {
            maxSelectedLabels: 3,
            filter: true,
            filterPlaceholder: 'Search for integration type',
          },
        },
        {
          name: 'mcp_config_ids',
          label: 'MCP Servers',
          type: FilterDefinitionType.Multiselect,
          value: initialFilterValues.mcp_config_ids || [],
          options: mcpServerOptions,
          config: {
            maxSelectedLabels: 3,
            filter: true,
            filterPlaceholder: 'Search for MCP servers',
            onFilter: handleMcpConfigFilter,
            loading: isLoadingMcpConfigs,
            emptyFilterMessage: isLoadingMcpConfigs ? 'Loading...' : undefined,
          },
        },
        {
          name: CREATED_BY,
          label: 'Created by',
          type: FilterDefinitionType.Custom,
          value: initialFilterValues.created_by || '',
          options: createdByOptions || [],
        },
        {
          name: 'shared',
          label: 'Shared',
          type: FilterDefinitionType.RadioGroup,
          value: initialFilterValues.shared,
          options: statusOptions,
          config: {
            defaultValue: statusOptions[0],
          },
        },
      ].filter((definition) => {
        if (scope === WORKFLOW_LIST_SCOPE.TEMPLATES) {
          return false
        }
        if (scope === 'marketplace') {
          return definition.name === 'categories' || definition.name === CREATED_BY
        }
        if (
          (definition.name === 'categories' || definition.name === 'mcp_config_ids') &&
          scope === WORKFLOW_LIST_SCOPE.FAVORITES
        ) {
          return false
        }
        if (definition.name === 'mcp_config_ids' && !mcpConnectEnabled) {
          return false
        }
        if (scope === 'my' && definition.name === CREATED_BY) {
          return false
        }
        return true
      }),
    [
      initialFilterValues.categories,
      initialFilterValues.project,
      initialFilterValues.created_by,
      initialFilterValues.shared,
      initialFilterValues.integration_type,
      initialFilterValues.mcp_config_ids,
      categoriesOptions,
      resolvedProjectOptions,
      integrationTypeOptions,
      mcpServerOptions,
      isLoadingProjects,
      isLoadingMcpConfigs,
      createdByOptions,
      scope,
      mcpConnectEnabled,
    ]
  )

  const handleApply = useCallback(
    async (filters: Record<string, unknown>) => {
      const cleanFilters = makeCleanObject(filters)

      if (onApply) {
        onApply(cleanFilters)
        return
      }

      const newQuery = { ...route.query }
      delete newQuery.name
      delete newQuery.project
      delete newQuery.shared
      delete newQuery.created_by
      delete newQuery.categories
      delete newQuery.integration_type
      delete newQuery.mcp_config_ids
      delete newQuery[FILTERS_ONLY_PARAM]

      router.push({
        path: route.path,
        query: {
          ...newQuery,
          page: '1',
          ...cleanFilters,
        },
      })

      workflowsStore.setWorkflowsFilters(filters)
      setFilters<WorkflowsFilters>(`${FILTER_ENTITY.WORKFLOWS}.${scope}`, filters)

      if (scope !== WORKFLOW_LIST_SCOPE.TEMPLATES) {
        const perPage = route.query.perPage ? Number(route.query.perPage) : undefined
        workflowsStore.setWorkflowsPagination(0, perPage)
        workflowsStore.indexWorkflows()
      }
    },
    [router, route, scope, onApply]
  )

  const areFiltersEmpty = useMemo(() => {
    return (
      !initialFilterValues.name &&
      (!initialFilterValues.project || initialFilterValues.project.length === 0) &&
      initialFilterValues.shared === '' &&
      !initialFilterValues.created_by &&
      (!initialFilterValues.categories || initialFilterValues.categories.length === 0) &&
      (!initialFilterValues.integration_type ||
        initialFilterValues.integration_type.length === 0) &&
      (!initialFilterValues.mcp_config_ids || initialFilterValues.mcp_config_ids.length === 0)
    )
  }, [initialFilterValues])

  const renderCustomFilter = useCallback(
    (definition: FilterDefinition, value: unknown, onChange: (value: any) => void) => {
      if (definition.name === CREATED_BY) {
        return (
          <UserFilter
            definition={definition}
            value={value as string}
            onChange={onChange}
            isChecked={isCreatedByMeChecked}
            setIsChecked={setIsCreatedByMeChecked}
          />
        )
      }
      return null
    },
    [isCreatedByMeChecked]
  )

  return (
    <Filters
      key={filtersFormKey}
      areFiltersEmpty={areFiltersEmpty}
      searchKey="name"
      searchValue={initialFilterValues.name}
      searchPlaceholder="Search"
      onApply={handleApply}
      filterDefinitions={filterDefinitions}
      renderCustomFilter={renderCustomFilter}
    />
  )
}

export default WorkflowsFilters
