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

import { FILTER_INITIAL_STATE } from '../../constants'
import { describeFilters } from '../describeFilters'

describe('describeFilters', () => {
  it('returns nothing for the initial state', () => {
    expect(describeFilters({ ...FILTER_INITIAL_STATE })).toEqual([])
  })

  it('describes the search text', () => {
    const lines = describeFilters({ ...FILTER_INITIAL_STATE, search: 'bob' })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('bob')
  })

  it('lists every project', () => {
    const lines = describeFilters({ ...FILTER_INITIAL_STATE, projects: ['p1', 'p2'] })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('p1')
    expect(lines[0]).toContain('p2')
  })

  it('describes budgets only when some are chosen', () => {
    expect(describeFilters({ ...FILTER_INITIAL_STATE, budgets: ['b1'] })).toHaveLength(1)
    expect(describeFilters({ ...FILTER_INITIAL_STATE, budgets: [] })).toEqual([])
  })

  it('uses the user type label', () => {
    const lines = describeFilters({ ...FILTER_INITIAL_STATE, user_type: 'external' })
    expect(lines).toEqual(['User type: External User'])
  })

  it('treats platform_role auditor like is_auditor', () => {
    const viaRole = describeFilters({ ...FILTER_INITIAL_STATE, platform_role: 'auditor' })
    const viaFlag = describeFilters({ ...FILTER_INITIAL_STATE, is_auditor: true })
    expect(viaRole).toEqual(['Role: Auditor'])
    expect(viaFlag).toEqual(viaRole)
  })

  it('shows one auditor line when both are set', () => {
    const lines = describeFilters({
      ...FILTER_INITIAL_STATE,
      platform_role: 'auditor',
      is_auditor: true,
    })
    expect(lines).toEqual(['Role: Auditor'])
  })

  it('lets is_auditor win over another platform role', () => {
    const lines = describeFilters({
      ...FILTER_INITIAL_STATE,
      platform_role: 'user',
      is_auditor: true,
    })
    expect(lines).toEqual(['Role: Auditor'])
  })

  it('describes another platform role from the filter options', () => {
    expect(describeFilters({ ...FILTER_INITIAL_STATE, platform_role: 'user' })).toEqual([
      'Role: User',
    ])
  })

  it('describes the active status', () => {
    expect(describeFilters({ ...FILTER_INITIAL_STATE, is_active: false })).toEqual([
      'Status: Deactivated',
    ])
    expect(describeFilters({ ...FILTER_INITIAL_STATE, is_active: true })).toEqual([
      'Status: Active',
    ])
  })
})
