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

import { buildExportFileName } from '../exportFileName'

const NOW = new Date('2026-12-21T10:00:00Z')

describe('buildExportFileName', () => {
  it('uses the default name with the date for empty or blank input', () => {
    expect(buildExportFileName('', NOW)).toBe('users-export-2026-12-21.csv')
    expect(buildExportFileName('  ', NOW)).toBe('users-export-2026-12-21.csv')
  })

  it('adds .csv when missing', () => {
    expect(buildExportFileName('a', NOW)).toBe('a.csv')
  })

  it('keeps an existing .csv extension in any case', () => {
    expect(buildExportFileName('a.CSV', NOW)).toBe('a.CSV')
    expect(buildExportFileName('a.csv', NOW)).toBe('a.csv')
  })

  it('replaces path separators and illegal characters', () => {
    expect(buildExportFileName('a/b:c', NOW)).toBe('a_b_c.csv')
    expect(buildExportFileName('../x', NOW)).toBe('_x.csv')
  })
})
