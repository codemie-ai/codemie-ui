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

import {
  InvalidJsonDraft,
  isStructuredValue,
  looksLikeStructuredText,
  parseStructuredJson,
  textMatchesValue,
} from '../structuredValue'

describe('isStructuredValue', () => {
  it.each([[[{ x: 'first' }]], [{}], [[]]])('is true for %j', (v) => {
    expect(isStructuredValue(v)).toBe(true)
  })

  it.each([['a'], [42], [null], [undefined], [new InvalidJsonDraft('{')]])(
    'is false for %j',
    (v) => {
      expect(isStructuredValue(v)).toBe(false)
    }
  )
})

describe('parseStructuredJson', () => {
  it('returns the parsed array', () => {
    expect(parseStructuredJson('[{"x":"first"}]')).toEqual([{ x: 'first' }])
  })

  it('returns a non-scalar marker for a syntax error', () => {
    const result = parseStructuredJson('{bad')
    expect(result).toBeInstanceOf(InvalidJsonDraft)
    expect((result as InvalidJsonDraft).raw).toBe('{bad')
    expect((result as InvalidJsonDraft).scalar).toBe(false)
  })

  it.each(['42', '"a"'])('returns a scalar marker for %s', (text) => {
    const result = parseStructuredJson(text)
    expect(result).toBeInstanceOf(InvalidJsonDraft)
    expect((result as InvalidJsonDraft).scalar).toBe(true)
  })
})

describe('textMatchesValue', () => {
  it('is true when the text parses deep-equal to the value', () => {
    expect(textMatchesValue('[ {"x": "first"} ]', [{ x: 'first' }])).toBe(true)
  })

  it('is true for a marker with the same raw text', () => {
    expect(textMatchesValue('{bad', new InvalidJsonDraft('{bad'))).toBe(true)
  })

  it('is false otherwise', () => {
    expect(textMatchesValue('[1]', [2])).toBe(false)
    expect(textMatchesValue('{bad', new InvalidJsonDraft('other'))).toBe(false)
    expect(textMatchesValue('{bad', [1])).toBe(false)
  })
})

describe('looksLikeStructuredText', () => {
  it.each(['[1]', '{"x": 42}', '  [', '\n{'])('is true for %j', (text) => {
    expect(looksLikeStructuredText(text)).toBe(true)
  })

  it.each(['', 'high', '42', 'a['])('is false for %j', (text) => {
    expect(looksLikeStructuredText(text)).toBe(false)
  })
})
