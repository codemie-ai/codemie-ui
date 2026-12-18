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

import { mergeRetainedOptions } from '../retainedSelection'

type Item = { id: string; name: string }
const keyOf = (i: Item) => i.id

describe('mergeRetainedOptions', () => {
  it('appends value entries missing from options', () => {
    const options = [{ id: 'a', name: 'A' }]
    const value = [
      { id: 'a', name: 'A' },
      { id: 'z', name: 'Z' },
    ]
    expect(mergeRetainedOptions(options, value, keyOf)).toEqual([
      { id: 'a', name: 'A' },
      { id: 'z', name: 'Z' },
    ])
  })

  it('does not duplicate entries', () => {
    const value = [
      { id: 'z', name: 'Z' },
      { id: 'z', name: 'Z' },
    ]
    expect(mergeRetainedOptions([], value, keyOf)).toHaveLength(1)
  })

  it('returns options unchanged when nothing is missing', () => {
    const options = [{ id: 'a', name: 'A' }]
    expect(mergeRetainedOptions(options, [{ id: 'a', name: 'A' }], keyOf)).toBe(options)
  })
})
