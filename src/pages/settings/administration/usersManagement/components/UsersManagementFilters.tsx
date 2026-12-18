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

import React, { FC, useState, useCallback, useMemo } from 'react'

import CrossIcon from '@/assets/icons/cross.svg?react'
import SearchIcon from '@/assets/icons/search.svg?react'
import BudgetSelector from '@/components/BudgetSelector'
import Button from '@/components/Button'
import Input from '@/components/form/Input/Input'
import Select from '@/components/form/Select/Select'
import ProjectSelector from '@/components/ProjectSelector/ProjectSelector'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useBudgetManagementEnabled } from '@/hooks/useFeatureFlags'
import {
  FILTER_INITIAL_STATE,
  UsersManagementFilters as IUsersManagementFilters,
} from '@/pages/settings/administration/usersManagement/constants'
import { ProjectRoleBE } from '@/types/entity/project'
import { FilterOption } from '@/types/filters'
import { checkEmptyFilters } from '@/utils/filters'

const PLATFORM_ROLE_OPTIONS: FilterOption[] = [
  { label: 'All', value: 'all' },
  { label: 'User', value: ProjectRoleBE.USER },
  { label: 'Project Admin', value: ProjectRoleBE.PLATFORM_ADMIN },
  { label: 'Super Admin', value: ProjectRoleBE.SUPER_ADMIN },
  { label: 'Auditor', value: 'auditor' },
]

const STATUS_OPTIONS: FilterOption[] = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'true' },
  { label: 'Deactivated', value: 'false' },
]

const statusToSelectValue = (isActive: boolean | null | undefined) =>
  isActive == null ? 'all' : String(isActive)

interface UsersManagementFiltersProps {
  onFilterChange: (filters: IUsersManagementFilters) => void
  filters: IUsersManagementFilters
  hasSelection?: boolean
  canManageBudgets?: boolean
}

const UsersManagementFilters: FC<UsersManagementFiltersProps> = ({
  onFilterChange,
  filters,
  hasSelection,
  canManageBudgets = false,
}) => {
  const [isBudgetManagementEnabled] = useBudgetManagementEnabled()
  const [localFilters, setLocalFilters] = useState(filters)

  const areFiltersEmpty = useMemo(() => {
    return checkEmptyFilters(filters)
  }, [filters])

  const applyFilters = useCallback(() => {
    onFilterChange(localFilters)
  }, [localFilters, onFilterChange])

  useDebouncedApply(localFilters.search, 500, applyFilters)

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalFilters({ ...localFilters, search: e.target.value })
  }

  const handleProjectsChange = (value: string | string[]) => {
    const projects = Array.isArray(value) ? value : [value]
    const newFilters = { ...localFilters, projects }
    setLocalFilters(newFilters)
    onFilterChange(newFilters)
  }

  const handleBudgetsChange = (value: string | string[]) => {
    const budgets = Array.isArray(value) ? value : [value]
    const newFilters = { ...localFilters, budgets }
    setLocalFilters(newFilters)
    onFilterChange(newFilters)
  }

  const handlePlatformRoleChange = (e: any) => {
    const newFilters = { ...localFilters, platform_role: e.value === 'all' ? null : e.value }
    setLocalFilters(newFilters)
    onFilterChange(newFilters)
  }

  const handleStatusChange = (e: any) => {
    const is_active = e.value === 'all' ? null : e.value === 'true'
    const newFilters = { ...localFilters, is_active }
    setLocalFilters(newFilters)
    onFilterChange(newFilters)
  }

  const handleClearFilters = () => {
    setLocalFilters(FILTER_INITIAL_STATE)
    onFilterChange(FILTER_INITIAL_STATE)
  }

  return (
    <div className="flex flex-wrap min-w-0 gap-4 max-lg:grid max-lg:grid-cols-2 max-lg:w-full">
      <div className="w-48 max-lg:w-auto">
        <Input
          label="Search"
          placeholder="Search"
          value={localFilters.search}
          onChange={handleSearchChange}
          leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
          className="w-full"
        />
      </div>

      <div className="w-48 max-lg:w-auto">
        <ProjectSelector
          label="Project"
          fullWidth
          multiple
          value={localFilters.projects ?? []}
          onChange={handleProjectsChange}
          size="small"
          panelSize="md"
        />
      </div>

      {isBudgetManagementEnabled && canManageBudgets && (
        <div className="w-48 max-lg:w-auto">
          <BudgetSelector
            label="Budget"
            fullWidth
            multiple
            value={localFilters.budgets ?? []}
            onChange={handleBudgetsChange}
            size="small"
            panelSize="md"
          />
        </div>
      )}

      <div className="w-36 max-lg:w-auto">
        <Select
          label="Platform Role"
          placeholder="Platform Role"
          options={PLATFORM_ROLE_OPTIONS}
          value={localFilters.platform_role ?? 'all'}
          onChange={handlePlatformRoleChange}
        />
      </div>

      <div className="w-36 max-lg:w-auto">
        <Select
          label="Status"
          placeholder="Status"
          options={STATUS_OPTIONS}
          value={statusToSelectValue(localFilters.is_active)}
          onChange={handleStatusChange}
        />
      </div>

      {!areFiltersEmpty && (
        <div className="flex items-end">
          <Button onClick={handleClearFilters} variant="tertiary" className="gap-[5px] h-8">
            <CrossIcon className="w-3.5 h-3.5" /> {!hasSelection && 'Clear All'}
          </Button>
        </div>
      )}
    </div>
  )
}

export default UsersManagementFilters
