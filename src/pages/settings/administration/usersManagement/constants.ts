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

import { ProjectRoleBE } from '@/types/entity/project'
import { FilterOption } from '@/types/filters'

export type PlatformRole = 'user' | 'platform_admin' | 'admin' | 'auditor'

export interface UsersManagementFilters {
  search: string
  projects: string[]
  budgets: string[]
  platform_role?: PlatformRole | null
  is_active: boolean | null
}

export const FILTER_INITIAL_STATE: UsersManagementFilters = {
  search: '',
  projects: [],
  budgets: [],
  platform_role: null,
  is_active: null,
}

export const MAX_DISPLAYED_PROJECTS = 3

export const PLATFORM_ROLE_OPTIONS: FilterOption[] = [
  { label: 'All', value: 'all' },
  { label: 'User', value: ProjectRoleBE.USER },
  { label: 'Project Admin', value: ProjectRoleBE.PLATFORM_ADMIN },
  { label: 'Super Admin', value: ProjectRoleBE.SUPER_ADMIN },
  { label: 'Auditor', value: 'auditor' },
]

export const STATUS_OPTIONS: FilterOption[] = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'true' },
  { label: 'Deactivated', value: 'false' },
]
