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

import type { ExtendedWorkflowExecutionState, RuntimeFinding } from '@/types/entity/workflow'

import { aggregateFindings } from '../aggregateFindings'

const state = (o: Partial<ExtendedWorkflowExecutionState>): ExtendedWorkflowExecutionState =>
  ({
    id: 'r1',
    name: 'node',
    state_id: 'node',
    resolvedId: 'node',
    ...o,
  } as ExtendedWorkflowExecutionState)

const finding = (o: Partial<RuntimeFinding>): RuntimeFinding => ({
  id: 'f',
  executionStateId: '',
  stateId: 'node',
  iterationKey: '',
  check: 'input',
  expected: '',
  actual: '',
  mode: 'warn',
  message: '',
  provenance: null,
  ...o,
})

describe('aggregateFindings', () => {
  it('returns empty aggregates for no findings', () => {
    const r = aggregateFindings([], [state({})])
    expect(r.total).toBe(0)
    expect(r.nodesWithFindings).toBe(0)
    expect(r.byNode.size).toBe(0)
  })

  it('joins by executionStateId and tracks strict', () => {
    const r = aggregateFindings(
      [finding({ executionStateId: 'r1' }), finding({ executionStateId: 'r1', mode: 'strict' })],
      [state({})]
    )
    expect(r.byStateRecord.get('r1')).toEqual({ count: 2, hasStrict: true })
    expect(r.byNode.get('node')).toEqual({ count: 2, hasStrict: true })
  })

  it('falls back to stateId plus iterationKey', () => {
    const states = [
      state({ id: 'a', name: 'node 1 of 2', iteration_number: 1 }),
      state({ id: 'b', name: 'node 2 of 2', iteration_number: 2 }),
    ]
    const r = aggregateFindings([finding({ iterationKey: 'node 2 of 2' })], states)
    expect(r.byStateRecord.get('b')).toEqual({ count: 1, hasStrict: false })
    expect(r.byStateRecord.has('a')).toBe(false)
  })

  it('counts a finding with no matching row in total and byNode only', () => {
    const r = aggregateFindings(
      [finding({ stateId: 'ghost', executionStateId: 'zzz' })],
      [state({})]
    )
    expect(r.total).toBe(1)
    expect(r.byNode.get('ghost')).toEqual({ count: 1, hasStrict: false })
    expect(r.byStateRecord.size).toBe(0)
    expect(r.nodesWithFindings).toBe(1)
  })

  it('sums a node run twice', () => {
    const states = [state({ id: 'a' }), state({ id: 'b' })]
    const r = aggregateFindings(
      [finding({ executionStateId: 'a' }), finding({ executionStateId: 'b', mode: 'strict' })],
      states
    )
    expect(r.byNode.get('node')).toEqual({ count: 2, hasStrict: true })
    expect(r.nodesWithFindings).toBe(1)
    expect(r.total).toBe(2)
  })
})
