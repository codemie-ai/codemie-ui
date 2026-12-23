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

import { EnrichmentUser } from '@/store/cohorts'
import { toEnrichmentUserRow } from '../components/enrichmentUserColumns'

const user = (overrides: Partial<EnrichmentUser>): EnrichmentUser => ({
  email: 'ann@example.com',
  name: null,
  first_name: null,
  last_name: null,
  country: null,
  job_title: null,
  primary_skill: null,
  job_title_group: null,
  ...overrides,
})

describe('toEnrichmentUserRow', () => {
  it('joins the Enrichment first and last name', () => {
    expect(
      toEnrichmentUserRow(user({ first_name: 'Ann', last_name: 'Lee', name: 'ann' })).name
    ).toBe('Ann Lee')
  })

  it('falls back to the platform display name when Enrichment has no name', () => {
    expect(toEnrichmentUserRow(user({ name: 'Ann Lee' })).name).toBe('Ann Lee')
  })

  it('is empty when neither name is known', () => {
    expect(toEnrichmentUserRow(user({})).name).toBe('')
  })
})
