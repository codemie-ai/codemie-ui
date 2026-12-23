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
import { USER_TYPE_LABELS } from '@/constants/user'
import { FilterOption } from '@/types/filters'

import { PLATFORM_ROLE_OPTIONS, STATUS_OPTIONS, UsersManagementFilters } from '../constants'

type ExportFilters = UsersManagementFilters & {
  user_type?: string | null
  is_auditor?: boolean | null
}

const optionLabel = (options: FilterOption[], value: string) =>
  options.find((option) => String(option.value) === value)?.label ?? value

/**
 * One "Label: value" line per active filter. Mirrors the keys and precedence `userStore.getUsers`
 * sends: `is_auditor` wins, then `platform_role === 'auditor'`, then any other `platform_role`.
 */
export const describeFilters = (filters: ExportFilters): string[] => {
  const lines: string[] = []

  if (filters.search) lines.push(`Search: ${filters.search}`)
  if (filters.projects?.length) lines.push(`Projects: ${filters.projects.join(', ')}`)
  if (filters.budgets?.length) lines.push(`Budgets: ${filters.budgets.join(', ')}`)
  if (filters.user_type != null) {
    lines.push(`User type: ${USER_TYPE_LABELS[filters.user_type] ?? filters.user_type}`)
  }
  if (filters.is_auditor != null) {
    lines.push(filters.is_auditor ? 'Role: Auditor' : 'Role: Not an auditor')
  } else if (filters.platform_role != null) {
    lines.push(`Role: ${optionLabel(PLATFORM_ROLE_OPTIONS, filters.platform_role)}`)
  }
  if (filters.is_active != null) {
    lines.push(`Status: ${optionLabel(STATUS_OPTIONS, String(filters.is_active))}`)
  }

  return lines
}
