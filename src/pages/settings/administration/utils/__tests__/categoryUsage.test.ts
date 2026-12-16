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

import { describe, it, expect } from 'vitest'

import { Category } from '@/types/entity/category'

import { getCategoryUsage } from '../categoryUsage'

const makeCategory = (overrides: Partial<Category> = {}): Category => ({
  id: 'cat-1',
  name: 'Category',
  projectAssistantCount: 0,
  marketplaceAssistantCount: 0,
  projectWorkflowCount: 0,
  marketplaceWorkflowCount: 0,
  projectHostedAppCount: 0,
  marketplaceHostedAppCount: 0,
  ...overrides,
})

describe('getCategoryUsage', () => {
  it('sums all six counts when every count is present', () => {
    const usage = getCategoryUsage(
      makeCategory({
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
      })
    )

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(21)
    expect(usage.counts).toEqual({
      projectAssistants: 1,
      marketplaceAssistants: 2,
      projectWorkflows: 3,
      marketplaceWorkflows: 4,
      projectHostedApps: 5,
      marketplaceHostedApps: 6,
    })
  })

  it('is available with a zero total when nothing uses the category', () => {
    const usage = getCategoryUsage(makeCategory())

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(0)
  })

  it('has a positive total for a workflow-only category', () => {
    const usage = getCategoryUsage(makeCategory({ marketplaceWorkflowCount: 2 }))

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(2)
  })

  it('has a positive total for a hosted-app-only category', () => {
    const usage = getCategoryUsage(makeCategory({ projectHostedAppCount: 1 }))

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(1)
  })

  it.each([
    'projectAssistantCount',
    'marketplaceAssistantCount',
    'projectWorkflowCount',
    'marketplaceWorkflowCount',
    'projectHostedAppCount',
    'marketplaceHostedAppCount',
  ] as const)('is unavailable when %s is missing', (field) => {
    const usage = getCategoryUsage(makeCategory({ [field]: undefined }))

    expect(usage.available).toBe(false)
  })
})
