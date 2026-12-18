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

import { CREATOR_EMPTY_DISPLAY, formatCreatorDisplay, resolveCreatorName } from '../creatorDisplay'

describe('resolveCreatorName', () => {
  it.each([[undefined], [null], [''], ['   ']])('returns null for %p', (v) => {
    expect(resolveCreatorName(v)).toBeNull()
  })

  it.each([[42], [{ first: 'Jane' }]])('returns null for a non-string name %p', (v) => {
    expect(resolveCreatorName(v as unknown as string)).toBeNull()
  })

  it('trims a padded name', () => {
    expect(resolveCreatorName('  Jane Doe  ')).toBe('Jane Doe')
  })
})

describe('CREATOR_EMPTY_DISPLAY', () => {
  it('is the em dash placeholder', () => {
    expect(CREATOR_EMPTY_DISPLAY).toBe('—')
  })
})

describe('formatCreatorDisplay', () => {
  it.each([[undefined], [null], [''], ['   ']])('returns the em dash for %p', (v) => {
    expect(formatCreatorDisplay(v)).toBe('—')
  })

  it('returns the em dash for a non-string name', () => {
    expect(formatCreatorDisplay(42 as unknown as string)).toBe('—')
  })

  it('returns the trimmed name for a padded name', () => {
    expect(formatCreatorDisplay('  Jane Doe  ')).toBe('Jane Doe')
  })
})
