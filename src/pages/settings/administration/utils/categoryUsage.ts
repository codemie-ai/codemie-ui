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

import { Category } from '@/types/entity/category'

import { USAGE_ENTITIES, USAGE_SCOPES, UsageEntityId, UsageScope } from './usageEntities'

export type CategoryUsageCounts = Record<UsageEntityId, Record<UsageScope, number>>

export interface CategoryUsage {
  /** True only when the API returned every count of every entity. */
  available: boolean
  /** Sum of all counts; a missing count contributes 0. */
  total: number
  counts: CategoryUsageCounts
}

export const getCategoryUsage = (category: Category): CategoryUsage => {
  let available = true
  let total = 0
  const counts = {} as CategoryUsageCounts

  USAGE_ENTITIES.forEach(({ id, countKeys }) => {
    counts[id] = { project: 0, marketplace: 0 }
    USAGE_SCOPES.forEach((scope) => {
      const count = category[countKeys[scope]]
      if (typeof count === 'number') {
        counts[id][scope] = count
        total += count
      } else {
        available = false
      }
    })
  })

  return { available, total, counts }
}
