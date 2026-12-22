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

import React, { useCallback, useMemo } from 'react'

import Filters from '@/components/Filters'
import {
  SchedulerFilterOptions,
  SchedulerLastRunStatus,
  SchedulerResourceType,
  SchedulerStatus,
} from '@/store/schedulers'
import { FilterDefinition, FilterDefinitionType, FilterOption } from '@/types/filters'
import {
  IntegrationScope,
  SCOPE_ALL,
  SCOPE_LABEL,
  ScopeFilterValue,
} from '@/utils/integrationScope'

export interface SchedulerFilterValues {
  search?: string
  resourceType?: SchedulerResourceType | ''
  projectId?: string[]
  resourceId?: string[]
  status?: SchedulerStatus | ''
  lastRunStatus?: SchedulerLastRunStatus | ''
  scope?: ScopeFilterValue
}

interface Props {
  filterOptions: SchedulerFilterOptions
  values: SchedulerFilterValues
  onApply: (values: SchedulerFilterValues) => void
  /** The Scope control is offered only to people who can use project scope. */
  scopeVisible?: boolean
}

// Enables the dropdown search box; the options are filtered locally.
const noopFilter = () => {}

const ALL_OPTION: FilterOption = { label: 'All', value: '' }

const SCOPE_OPTIONS: FilterOption[] = [
  { label: 'All', value: SCOPE_ALL },
  { label: SCOPE_LABEL[IntegrationScope.USER], value: IntegrationScope.USER },
  { label: SCOPE_LABEL[IntegrationScope.PROJECT], value: IntegrationScope.PROJECT },
]

const RESOURCE_TYPE_OPTIONS: FilterOption[] = [
  ALL_OPTION,
  { label: 'Assistant', value: 'Assistant' },
  { label: 'Workflow', value: 'Workflow' },
  { label: 'Datasource', value: 'Datasource' },
]

const STATUS_OPTIONS: FilterOption[] = [
  ALL_OPTION,
  { label: 'Enabled', value: 'enabled' },
  { label: 'Disabled', value: 'disabled' },
]

const LAST_RUN_STATUS_OPTIONS: FilterOption[] = [
  ALL_OPTION,
  { label: 'Completed', value: 'completed' },
  { label: 'Failed', value: 'failed' },
  { label: 'Running', value: 'running' },
  { label: 'Never run', value: 'never' },
]

const SchedulerFilters: React.FC<Props> = ({
  filterOptions,
  values,
  onApply,
  scopeVisible = false,
}) => {
  const resourceOptions: FilterOption[] = useMemo(
    () => filterOptions.resources.map((r) => ({ label: r.name || r.id, value: r.id })),
    [filterOptions.resources]
  )

  const projectOptions: FilterOption[] = useMemo(
    () => filterOptions.projects.map((p) => ({ label: p.name, value: p.name })),
    [filterOptions.projects]
  )

  const filterDefinitions: FilterDefinition[] = useMemo(
    () => [
      ...(scopeVisible
        ? [
            {
              name: 'scope',
              label: 'Scope',
              type: FilterDefinitionType.RadioGroup,
              options: SCOPE_OPTIONS,
              value: values.scope ?? SCOPE_ALL,
            },
          ]
        : []),
      {
        name: 'resourceType',
        label: 'Resource Type',
        type: FilterDefinitionType.RadioGroup,
        options: RESOURCE_TYPE_OPTIONS,
        value: values.resourceType ?? '',
      },
      {
        name: 'projectId',
        label: 'Project',
        type: FilterDefinitionType.Multiselect,
        options: projectOptions,
        config: { onFilter: noopFilter, filterPlaceholder: 'Search projects' },
        value: values.projectId ?? [],
      },
      {
        name: 'resourceId',
        label: 'Resource',
        type: FilterDefinitionType.Multiselect,
        options: resourceOptions,
        value: values.resourceId ?? [],
      },
      {
        name: 'status',
        label: 'Status',
        type: FilterDefinitionType.RadioGroup,
        options: STATUS_OPTIONS,
        value: values.status ?? '',
      },
      {
        name: 'lastRunStatus',
        label: 'Last Run Status',
        type: FilterDefinitionType.RadioGroup,
        options: LAST_RUN_STATUS_OPTIONS,
        value: values.lastRunStatus ?? '',
      },
    ],
    [projectOptions, resourceOptions, values, scopeVisible]
  )

  const areFiltersEmpty = useMemo(
    () =>
      !values.search &&
      !values.resourceType &&
      !values.projectId?.length &&
      !values.resourceId?.length &&
      !values.status &&
      !values.lastRunStatus &&
      (!scopeVisible || !values.scope || values.scope === SCOPE_ALL),
    [values, scopeVisible]
  )

  const handleApply = useCallback(
    (raw: Record<string, unknown>) => {
      onApply({
        search: (raw.search as string) || undefined,
        resourceType: (raw.resourceType as SchedulerResourceType) || undefined,
        projectId: raw.projectId as string[] | undefined,
        resourceId: raw.resourceId as string[] | undefined,
        status: (raw.status as SchedulerStatus) || undefined,
        lastRunStatus: (raw.lastRunStatus as SchedulerLastRunStatus) || undefined,
        ...(scopeVisible ? { scope: (raw.scope as ScopeFilterValue) || SCOPE_ALL } : {}),
      })
    },
    [onApply, scopeVisible]
  )

  return (
    <Filters
      filterDefinitions={filterDefinitions}
      searchKey="search"
      searchPlaceholder="Search schedulers"
      searchValue={values.search ?? ''}
      areFiltersEmpty={areFiltersEmpty}
      onApply={handleApply}
      refreshOnValuesUpdate
    />
  )
}

export default SchedulerFilters
