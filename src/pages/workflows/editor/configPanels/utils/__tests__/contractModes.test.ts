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

import { hasRuntimeContractCheck, isSchemaOutputContract } from '../contractModes'

const SCHEMA = '{"type":"object","properties":{"b":{"type":"number"}}}'

describe('isSchemaOutputContract', () => {
  it.each([
    ['a JSON schema text', SCHEMA],
    ['a parsed JSON schema (transform state-level output_schema)', JSON.parse(SCHEMA)],
    ['a schema whose type is not object', '{"type":"string","properties":{}}'],
  ])('accepts %s', (_name, value) => {
    expect(isSchemaOutputContract(value)).toBe(true)
  })

  it.each([
    ['an empty value', ''],
    ['a blank value', '   '],
    ['undefined', undefined],
    ['an example', '{"b":1}'],
    ['a list', '[{"b":1}]'],
    ['an array root schema', '{"type":"array","items":{"type":"object","properties":{}}}'],
    ['unparseable text', '{"type":"object",'],
    ['a schema without properties', '{"type":"object"}'],
    ['a type that is not a string', '{"type":["object"],"properties":{}}'],
    ['properties that are not an object', '{"type":"object","properties":[]}'],
  ])('rejects %s', (_name, value) => {
    expect(isSchemaOutputContract(value)).toBe(false)
  })
})

describe('hasRuntimeContractCheck', () => {
  it('is true with an input contract and no output contract', () => {
    expect(hasRuntimeContractCheck('{"type":"object","properties":{}}', '')).toBe(true)
  })

  it('is true with only a JSON schema output contract', () => {
    expect(hasRuntimeContractCheck('', SCHEMA)).toBe(true)
  })

  it('is false with only an example output contract', () => {
    expect(hasRuntimeContractCheck('  ', '{"b":1}')).toBe(false)
  })
})
