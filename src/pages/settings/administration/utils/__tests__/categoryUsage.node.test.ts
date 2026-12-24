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

import { describe, expect, it } from 'vitest'

import { Category } from '@/types/entity/category'

import { getCategoryUsage } from '../categoryUsage'
import { joinUsageEntityNames, USAGE_ENTITIES } from '../usageEntities'

const makeCategory = (overrides: Partial<Category> = {}): Category => ({
  id: 'cat-1',
  name: 'Category',
  projectAssistantCount: 0,
  marketplaceAssistantCount: 0,
  projectWorkflowCount: 0,
  marketplaceWorkflowCount: 0,
  projectHostedAppCount: 0,
  marketplaceHostedAppCount: 0,
  projectSkillCount: 0,
  marketplaceSkillCount: 0,
  ...overrides,
})

const ALL_COUNT_FIELDS = [
  'projectAssistantCount',
  'marketplaceAssistantCount',
  'projectWorkflowCount',
  'marketplaceWorkflowCount',
  'projectHostedAppCount',
  'marketplaceHostedAppCount',
  'projectSkillCount',
  'marketplaceSkillCount',
] as const

describe('getCategoryUsage', () => {
  it('sums all eight counts when every count is present', () => {
    const usage = getCategoryUsage(
      makeCategory({
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
        projectSkillCount: 7,
        marketplaceSkillCount: 8,
      })
    )

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(36)
    expect(usage.counts).toEqual({
      assistants: { project: 1, marketplace: 2 },
      workflows: { project: 3, marketplace: 4 },
      hosted: { project: 5, marketplace: 6 },
      skills: { project: 7, marketplace: 8 },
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

  it('is available and used for a category only skills use', () => {
    const usage = getCategoryUsage(makeCategory({ projectSkillCount: 2 }))

    expect(usage.available).toBe(true)
    expect(usage.total).toBe(2)
    expect(usage.counts.skills).toEqual({ project: 2, marketplace: 0 })
  })

  it.each(ALL_COUNT_FIELDS)('is unavailable when %s is missing', (field) => {
    const usage = getCategoryUsage(makeCategory({ [field]: undefined }))

    expect(usage.available).toBe(false)
  })

  it.each(ALL_COUNT_FIELDS)('counts %s toward the total', (field) => {
    const usage = getCategoryUsage(makeCategory({ [field]: 3 }))

    expect(usage.total).toBe(3)
  })

  it('has a count key in the model for every field the usage table names', () => {
    const keys = USAGE_ENTITIES.flatMap(({ countKeys }) => Object.values(countKeys))

    expect([...keys].sort()).toEqual([...ALL_COUNT_FIELDS].sort())
  })
})

describe('joinUsageEntityNames', () => {
  it('lists every entity of the table, ending with the conjunction', () => {
    expect(joinUsageEntityNames('and')).toBe('assistants, workflows, hosted apps and skills')
    expect(joinUsageEntityNames('or')).toBe('assistants, workflows, hosted apps or skills')
  })
})
