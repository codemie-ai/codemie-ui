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

import type { ProjectBudget } from '@/types/entity/projectBudget'

import { computeAnalyticsBudgetPeriod } from '../analyticsBudgetPeriod'

// Expected fallback: 1st of the month of `now` at 00:00 local time, start only
const startOfMonthResult = (year: number, monthIndex: number) => ({
  start_date: new Date(year, monthIndex, 1).toISOString(),
})

const baseBudget = (overrides: Partial<ProjectBudget> = {}): ProjectBudget => ({
  budget_id: 'b-1',
  name: 'Test Budget',
  project_name: 'test-project',
  budget_category: 'platform',
  soft_budget: 100,
  max_budget: 200,
  budget_duration: '30d',
  budget_reset_at: '2026-02-01T00:00:00.000Z',
  provider_sync_status: null,
  member_count: 0,
  allocated_member_budget_total: 0,
  member_allocations: [],
  ...overrides,
})

describe('computeAnalyticsBudgetPeriod', () => {
  describe('start-of-current-month fallback when no budget yields a period', () => {
    it('returns the 1st of the current month 00:00 local, with no end_date or time_period', () => {
      const result = computeAnalyticsBudgetPeriod([], new Date(2026, 9, 30, 12))
      expect(result).toEqual(startOfMonthResult(2026, 9))
      expect(result).not.toHaveProperty('end_date')
      expect(result).not.toHaveProperty('time_period')
    })

    it('returns the same start mid-month', () => {
      const result = computeAnalyticsBudgetPeriod([], new Date(2026, 9, 15, 8, 45))
      expect(result).toEqual(startOfMonthResult(2026, 9))
    })

    it('uses the current month (not the previous one) right after local midnight on the 1st', () => {
      const result = computeAnalyticsBudgetPeriod([], new Date(2026, 10, 1, 0, 0, 30))
      expect(result).toEqual(startOfMonthResult(2026, 10))
    })

    it('works in January', () => {
      const result = computeAnalyticsBudgetPeriod([], new Date(2026, 0, 15))
      expect(result).toEqual(startOfMonthResult(2026, 0))
    })

    it('stays in December on the last minute of the year', () => {
      const result = computeAnalyticsBudgetPeriod([], new Date(2025, 11, 31, 23, 59))
      expect(result).toEqual(startOfMonthResult(2025, 11))
    })
  })

  it('keeps budget dates, with end_date present and start not at the month start, when a period exists', () => {
    const budget = baseBudget({
      budget_duration: '7d',
      budget_reset_at: '2026-09-20T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-09-17T00:00:00.000Z'))
    expect(result).toEqual({
      start_date: '2026-09-13T00:00:00.000Z',
      end_date: '2026-09-17T00:00:00.000Z',
    })
  })

  it('computes start_date for a real "7d" budget_duration (the format the API actually sends)', () => {
    const budget = baseBudget({
      budget_duration: '7d',
      budget_reset_at: '2026-06-15T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget])
    expect('start_date' in result).toBe(true)
    if ('start_date' in result) {
      const start = new Date(result.start_date)
      const reset = new Date('2026-06-15T00:00:00.000Z')
      expect(reset.getTime() - start.getTime()).toBe(7 * 86_400_000)
    }
  })

  it('computes start_date for a daily (1d) budget (reset_at minus 1 day)', () => {
    const budget = baseBudget({
      budget_duration: '1d',
      budget_reset_at: '2026-06-15T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget])
    expect('start_date' in result).toBe(true)
    if ('start_date' in result) {
      const start = new Date(result.start_date)
      const reset = new Date('2026-06-15T00:00:00.000Z')
      const diffMs = reset.getTime() - start.getTime()
      expect(diffMs).toBe(86_400_000) // exactly 1 day
      expect(result.end_date).toBe('2026-06-15T00:00:00.000Z')
    }
  })

  it('computes start_date for a weekly (7d) budget (reset_at minus 7 days)', () => {
    const budget = baseBudget({
      budget_duration: '7d',
      budget_reset_at: '2026-06-15T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget])
    expect('start_date' in result).toBe(true)
    if ('start_date' in result) {
      const start = new Date(result.start_date)
      const reset = new Date('2026-06-15T00:00:00.000Z')
      const diffMs = reset.getTime() - start.getTime()
      expect(diffMs).toBe(7 * 86_400_000) // exactly 7 days
      expect(result.end_date).toBe('2026-06-15T00:00:00.000Z')
    }
  })

  it('computes start_date for a monthly (30d) budget as the first day of the reset month', () => {
    // The backend resets on the 1st; March has 31 days, so the period is Mar 1 - Apr 1
    const budget = baseBudget({
      budget_duration: '30d',
      budget_reset_at: '2026-04-01T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-03-15T12:00:00.000Z'))
    expect(result).toEqual({
      start_date: '2026-03-01T00:00:00.000Z',
      end_date: '2026-03-15T12:00:00.000Z', // clamped to now
    })
  })

  it('selects the earliest start (longest period) when multiple budgets exist', () => {
    const weekly = baseBudget({
      budget_id: 'b-weekly',
      budget_duration: '7d',
      budget_reset_at: '2026-08-01T00:00:00.000Z',
    })
    const monthly = baseBudget({
      budget_id: 'b-monthly',
      budget_duration: '30d',
      budget_reset_at: '2026-08-01T00:00:00.000Z',
    })
    const daily = baseBudget({
      budget_id: 'b-daily',
      budget_duration: '1d',
      budget_reset_at: '2026-08-01T00:00:00.000Z',
    })
    const now = new Date('2026-07-15T00:00:00.000Z')
    const result = computeAnalyticsBudgetPeriod([weekly, monthly, daily], now)
    expect('start_date' in result).toBe(true)
    if ('start_date' in result) {
      // Monthly (30d) has the earliest start (Jul 1) — largest window
      const start = new Date(result.start_date)
      expect(start.getUTCMonth()).toBe(6) // July
      expect(start.getUTCDate()).toBe(1)
    }
  })

  it('treats an unrecognized budget_duration as invalid and skips it', () => {
    const budget = baseBudget({
      budget_duration: 'monthly',
      budget_reset_at: '2026-06-15T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([budget], new Date(2026, 9, 30, 12))
    expect(result).toEqual(startOfMonthResult(2026, 9))
  })

  it('skips budgets with null budget_reset_at and uses the valid one', () => {
    const nullBudget = baseBudget({ budget_id: 'b-null', budget_reset_at: null })
    const validBudget = baseBudget({
      budget_id: 'b-valid',
      budget_duration: '1d',
      budget_reset_at: '2026-06-15T00:00:00.000Z',
    })
    const result = computeAnalyticsBudgetPeriod([nullBudget, validBudget])
    expect('start_date' in result).toBe(true)
    if ('start_date' in result) {
      expect(result.end_date).toBe('2026-06-15T00:00:00.000Z')
    }
  })

  it('falls back to the start of the current month when all budgets have null budget_reset_at', () => {
    const b1 = baseBudget({ budget_id: 'b-1', budget_reset_at: null })
    const b2 = baseBudget({ budget_id: 'b-2', budget_reset_at: null })
    const result = computeAnalyticsBudgetPeriod([b1, b2], new Date(2026, 9, 30, 12))
    expect(result).toEqual(startOfMonthResult(2026, 9))
  })

  it('falls back to the start of the current month when budget_reset_at is an invalid date string', () => {
    const budget = baseBudget({ budget_reset_at: 'not-a-date' })
    const result = computeAnalyticsBudgetPeriod([budget], new Date(2026, 9, 30, 12))
    expect(result).toEqual(startOfMonthResult(2026, 9))
  })

  describe('when budget_reset_at is null (the real backend behavior for a "noop" provider)', () => {
    it('derives the current period from created_at when now is within the first cycle', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: null,
        created_at: '2026-09-17T08:41:33.328Z',
      })
      const now = new Date('2026-09-17T12:48:03.685Z') // a few hours into the first 7d cycle
      const result = computeAnalyticsBudgetPeriod([budget], now)
      expect('start_date' in result).toBe(true)
      if ('start_date' in result) {
        // Period end (2026-09-24) is in the future relative to `now`, so it is
        // clamped to `now` — and both bounds are floored to the 30-min stepper.
        expect(result.start_date).toBe('2026-09-17T08:30:00.000Z')
        expect(result.end_date).toBe('2026-09-17T12:30:00.000Z')
      }
    })

    it('advances to the current cycle when now is past the first period boundary', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: null,
        created_at: '2026-09-01T00:00:00.000Z',
      })
      const now = new Date('2026-09-17T00:00:00.000Z') // 16 days later → 2 full 7d cycles elapsed
      const result = computeAnalyticsBudgetPeriod([budget], now)
      expect('start_date' in result).toBe(true)
      if ('start_date' in result) {
        expect(result.start_date).toBe('2026-09-15T00:00:00.000Z') // created_at + 2 * 7d
        // Period end (2026-09-22) is in the future relative to `now`, so it is clamped to `now`.
        expect(result.end_date).toBe('2026-09-17T00:00:00.000Z')
      }
    })

    it('prefers budget_reset_at over created_at when both are present', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: '2026-09-20T00:00:00.000Z',
        created_at: '2026-01-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-09-17T00:00:00.000Z'))
      expect('start_date' in result).toBe(true)
      if ('start_date' in result) {
        expect(result.start_date).toBe('2026-09-13T00:00:00.000Z')
        // Period end (2026-09-20) is in the future relative to `now`, so it is clamped to `now`.
        expect(result.end_date).toBe('2026-09-17T00:00:00.000Z')
      }
    })

    it('falls back to the start of the current month when both budget_reset_at and created_at are null', () => {
      const budget = baseBudget({ budget_reset_at: null, created_at: null })
      const result = computeAnalyticsBudgetPeriod([budget], new Date(2026, 9, 30, 12))
      expect(result).toEqual(startOfMonthResult(2026, 9))
    })
  })

  describe('30-minute stepper alignment and future-end clamping', () => {
    it('floors start_date to the nearest earlier 30-minute tick and clamps end_date to now, also floored', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: null,
        created_at: '2026-09-17T08:41:33.328Z',
      })
      const now = new Date('2026-09-17T15:41:00.000Z')
      const result = computeAnalyticsBudgetPeriod([budget], now)
      expect('start_date' in result).toBe(true)
      if ('start_date' in result) {
        expect(result.start_date).toBe('2026-09-17T08:30:00.000Z')
        expect(result.end_date).toBe('2026-09-17T15:30:00.000Z')
      }
    })

    it('does not clamp end_date when the period has already fully elapsed relative to now', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: '2026-09-10T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-09-17T00:00:00.000Z'))
      expect('start_date' in result).toBe(true)
      if ('start_date' in result) {
        expect(result.end_date).toBe('2026-09-10T00:00:00.000Z')
      }
    })
  })

  describe('calendar-month alignment of 30d budgets (EPMCDME-15737)', () => {
    it('starts on Oct 1 when the backend resets on Nov 1 (reported case)', () => {
      const budget = baseBudget({
        budget_duration: '30d',
        budget_reset_at: '2026-11-01T00:00:00Z',
        created_at: '2026-10-07T11:58:18Z',
      })
      const now = new Date('2026-10-08T08:00:00.000Z')
      const result = computeAnalyticsBudgetPeriod([budget], now)
      expect(result).toEqual({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-08T08:00:00.000Z',
      })
    })

    it.each([
      ['28-day month (Feb 2027)', '2027-03-01T00:00:00.000Z', '2027-02-01T00:00:00.000Z'],
      [
        '29-day month (Feb 2028, leap year)',
        '2028-03-01T00:00:00.000Z',
        '2028-02-01T00:00:00.000Z',
      ],
      ['30-day month (Apr 2026)', '2026-05-01T00:00:00.000Z', '2026-04-01T00:00:00.000Z'],
      ['31-day month (May 2026)', '2026-06-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z'],
      ['year change (Dec 2026)', '2027-01-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
    ])('starts on the 1st of the previous month for a %s', (_label, resetAt, expectedStart) => {
      const budget = baseBudget({ budget_duration: '30d', budget_reset_at: resetAt })
      // now is 10 days into the period, so end_date is clamped to now
      const now = new Date(Date.parse(expectedStart) + 10 * 86_400_000)
      const result = computeAnalyticsBudgetPeriod([budget], now)
      expect(result).toEqual({ start_date: expectedStart, end_date: now.toISOString() })
    })

    it.each([
      [
        'non-leap year',
        '2026-03-31T00:00:00Z',
        '2026-03-10T00:00:00.000Z',
        '2026-02-28T00:00:00.000Z',
      ],
      ['leap year', '2024-03-31T00:00:00Z', '2024-03-10T00:00:00.000Z', '2024-02-29T00:00:00.000Z'],
    ])(
      'clamps the day to the end of a shorter previous month (%s)',
      (_label, resetAt, nowIso, expectedStart) => {
        const budget = baseBudget({ budget_duration: '30d', budget_reset_at: resetAt })
        const result = computeAnalyticsBudgetPeriod([budget], new Date(nowIso))
        expect(result).toEqual({ start_date: expectedStart, end_date: nowIso })
      }
    )

    it('treats a reset_at with an explicit offset as the same instant as its UTC form', () => {
      // 2026-11-01T03:00:00+03:00 is 2026-11-01T00:00:00Z
      const budget = baseBudget({
        budget_duration: '30d',
        budget_reset_at: '2026-11-01T03:00:00+03:00',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-20T00:00:00.000Z'))
      expect(result).toEqual({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-20T00:00:00.000Z',
      })
    })

    it('picks the earliest start among several 30d budgets with different reset months', () => {
      const november = baseBudget({
        budget_id: 'b-nov',
        budget_duration: '30d',
        budget_reset_at: '2026-11-01T00:00:00.000Z',
      })
      const december = baseBudget({
        budget_id: 'b-dec',
        budget_duration: '30d',
        budget_reset_at: '2026-12-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod(
        [december, november],
        new Date('2026-10-20T00:00:00.000Z')
      )
      expect(result).toEqual({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-20T00:00:00.000Z',
      })
    })

    it('keeps exact-day subtraction for 7d budgets', () => {
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: '2026-11-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-30T09:15:00.000Z'))
      expect(result).toEqual({
        start_date: '2026-10-25T00:00:00.000Z',
        end_date: '2026-10-30T09:00:00.000Z',
      })
    })

    it('keeps exact-day subtraction for 1d budgets', () => {
      const budget = baseBudget({
        budget_duration: '1d',
        budget_reset_at: '2026-11-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-31T12:00:00.000Z'))
      expect(result).toEqual({
        start_date: '2026-10-31T00:00:00.000Z',
        end_date: '2026-10-31T12:00:00.000Z',
      })
    })

    it('returns an empty range when now is exactly at the period start', () => {
      const budget = baseBudget({
        budget_duration: '30d',
        budget_reset_at: '2026-11-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-01T00:00:00.000Z'))
      expect(result).toEqual({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-01T00:00:00.000Z',
      })
    })

    it('floors end_date to the stepper one second before the period end', () => {
      const budget = baseBudget({
        budget_duration: '30d',
        budget_reset_at: '2026-11-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-31T23:59:59.000Z'))
      expect(result).toEqual({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-31T23:30:00.000Z',
      })
    })

    it('characterization: a budget_reset_at in the past is not advanced to the current period', () => {
      // 7d is used on purpose so the expectation is unaffected by calendar alignment
      const budget = baseBudget({
        budget_duration: '7d',
        budget_reset_at: '2026-09-01T00:00:00.000Z',
      })
      const result = computeAnalyticsBudgetPeriod([budget], new Date('2026-10-12T00:00:00.000Z'))
      expect(result).toEqual({
        start_date: '2026-08-25T00:00:00.000Z',
        end_date: '2026-09-01T00:00:00.000Z',
      })
    })
  })
})
