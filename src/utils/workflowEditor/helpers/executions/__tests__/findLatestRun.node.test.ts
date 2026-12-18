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

import type { ExtendedWorkflowExecutionState } from '@/types/entity/workflow'

import { findLatestRun } from '../findLatestRun'

const state = (o: Partial<ExtendedWorkflowExecutionState>): ExtendedWorkflowExecutionState =>
  ({
    id: 'r',
    name: 'n',
    state_id: 'n',
    resolvedId: 'n',
    started_at: null,
    ...o,
  } as ExtendedWorkflowExecutionState)

describe('findLatestRun', () => {
  it('returns null for an unknown name', () => {
    expect(findLatestRun('nope', [state({})])).toBeNull()
  })

  it('returns the latest run of a node id', () => {
    const states = [
      state({ id: 'a', started_at: '2026-01-01T00:00:00Z' }),
      state({ id: 'b', started_at: '2026-01-02T00:00:00Z' }),
    ]
    expect(findLatestRun('n', states)).toBe('b')
  })

  it('falls back to array order without timestamps', () => {
    expect(findLatestRun('n', [state({ id: 'a' }), state({ id: 'b' })])).toBe('b')
  })

  it('prefers an id match over a same-named iteration child', () => {
    const states = [
      state({ id: 'x', name: 'loop 1 of 2', resolvedId: 'child', state_id: 'child' }),
      state({ id: 'y', name: 'loop', resolvedId: 'loop', state_id: 'loop' }),
    ]
    expect(findLatestRun('loop', states)).toBe('y')
  })

  it('matches by name when no id matches, including iteration names', () => {
    const states = [state({ id: 'x', name: 'step 1 of 2', resolvedId: 'k', state_id: 'k' })]
    expect(findLatestRun('step', states)).toBe('x')
    expect(findLatestRun('step 1 of 2', states)).toBe('x')
  })
})
