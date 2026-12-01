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

import { RuntimeProvenance } from '@/types/entity/workflow'

import { provenanceText } from '../provenanceText'

const prov = (p: Partial<RuntimeProvenance>): RuntimeProvenance => ({
  available: true,
  producers: [],
  overwrittenBy: null,
  removedBy: null,
  ...p,
})

const flat = (p: RuntimeProvenance) =>
  provenanceText(p)
    .segments.map((s) => ('node' in s ? s.node : s.text))
    .join('')

describe('provenanceText', () => {
  it('produced by A, removed by B', () => {
    expect(flat(prov({ producers: ['A'], removedBy: 'B' }))).toBe('Produced by A, removed by B')
  })

  it('removed by B without producer', () => {
    expect(flat(prov({ removedBy: 'B' }))).toBe('Removed by B')
  })

  it('expected from producers', () => {
    expect(flat(prov({ producers: ['A', 'B'] }))).toBe('Expected from A, B')
  })

  it('no producer and no sources checked', () => {
    expect(flat(prov({}))).toBe('No known producer')
  })

  it('no producer lists the sources checked, which may include nodes whose output is unknown', () => {
    const text = provenanceText(prov({ sourcesChecked: ['A', 'initial_input'] }))
    expect(text.kind).toBe('none')
    expect(text.segments.map((s) => ('node' in s ? s.node : s.text)).join('')).toBe(
      'No known producer. Sources checked: A, initial_input'
    )
    expect(text.segments.filter((s) => 'node' in s)).toEqual([
      { node: 'A' },
      { node: 'initial_input' },
    ])
  })

  it('full entry without producer, even when unavailable, is not reported as unavailable', () => {
    expect(flat(prov({ available: false, sourcesChecked: [] }))).toBe('No known producer')
  })

  it('unavailable', () => {
    expect(flat(prov({ available: false }))).toBe('Producer: not available for this run')
    expect(provenanceText(prov({ available: false })).kind).toBe('unavailable')
  })
})
