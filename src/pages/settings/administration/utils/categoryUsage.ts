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

export interface CategoryUsageCounts {
  projectAssistants: number
  marketplaceAssistants: number
  projectWorkflows: number
  marketplaceWorkflows: number
  projectHostedApps: number
  marketplaceHostedApps: number
}

export interface CategoryUsage {
  /** True only when the API returned all six counts. */
  available: boolean
  /** Sum of all six counts; a missing count contributes 0. */
  total: number
  counts: CategoryUsageCounts
}

export const getCategoryUsage = (category: Category): CategoryUsage => {
  const counts: CategoryUsageCounts = {
    projectAssistants: category.projectAssistantCount ?? 0,
    marketplaceAssistants: category.marketplaceAssistantCount ?? 0,
    projectWorkflows: category.projectWorkflowCount ?? 0,
    marketplaceWorkflows: category.marketplaceWorkflowCount ?? 0,
    projectHostedApps: category.projectHostedAppCount ?? 0,
    marketplaceHostedApps: category.marketplaceHostedAppCount ?? 0,
  }

  const available = [
    category.projectAssistantCount,
    category.marketplaceAssistantCount,
    category.projectWorkflowCount,
    category.marketplaceWorkflowCount,
    category.projectHostedAppCount,
    category.marketplaceHostedAppCount,
  ].every((count) => typeof count === 'number')

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)

  return { available, total, counts }
}
