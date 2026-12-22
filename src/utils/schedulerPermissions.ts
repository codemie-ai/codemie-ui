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
import { User } from '@/types/entity/user'
import { IntegrationScope, IntegrationScopeValue } from '@/utils/integrationScope'
import { isUserProjectAdmin } from '@/utils/user'

interface SchedulerRowScope {
  scope: IntegrationScopeValue
  project: { name: string }
}

/**
 * Whether the user may edit or delete a scheduler row. Rows in the user's own list are always
 * manageable; a project row needs platform admin, maintainer or admin of that project.
 */
export const canManageSchedulerRow = (row: SchedulerRowScope, user: User | null): boolean =>
  row.scope !== IntegrationScope.PROJECT ||
  !!user?.isMaintainer ||
  isUserProjectAdmin(user, row.project.name)
