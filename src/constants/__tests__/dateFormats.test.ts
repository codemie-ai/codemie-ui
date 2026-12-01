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
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_FORMAT_ID,
  getDateFormatExample,
} from '@/constants/dateFormats'

describe('dateFormats catalogue', () => {
  it('has seven options with unique ids', () => {
    expect(DATE_FORMAT_OPTIONS).toHaveLength(7)
    expect(new Set(DATE_FORMAT_OPTIONS.map((o) => o.id)).size).toBe(7)
  })

  it('defaults to MM/DD/YYYY, HH:mm', () => {
    const def = DATE_FORMAT_OPTIONS.find((o) => o.id === DEFAULT_DATE_FORMAT_ID)
    expect(def?.label).toBe('MM/DD/YYYY, HH:mm')
  })

  it.each([
    ['mdy-slash', '06/17/2026, 18:25'],
    ['dmy-slash', '17/06/2026, 18:25'],
    ['dmy-dot', '17.06.2026, 18:25'],
    ['ymd-dash', '2026-06-17, 18:25'],
    ['mon-dd-yyyy', 'Jun 17, 2026, 18:25'],
    ['dd-mon-yyyy', '17 Jun 2026, 18:25'],
    ['mdy-slash-12h', '06/17/2026, 6:25 PM'],
  ])('formats the example for %s', (id, expected) => {
    const option = DATE_FORMAT_OPTIONS.find((o) => o.id === id)!
    expect(getDateFormatExample(option)).toBe(expected)
  })

  it('marks only the 12h option as a 12-hour clock', () => {
    expect(DATE_FORMAT_OPTIONS.filter((o) => o.clock === '12').map((o) => o.id)).toEqual([
      'mdy-slash-12h',
    ])
  })
})
