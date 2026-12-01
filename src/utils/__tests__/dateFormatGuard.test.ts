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

// Files that may touch raw date formatting APIs. Everything else must go through
// formatWithPreference / formatDate / formatDateTime / formatScheduleDate in utils/helpers.ts.
const ALLOW_LIST = [
  'src/utils/helpers.ts', // the formatting core
  'src/constants/dateFormats.ts', // the catalogue of selectable formats
  'src/utils/timezone.ts', // zone resolution and zone listing
  'src/pages/analytics/components/widgets/BarChartWidget.tsx', // chart axis labels, unchanged by design
  'src/pages/analytics/components/widgets/StackedBarChartWidget.tsx', // chart axis labels, unchanged by design
]

// `\bDateTimeFormat\b` targets Intl.DateTimeFormat without matching component names such as DateTimeFormatCard.
// `DateTime.(DATE|DATETIME|TIME)_` targets the Luxon preset constants (DATE_SHORT, DATETIME_MED, TIME_SIMPLE, ...).
// Date#toLocaleString is not matched: it is textually identical to Number#toLocaleString, which the codebase
// uses widely for counts and currency, so any pattern for it would flag number formatting.
const RAW_DATE_API =
  /toLocaleDateString|toLocaleTimeString|\bDateTimeFormat\b|\.toFormat\(|timeZoneName|DateTime\.(DATE|DATETIME|TIME)_/

const isTestFile = (path: string) =>
  /(^|\/)__tests__\//.test(path) ||
  /\.(test|spec)\.[jt]sx?$/.test(path) ||
  /(^|\/)setupTests[^/]*$/.test(path)

describe('date formatting guard', () => {
  it.each([
    'date.toLocaleDateString()',
    'date.toLocaleTimeString()',
    'new Intl.DateTimeFormat("en")',
    'dt.toFormat("yyyy")',
    '{ timeZoneName: "short" }',
    'dt.toLocaleString(DateTime.DATE_SHORT)',
    'dt.toLocaleString(DateTime.DATETIME_MED)',
    'dt.toLocaleString(DateTime.TIME_SIMPLE)',
  ])('matches %s', (source) => {
    expect(RAW_DATE_API.test(source)).toBe(true)
  })

  it.each([
    "count.toLocaleString('en-US', { minimumFractionDigits: 2 })",
    'tokens.toLocaleString()',
    '<DateTimeFormatCard />',
  ])('does not match %s', (source) => {
    expect(RAW_DATE_API.test(source)).toBe(false)
  })

  it('keeps raw date formatting APIs inside the allow-list', () => {
    const sources = import.meta.glob('/src/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>

    const offenders = Object.entries(sources)
      .map(([path, text]) => [path.replace(/^\//, ''), text] as const)
      .filter(([path]) => !isTestFile(path))
      .filter(([path]) => !ALLOW_LIST.includes(path))
      .filter(([, text]) => RAW_DATE_API.test(text))
      .map(([path]) => path)

    expect(
      offenders,
      `Raw date formatting found outside the allow-list. Use formatWithPreference or the helpers in utils/helpers.ts:\n${offenders.join(
        '\n'
      )}`
    ).toEqual([])
  })
})
