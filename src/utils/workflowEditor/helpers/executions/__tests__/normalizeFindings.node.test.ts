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

import { normalizeFindings } from '../normalizeFindings'

const raw = {
  id: 'f1',
  execution_state_id: 'es1',
  state_id: 'node-a',
  iteration_key: 'x 1',
  check: 'input',
  field: 'name',
  expected: 'string',
  actual: 'missing',
  mode: 'strict',
  message: 'Missing name',
  provenance: null,
}

describe('normalizeFindings', () => {
  it.each([undefined, null, 'x', 5, {}, []])('returns empty result for %s', (input) => {
    expect(normalizeFindings(input)).toEqual({ findings: [], total: 0, dropped: 0 })
  })

  it('returns empty result when findings is not an array', () => {
    expect(normalizeFindings({ findings: 'nope', findings_total: 'a', dropped_count: {} })).toEqual(
      { findings: [], total: 0, dropped: 0 }
    )
  })

  it('maps snake_case fields and counts', () => {
    const result = normalizeFindings({ findings: [raw], findings_total: 150, dropped_count: 50 })
    expect(result).toEqual({
      findings: [
        {
          id: 'f1',
          executionStateId: 'es1',
          stateId: 'node-a',
          iterationKey: 'x 1',
          check: 'input',
          field: 'name',
          expected: 'string',
          actual: 'missing',
          mode: 'strict',
          message: 'Missing name',
          provenance: null,
        },
      ],
      total: 150,
      dropped: 50,
    })
  })

  it('reads dropped from dropped_count, not by subtraction', () => {
    const result = normalizeFindings({ findings: [raw], findings_total: 10, dropped_count: 0 })
    expect(result.dropped).toBe(0)
  })

  it('drops non-object entries', () => {
    const result = normalizeFindings({ findings: [null, 'x', 3, [], raw], findings_total: 1 })
    expect(result.findings).toHaveLength(1)
    expect(result.findings[0].id).toBe('f1')
  })

  it('treats null field as absent', () => {
    const [finding] = normalizeFindings({ findings: [{ ...raw, field: null }] }).findings
    expect(finding.field).toBeUndefined()
  })

  it('keeps bare provenance available:false', () => {
    const [finding] = normalizeFindings({
      findings: [{ ...raw, provenance: { available: false } }],
    }).findings
    expect(finding.provenance).toEqual({
      available: false,
      producers: [],
      overwrittenBy: null,
      removedBy: null,
      sourcesChecked: undefined,
    })
  })

  it('maps full provenance', () => {
    const [finding] = normalizeFindings({
      findings: [
        {
          ...raw,
          provenance: {
            available: true,
            producers: ['a', 5, 'b'],
            overwritten_by: 'c',
            removed_by: 'd',
            sources_checked: ['x', 7, 'initial_input'],
          },
        },
      ],
    }).findings
    expect(finding.provenance).toEqual({
      available: true,
      producers: ['a', 'b'],
      overwrittenBy: 'c',
      removedBy: 'd',
      sourcesChecked: ['x', 'initial_input'],
    })
  })
})
