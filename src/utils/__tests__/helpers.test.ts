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

import { DateTime, Settings } from 'luxon'
import { vi, describe, it, expect, afterAll, beforeEach, afterEach } from 'vitest'

import { DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'
import { setDateFormat } from '@/utils/dateFormatPreference'
import {
  getRootPath,
  formatScheduleDate,
  formatWithPreference,
  formatDateWithPattern,
  formatDate,
  formatDateTime,
  formatCompactCount,
  formatMetricCount,
  formatExactCount,
  getZoneAbbreviation,
  humanize,
} from '@/utils/helpers'

describe('test timezone', () => {
  it('runs in UTC so literal-time assertions are stable', () => {
    expect(new Date().getTimezoneOffset()).toBe(0)
    expect(DateTime.local().zoneName).toBe('UTC')
  })
})

describe('formatCompactCount', () => {
  it('formats large numbers using compact notation', () => {
    expect(formatCompactCount(12345)).toBe('12k')
    expect(formatCompactCount(67890)).toBe('68k')
    expect(formatCompactCount(1200000)).toBe('1.2m')
  })

  it('leaves small numbers unformatted', () => {
    expect(formatCompactCount(3)).toBe('3')
    expect(formatCompactCount(999)).toBe('999')
  })

  it('accepts numeric strings', () => {
    expect(formatCompactCount('54321')).toBe('54k')
  })

  it('defaults to 0 for null, undefined, and NaN input', () => {
    expect(formatCompactCount(null)).toBe('0')
    expect(formatCompactCount(undefined)).toBe('0')
    expect(formatCompactCount('not-a-number')).toBe('0')
  })
})

describe('formatMetricCount', () => {
  it('renders 0-999 as an exact integer', () => {
    expect(formatMetricCount(0)).toBe('0')
    expect(formatMetricCount(1)).toBe('1')
    expect(formatMetricCount(35)).toBe('35')
    expect(formatMetricCount(567)).toBe('567')
    expect(formatMetricCount(999)).toBe('999')
  })

  it('renders >=1000 as compact with uppercase K/M and no space before the unit', () => {
    expect(formatMetricCount(1000)).toBe('1K')
    expect(formatMetricCount(1200)).toBe('1.2K')
    expect(formatMetricCount(20000)).toBe('20K')
    expect(formatMetricCount(20900)).toBe('20.9K')
    expect(formatMetricCount(22432)).toBe('22.4K')
    expect(formatMetricCount(999900)).toBe('999.9K')
    expect(formatMetricCount(1000000)).toBe('1M')
  })

  it('rounds half-up to at most 1 decimal and drops trailing .0 on whole thousands', () => {
    expect(formatMetricCount(1249)).toBe('1.2K')
    expect(formatMetricCount(1250)).toBe('1.3K')
  })

  it('defaults to 0 for null, undefined, and NaN input', () => {
    expect(formatMetricCount(null)).toBe('0')
    expect(formatMetricCount(undefined)).toBe('0')
    expect(formatMetricCount('42')).toBe('42')
    expect(formatMetricCount('abc')).toBe('0')
  })
})

describe('formatExactCount', () => {
  it('renders exact comma-grouped counts', () => {
    expect(formatExactCount(0)).toBe('0')
    expect(formatExactCount(1)).toBe('1')
    expect(formatExactCount(22432)).toBe('22,432')
    expect(formatExactCount(1000000)).toBe('1,000,000')
  })

  it('defaults to 0 for null, undefined input and accepts numeric strings', () => {
    expect(formatExactCount(null)).toBe('0')
    expect(formatExactCount(undefined)).toBe('0')
    expect(formatExactCount('42')).toBe('42')
  })

  it('defaults to 0 instead of rendering "NaN" for a non-numeric string', () => {
    expect(formatExactCount('abc')).toBe('0')
  })
})

describe('getRootPath', () => {
  it('returns correct local path', () => {
    vi.stubGlobal('window', {
      location: {
        host: 'localhost:3000',
      },
    })

    vi.stubEnv('MODE', 'development')
    vi.stubEnv('VITE_SUFFIX', '')

    const result = getRootPath()
    expect(result).toBe('http://localhost:3000')
  })

  it('returns correct prod path', () => {
    vi.stubGlobal('window', {
      location: {
        host: 'example.com',
      },
    })

    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_SUFFIX', '')

    const result = getRootPath()
    expect(result).toBe('https://example.com')
  })

  it('returns correct path with suffix', () => {
    vi.stubGlobal('window', {
      location: {
        host: 'myapp.com',
      },
    })

    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_SUFFIX', 'next_ui')

    const result = getRootPath()
    expect(result).toBe('https://myapp.com/next_ui')
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })
})

// Fixed: 2026-05-26 10:30 local time
describe('formatScheduleDate', () => {
  const FIXED_NOW = new Date(2026, 4, 26, 10, 30, 0, 0)
  const mins = (n: number) => new Date(FIXED_NOW.getTime() + n * 60_000)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('falsy inputs', () => {
    it('returns "—" for null', () => {
      expect(formatScheduleDate(null)).toBe('—')
    })

    it('returns "—" for undefined', () => {
      expect(formatScheduleDate(undefined)).toBe('—')
    })
  })

  describe('relative label — past', () => {
    it('returns "just now" when date equals now', () => {
      expect(formatScheduleDate(mins(0))).toContain('just now')
    })

    it('returns "X min ago" for 30 minutes in the past', () => {
      expect(formatScheduleDate(mins(-30))).toContain('30 min ago')
    })

    it('returns "X min ago" at 59 minutes — just before the hours boundary', () => {
      expect(formatScheduleDate(mins(-59))).toContain('59 min ago')
    })

    it('returns "Xh ago" at exactly 60 minutes — hours boundary', () => {
      expect(formatScheduleDate(mins(-1 * 60))).toContain('1h ago')
    })

    it('returns "Xh ago" for 2 hours in the past', () => {
      expect(formatScheduleDate(mins(-2 * 60))).toContain('2h ago')
    })

    it('returns "Xh ago" at 47 hours — last whole value below 48h boundary', () => {
      expect(formatScheduleDate(mins(-47 * 60))).toContain('47h ago')
    })

    it('returns "X days ago" at exactly 48 hours — crosses into days branch', () => {
      expect(formatScheduleDate(mins(-48 * 60))).toContain('2 days ago')
    })

    it('returns "X days ago" for 5 days in the past', () => {
      expect(formatScheduleDate(mins(-5 * 24 * 60))).toContain('5 days ago')
    })
  })

  describe('relative label — future', () => {
    it('returns "in X min" for 30 minutes ahead', () => {
      expect(formatScheduleDate(mins(30))).toContain('in 30 min')
    })

    it('returns "in X min" at 59 minutes — just before the hours boundary', () => {
      expect(formatScheduleDate(mins(59))).toContain('in 59 min')
    })

    it('returns "in 1 hour" for exactly 60 minutes ahead', () => {
      expect(formatScheduleDate(mins(1 * 60))).toContain('in 1 hour')
    })

    it('returns "in X hours" for 6 hours ahead', () => {
      expect(formatScheduleDate(mins(6 * 60))).toContain('in 6 hours')
    })

    it('returns "in X hours" at 47 hours — last whole value below 48h boundary', () => {
      expect(formatScheduleDate(mins(47 * 60))).toContain('in 47 hours')
    })

    it('returns "in X days" at exactly 48 hours — crosses into days branch', () => {
      expect(formatScheduleDate(mins(48 * 60))).toContain('in 2 days')
    })

    it('returns "in X days" at 48 hours + 3 minutes', () => {
      expect(formatScheduleDate(mins(48 * 60 + 3))).toContain('in 2 days')
    })

    it('returns "in X days" for 3 days ahead', () => {
      expect(formatScheduleDate(mins(3 * 24 * 60))).toContain('in 3 days')
    })
  })

  describe('date format', () => {
    it('formats date with the preferred full pattern', () => {
      // 2 hours before FIXED_NOW = 08:30 on May 26
      const result = formatScheduleDate(mins(-120))
      expect(result).toMatch(/^05\/26\/2026, 08:30/)
    })

    it('wraps relative label in parentheses', () => {
      const result = formatScheduleDate(mins(-120))
      expect(result).toMatch(/\(.+\)$/)
    })
  })
})

describe('humanize', () => {
  it('renders the xwiki index type as xWiki', () => {
    expect(humanize('xwiki')).toBe('xWiki')
  })

  it('leaves the existing special cases intact', () => {
    expect(humanize('xray')).toBe('X-ray')
    expect(humanize('sharepoint')).toBe('SharePoint')
    expect(humanize('svn')).toBe('SVN')
  })

  it('capitalizes each underscore-separated word by default', () => {
    expect(humanize('azure_devops_wiki')).toBe('Azure Devops Wiki')
  })
})

describe('date preference formatting', () => {
  const ISO = '2026-06-17T18:25:00Z'
  const EXAMPLES = [
    ['mdy-slash', '06/17/2026', '18:25'],
    ['dmy-slash', '17/06/2026', '18:25'],
    ['dmy-dot', '17.06.2026', '18:25'],
    ['ymd-dash', '2026-06-17', '18:25'],
    ['mon-dd-yyyy', 'Jun 17, 2026', '18:25'],
    ['dd-mon-yyyy', '17 Jun 2026', '18:25'],
    ['mdy-slash-12h', '06/17/2026', '6:25 PM'],
  ]
  const INVALID_INPUTS: [string, string | null | Date][] = [
    ['empty string', ''],
    ['null', null],
    ['garbage string', 'garbage'],
    ['invalid Date', new Date(NaN)],
  ]

  afterEach(() => {
    setDateFormat(DEFAULT_DATE_FORMAT_ID)
  })

  describe('formatWithPreference', () => {
    it.each(EXAMPLES)('renders %s as date, time and full', (id, date, time) => {
      setDateFormat(id)

      expect(formatWithPreference(ISO, { part: 'date' })).toBe(date)
      expect(formatWithPreference(ISO, { part: 'time' })).toBe(time)
      expect(formatWithPreference(ISO)).toBe(`${date}, ${time}`)
      expect(formatWithPreference(ISO, { part: 'full' })).toBe(`${date}, ${time}`)
    })

    it('formats a Date instance', () => {
      expect(formatWithPreference(new Date(Date.UTC(2026, 5, 17, 18, 25)))).toBe(
        '06/17/2026, 18:25'
      )
    })

    it.each(INVALID_INPUTS)('returns "-" for %s', (_name, value) => {
      expect(formatWithPreference(value)).toBe('-')
    })

    it('returns the custom placeholder for invalid input', () => {
      expect(formatWithPreference('garbage', { placeholder: '—' })).toBe('—')
      expect(formatWithPreference(null, { placeholder: '—' })).toBe('—')
    })

    it('renders in the given zone', () => {
      expect(formatWithPreference(ISO, { zone: 'Asia/Tokyo' })).toBe('06/18/2026, 03:25')
    })

    it('falls back to the browser zone for an invalid zone without throwing', () => {
      expect(formatWithPreference(ISO, { zone: 'Not/AZone' })).toBe('06/17/2026, 18:25')
    })

    it('appends the label', () => {
      expect(formatWithPreference(ISO, { zone: 'UTC', label: 'UTC' })).toBe('06/17/2026, 18:25 UTC')
    })

    it('keeps the month name in English when the Luxon locale is not English', () => {
      const previousLocale = Settings.defaultLocale
      Settings.defaultLocale = 'de'
      setDateFormat('mon-dd-yyyy')
      try {
        expect(formatWithPreference(ISO, { part: 'date' })).toBe('Jun 17, 2026')
      } finally {
        Settings.defaultLocale = previousLocale
      }
    })
  })

  describe('formatDate', () => {
    it('formats with the preferred full pattern', () => {
      setDateFormat('dmy-dot')

      expect(formatDate(ISO)).toBe('17.06.2026, 18:25')
    })

    it.each(INVALID_INPUTS.filter(([, v]) => typeof v !== 'object' || v === null))(
      'returns "-" for %s',
      (_name, value) => {
        expect(formatDate(value as string | null)).toBe('-')
      }
    )
  })

  describe('formatDateTime', () => {
    it('default style uses the preferred full pattern', () => {
      setDateFormat('ymd-dash')

      expect(formatDateTime(ISO)).toBe('2026-06-17, 18:25')
      expect(formatDateTime(ISO, 'default')).toBe('2026-06-17, 18:25')
    })

    it('day style uses the preferred date part', () => {
      setDateFormat('dd-mon-yyyy')

      expect(formatDateTime(ISO, 'day')).toBe('17 Jun 2026')
    })

    it('file style is unaffected by the preference', () => {
      setDateFormat('dmy-dot')

      expect(formatDateTime(ISO, 'file')).toBe('2026-06-17_18:25:00')
    })

    it.each(['default', 'day', 'relative', 'file'] as const)(
      'returns "-" for garbage input in %s style',
      (style) => {
        expect(formatDateTime('garbage', style)).toBe('-')
        expect(formatDateTime('', style)).toBe('-')
        expect(formatDateTime(null, style)).toBe('-')
      }
    )
  })

  describe('formatScheduleDate placeholders', () => {
    it.each(INVALID_INPUTS)('returns "—" for %s', (_name, value) => {
      expect(formatScheduleDate(value as string | Date | null)).toBe('—')
    })

    it('uses the preferred full pattern before the relative label', () => {
      setDateFormat('dmy-slash')

      expect(formatScheduleDate(new Date(Date.UTC(2020, 5, 17, 18, 25)))).toMatch(
        /^17\/06\/2020, 18:25 \(.+\)$/
      )
    })
  })

  describe('formatDateWithPattern', () => {
    it('applies the literal pattern regardless of the preference', () => {
      setDateFormat('dmy-dot')

      expect(formatDateWithPattern(ISO, 'MM/dd/yyyy, HH:mm:ss')).toBe('06/17/2026, 18:25:00')
    })

    it.each(['', null, 'garbage'])('returns "-" for %j', (value) => {
      expect(formatDateWithPattern(value, 'MM/dd/yyyy')).toBe('-')
    })
  })
})

describe('getZoneAbbreviation', () => {
  it('returns the short zone name of the browser zone', () => {
    expect(getZoneAbbreviation('2026-06-17T18:25:00Z')).toBe('UTC')
  })

  it('returns an empty string for invalid input', () => {
    expect(getZoneAbbreviation('garbage')).toBe('')
    expect(getZoneAbbreviation('')).toBe('')
  })
})
