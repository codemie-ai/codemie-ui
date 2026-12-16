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

import { execState } from './factories'
import { groupIterationStates } from '../groupIterationStates'

describe('groupIterationStates', () => {
  it.each(['RECOVERING', 'NEEDS_TRIAGE'] as const)(
    'treats a %s child as active and preserves failure priority',
    (status) => {
      const child = execState({ resolvedId: 'child', name: 'child', status })
      const config = [{ id: 'child', next: { meta_iter_state_id: 'iterator' } }]
      expect(groupIterationStates([child], config)[0].status).toBe(status)
      expect(
        groupIterationStates([child, { ...child, id: 'failed', status: 'Failed' }], config)[0]
          .status
      ).toBe('Failed')
    }
  )
  it.each([
    [['NEEDS_TRIAGE', 'RECOVERING', 'In Progress'], 'NEEDS_TRIAGE'],
    [['RECOVERING', 'In Progress'], 'RECOVERING'],
    [['Failed', 'NEEDS_TRIAGE'], 'Failed'],
    [['Aborted', 'NEEDS_TRIAGE'], 'Aborted'],
    [['Interrupted', 'RECOVERING'], 'Interrupted'],
    [['Succeeded', 'Succeeded'], 'Succeeded'],
    [['Succeeded', 'Not Started'], 'Not Started'],
  ] as const)('aggregates %s as %s', (statuses, expected) => {
    const states = statuses.map((status, index) =>
      execState({ resolvedId: 'child', name: 'child', id: String(index), status })
    )
    expect(
      groupIterationStates(states, [{ id: 'child', next: { meta_iter_state_id: 'iterator' } }])[0]
        .status
    ).toBe(expected)
  })
})
