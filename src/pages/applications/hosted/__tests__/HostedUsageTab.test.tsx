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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ABSENT_VALUE_MARKER } from '@/constants'
import { DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'
import { analyticsStore } from '@/store/analytics'
import type { HostedAppUsageResponse } from '@/types/analytics'
import { setDateFormat } from '@/utils/dateFormatPreference'

import HostedUsageTab from '../HostedUsageTab'

import type { ReactNode } from 'react'

vi.mock('@/pages/analytics/components/widgets/BarChartWidget', () => ({
  default: ({
    title,
    keyboardDataPoints = [],
    emptyState,
    dataOverride,
    secondarySeries,
    bucketUnit,
  }: {
    title: string
    keyboardDataPoints?: { label: string; value: string }[]
    emptyState?: ReactNode
    dataOverride?: { data: { rows: Record<string, unknown>[] } }
    secondarySeries?: { valueField: string; label: string; color: string }
    bucketUnit?: string
  }) => (
    <section aria-label={title} data-testid="hosted-usage-chart" data-unit={bucketUnit}>
      <h3>{title}</h3>
      {dataOverride?.data.rows.some((row) => Number(row.opens) > 0) ? (
        <>
          <output data-testid="hosted-point-count">{keyboardDataPoints.length}</output>
          <output data-testid="hosted-point-labels">
            {keyboardDataPoints.map((p) => p.label).join('|')}
          </output>
          <output data-testid="hosted-points">
            {keyboardDataPoints.map((p) => p.value).join('|')}
          </output>
          <output data-testid="hosted-rows">{JSON.stringify(dataOverride.data.rows)}</output>
          <output data-testid="hosted-second">{JSON.stringify(secondarySeries)}</output>
        </>
      ) : (
        emptyState
      )}
    </section>
  ),
}))

const makeUsage = (over: Partial<HostedAppUsageResponse> = {}): HostedAppUsageResponse => ({
  app_id: 'app-1',
  view: 'daily_30d',
  interval: 'day',
  period_start: '2026-10-21T00:00:00Z',
  period_end: '2026-11-19T12:00:00Z',
  period_available: true,
  opens: 111,
  unique_users: 22,
  buckets: [
    { start: '2026-11-18', opens: 3, unique_users: 2 },
    { start: '2026-11-19', opens: 0, unique_users: 0 },
  ],
  all_time_unique_users: 333,
  last_opened_at: '2026-11-19T13:42:00Z',
  ...over,
})

describe('HostedUsageTab', () => {
  let fetchUsage: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.restoreAllMocks()
    analyticsStore.error.hostedAppUsage = null
    fetchUsage = vi.spyOn(analyticsStore, 'fetchHostedAppUsage').mockResolvedValue(makeUsage())
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setDateFormat(DEFAULT_DATE_FORMAT_ID)
  })

  it('opens on the daily 30-day view and asks the store for it', async () => {
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByTestId('hosted-usage-chart')).toBeInTheDocument()
    expect(fetchUsage).toHaveBeenCalledWith('app-1', 'daily_30d')
    expect(screen.getByText('Opens and unique users per day')).toBeInTheDocument()
    expect(screen.getByText('111')).toBeInTheDocument()
    expect(screen.getByText('22')).toBeInTheDocument()
    expect(screen.getByText('333')).toBeInTheDocument()
    expect(screen.getByText('Total opens · Last 30 days')).toBeInTheDocument()
    expect(screen.getByText('Usage since tracking started')).toBeInTheDocument()
    expect(screen.getByText('Unique users since tracking started')).toBeInTheDocument()
    expect(screen.getByText('Opened since usage tracking started')).toBeInTheDocument()
  })

  it('switches to the 6-month weekly view, refetches it and follows it in the tiles and title', async () => {
    render(<HostedUsageTab appId="app-1" />)
    await screen.findByTestId('hosted-usage-chart')
    fetchUsage.mockResolvedValue(makeUsage({ view: 'weekly_6m', interval: 'week', opens: 900 }))

    fireEvent.click(screen.getByText('Last 6 months, by week'))

    await waitFor(() => expect(fetchUsage).toHaveBeenLastCalledWith('app-1', 'weekly_6m'))
    expect(await screen.findByText('Opens and unique users per week')).toBeInTheDocument()
    expect(screen.getByText('900')).toBeInTheDocument()
    expect(screen.getByText('Total opens · Last 6 months')).toBeInTheDocument()
    expect(screen.getByTestId('hosted-usage-chart')).toHaveAttribute('data-unit', 'week')
  })

  it('draws opens and unique users from the buckets', async () => {
    render(<HostedUsageTab appId="app-1" />)

    const rows = JSON.parse((await screen.findByTestId('hosted-rows')).textContent ?? '[]')
    expect(rows).toEqual([
      { date: '2026-11-18', opens: 3, unique_users: 2 },
      { date: '2026-11-19', opens: 0, unique_users: 0 },
    ])
    const second = JSON.parse(screen.getByTestId('hosted-second').textContent ?? '{}')
    expect(second).toMatchObject({ valueField: 'unique_users', label: 'Unique users' })
    expect(screen.getByTestId('hosted-points').textContent).toBe(
      '3 opens, 2 unique users|0 opens, 0 unique users'
    )
  })

  it('formats usage dates and times with the profile preference in UTC', async () => {
    setDateFormat('mdy-slash-12h')
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByTestId('hosted-point-labels')).toHaveTextContent(
      '11/18/2026|11/19/2026'
    )
    expect(screen.getAllByText('11/19/2026').length).toBeGreaterThan(0)
    expect(
      screen.getByText('1:42 PM UTC · most recent successful open since tracking started')
    ).toBeInTheDocument()
  })

  it('says that unique users per bucket do not add up to the period total', async () => {
    render(<HostedUsageTab appId="app-1" />)
    expect(
      await screen.findByText("Unique users per bucket do not add up to the period's unique users.")
    ).toBeInTheDocument()
  })

  it('shows an empty chart state when there are no opens in the selected view', async () => {
    fetchUsage.mockResolvedValue(
      makeUsage({
        opens: 0,
        unique_users: 0,
        buckets: [{ start: '2026-11-19', opens: 0, unique_users: 0 }],
      })
    )
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByText('No app opens in this period')).toBeInTheDocument()
    expect(screen.getByText('Usage since tracking started')).toBeInTheDocument()
  })

  it('shows all-time values, dashes in the period tiles and a notice when period figures are unavailable', async () => {
    fetchUsage.mockResolvedValue(
      makeUsage({ period_available: false, opens: null, unique_users: null, buckets: [] })
    )
    render(<HostedUsageTab appId="app-1" />)

    expect(
      await screen.findByText(/Period figures are temporarily unavailable/)
    ).toBeInTheDocument()
    expect(screen.getByText('333')).toBeInTheDocument()
    expect(screen.getAllByText(ABSENT_VALUE_MARKER).length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByTestId('hosted-usage-chart')).not.toBeInTheDocument()
  })

  it('describes an empty last-open value as since tracking started', async () => {
    fetchUsage.mockResolvedValue(makeUsage({ all_time_unique_users: 0, last_opened_at: null }))
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByText('No opens since tracking started')).toBeInTheDocument()
    expect(screen.getByText('No successful opens since tracking started')).toBeInTheDocument()
  })

  it('says the application is not available when the store reports a 404', async () => {
    fetchUsage.mockImplementationOnce(async () => {
      analyticsStore.error.hostedAppUsage = { message: 'gone', status: 404 }
      return null
    })
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByText('This application is not available')).toBeInTheDocument()
  })

  it('shows an error state and retries through the existing analytics store', async () => {
    fetchUsage.mockImplementationOnce(async () => {
      analyticsStore.error.hostedAppUsage = { message: 'server unavailable' }
      return null
    })
    render(<HostedUsageTab appId="app-1" />)

    expect(await screen.findByText('Usage data couldn’t be loaded.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByTestId('hosted-usage-chart')).toBeInTheDocument()
    expect(fetchUsage).toHaveBeenCalledTimes(2)
  })
})
