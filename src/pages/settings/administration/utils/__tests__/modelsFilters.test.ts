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

import { AdminModel } from '@/types/entity/adminModel'

import { MODELS_FILTERS_INITIAL_STATE, filterAdminModels, paginateModels } from '../modelsFilters'

const makeModels = (count: number): AdminModel[] =>
  Array.from({ length: count }, (_, i) => ({
    modelType: 'chat',
    base_name: `m-${i}`,
    label: `Model ${i}`,
    enabled: true,
    status: 'enabled',
  }))

describe('paginateModels', () => {
  it('splits models into pages without losing or repeating any', () => {
    const models = makeModels(25)
    const pages = [0, 1, 2].map((p) => paginateModels(models, p, 10))
    expect(pages.map((p) => p.items.length)).toEqual([10, 10, 5])
    expect(pages.every((p) => p.totalPages === 3)).toBe(true)
    expect(pages.flatMap((p) => p.items)).toEqual(models)
  })

  it('clamps an out-of-range page to the last page', () => {
    const result = paginateModels(makeModels(25), 7, 10)
    expect(result.page).toBe(2)
    expect(result.items).toHaveLength(5)
  })

  it('clamps a negative page to the first page', () => {
    expect(paginateModels(makeModels(25), -1, 10).page).toBe(0)
  })

  it('returns a single empty page for an empty list', () => {
    expect(paginateModels([], 0, 10)).toEqual({ items: [], page: 0, totalPages: 1 })
  })
})

describe('filterAdminModels by retired status', () => {
  it('returns only retired rows when filtering by Retired', () => {
    const models = [
      ...makeModels(2),
      { ...makeModels(1)[0], base_name: 'old', status: 'retired' as const },
    ]
    const result = filterAdminModels(models, {
      ...MODELS_FILTERS_INITIAL_STATE,
      statuses: ['retired'],
    })
    expect(result.map((m) => m.base_name)).toEqual(['old'])
  })
})
