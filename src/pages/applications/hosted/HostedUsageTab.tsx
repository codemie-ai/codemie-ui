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

import { useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import SelectButton from '@/components/SelectButton/SelectButton'
import Spinner from '@/components/Spinner'
import BarChartWidget from '@/pages/analytics/components/widgets/BarChartWidget'
import MetricCard from '@/pages/analytics/components/widgets/MetricCard'
import { analyticsStore, isHostedUsageNotAvailable } from '@/store/analytics'
import {
  ColumnType,
  type HostedAppUsageResponse,
  type HostedUsageBucket,
  type HostedUsageView,
  type Metric,
  type TabularResponse,
} from '@/types/analytics'
import { getStatusColors } from '@/utils/chartColors'
import { formatWithPreference } from '@/utils/helpers'
import { getTailwindColor } from '@/utils/tailwindColors'

const VIEWS: { value: HostedUsageView; label: string; window: string; unit: 'day' | 'week' }[] = [
  { value: 'daily_30d', label: 'Last 30 days, by day', window: 'Last 30 days', unit: 'day' },
  { value: 'weekly_6m', label: 'Last 6 months, by week', window: 'Last 6 months', unit: 'week' },
]

const BUCKET_CAPTION = "Unique users per bucket do not add up to the period's unique users."

const numberFormat = new Intl.NumberFormat()
const dateLabel = (value: string) => {
  // Anchor date-only buckets at noon to avoid a date shift in local time zones.
  const date = value.length === 10 ? new Date(`${value}T12:00:00Z`) : value
  return formatWithPreference(date, { part: 'date', zone: 'UTC' })
}

const plural = (count: number, one: string, many: string) =>
  `${numberFormat.format(count)} ${count === 1 ? one : many}`

const hostedUsageMetric = (label: string, value: Metric['value'], description: string): Metric => ({
  id: label.toLowerCase().replaceAll(' ', '-'),
  label,
  type: typeof value === 'number' ? ColumnType.INTEGER : ColumnType.STRING,
  value,
  description,
})

/** One keyboard/screen-reader reading per bucket. */
const bucketReading = (bucket: HostedUsageBucket, unit: 'day' | 'week') => {
  const date = dateLabel(bucket.start)
  const label = unit === 'week' ? `Week of ${date}` : date
  const value = `${plural(bucket.opens, 'open', 'opens')}, ${plural(
    bucket.unique_users,
    'unique user',
    'unique users'
  )}`
  return { label, value }
}

interface Props {
  appId: string
}

const HostedUsageTab = ({ appId }: Props) => {
  const snap = useSnapshot(analyticsStore)
  const [view, setView] = useState<HostedUsageView>('daily_30d')
  const [usage, setUsage] = useState<HostedAppUsageResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestFailed, setRequestFailed] = useState(false)
  const [retryVersion, setRetryVersion] = useState(0)
  const current = VIEWS.find((v) => v.value === view) ?? VIEWS[0]

  useEffect(() => {
    let active = true
    setLoading(true)
    setUsage(null)
    setRequestFailed(false)
    analyticsStore.fetchHostedAppUsage(appId, view).then((result) => {
      if (!active) return
      if (result) setUsage(result)
      else setRequestFailed(true)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [appId, view, retryVersion])

  const chartData = useMemo<TabularResponse | null>(
    () =>
      usage
        ? {
            data: {
              columns: [
                { id: 'date', label: 'Date', type: ColumnType.STRING },
                { id: 'opens', label: 'Opens', type: ColumnType.INTEGER },
                { id: 'unique_users', label: 'Unique users', type: ColumnType.INTEGER },
              ],
              rows: usage.buckets.map(({ start, opens, unique_users }) => ({
                date: start,
                opens,
                unique_users,
              })),
            },
            metadata: { timestamp: '', data_as_of: '' },
            pagination: {
              page: 0,
              per_page: usage.buckets.length,
              total_count: usage.buckets.length,
              has_more: false,
            },
          }
        : null,
    [usage]
  )
  const keyboardDataPoints = useMemo(
    () => usage?.buckets.map((bucket) => bucketReading(bucket, current.unit)) ?? [],
    [usage?.buckets, current.unit]
  )
  const secondarySeries = useMemo(
    () => ({
      valueField: 'unique_users',
      label: 'Unique users',
      color: getTailwindColor('--colors-surface-specific-charts-yellow', '#F5A534'),
    }),
    []
  )

  const error = snap.error.hostedAppUsage
  const retry = () => {
    setRetryVersion((value) => value + 1)
  }
  const chartTitle = `Opens and unique users per ${current.unit}`

  return (
    <div className="w-full min-w-0 pb-8" data-testid="hosted-usage-tab">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">App usage</h2>
          <p className="mt-1 text-sm text-text-tertiary">
            Opens and unique users by {current.unit}.
          </p>
        </div>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="sr-only">Usage view</legend>
          <SelectButton
            value={view}
            options={VIEWS.map(({ value, label }) => ({ value, label }))}
            onChange={(value) => setView(value as HostedUsageView)}
          />
        </fieldset>
      </div>

      {loading && (
        <output className="flex min-h-72 flex-col items-center justify-center gap-3">
          <Spinner />
          <span className="text-sm text-text-tertiary">Loading app usage…</span>
        </output>
      )}
      {requestFailed && !loading && (
        <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm font-medium text-text-primary">
            {isHostedUsageNotAvailable(error)
              ? 'This application is not available'
              : 'Usage data couldn’t be loaded.'}
          </p>
          {!isHostedUsageNotAvailable(error) && (
            <p className="max-w-md text-sm text-text-tertiary">
              Check your connection and try again.
            </p>
          )}
          <Button variant="secondary" onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      {usage && !loading && !requestFailed && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MetricCard
              metric={hostedUsageMetric('Opens', usage.opens, `Total opens · ${current.window}`)}
            />
            <MetricCard
              metric={hostedUsageMetric(
                'Unique users',
                usage.unique_users,
                `Distinct users · ${current.window}`
              )}
            />
          </div>
          <section className="mt-6 min-w-0" aria-label={chartTitle}>
            {usage.period_available === false ? (
              <p
                className="rounded-md border border-border-structural p-4 text-sm text-text-quaternary"
                role="note"
              >
                Period figures are temporarily unavailable; all-time figures are still shown.
              </p>
            ) : (
              chartData && (
                <>
                  <BarChartWidget
                    title={chartTitle}
                    valueField="opens"
                    labelField="date"
                    yAxisLabel="opens"
                    yAxisInteger
                    dataOverride={chartData}
                    colorByLabel={() => getStatusColors()[0]}
                    secondarySeries={secondarySeries}
                    bucketUnit={current.unit}
                    dateTimeZone="utc"
                    chartHeight="compact"
                    styleVariant="insights"
                    expandable={false}
                    keyboardDataPoints={keyboardDataPoints}
                    emptyState={
                      <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-border-structural px-4 text-center">
                        <span
                          className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-base-tertiary text-lg text-text-quaternary"
                          aria-hidden="true"
                        >
                          —
                        </span>
                        <p className="text-sm font-medium text-text-primary">
                          No app opens in this period
                        </p>
                        <p className="mt-1 text-xs text-text-tertiary">
                          Activity will appear here when someone opens the app.
                        </p>
                      </div>
                    }
                  />
                  <p className="mt-2 text-xs text-text-quaternary">{BUCKET_CAPTION}</p>
                </>
              )
            )}
          </section>
          <section className="mt-6" aria-labelledby="hosted-all-time-title">
            <h3 id="hosted-all-time-title" className="mb-4 text-xl font-semibold text-text-primary">
              Usage since tracking started
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <MetricCard
                metric={hostedUsageMetric(
                  'Unique users since tracking started',
                  usage.all_time_unique_users,
                  'Opened since usage tracking started'
                )}
              />
              <MetricCard
                metric={hostedUsageMetric(
                  'Last open',
                  usage.last_opened_at
                    ? dateLabel(usage.last_opened_at)
                    : 'No opens since tracking started',
                  usage.last_opened_at
                    ? `${formatWithPreference(usage.last_opened_at, {
                        part: 'time',
                        zone: 'UTC',
                        label: 'UTC',
                      })} · most recent successful open since tracking started`
                    : 'No successful opens since tracking started'
                )}
              />
            </div>
          </section>
          <p className="mt-5 text-xs text-text-quaternary" role="note">
            Preview launches and refused launches are excluded. Usage statistics are counted since
            tracking started.
          </p>
        </>
      )}
    </div>
  )
}

export default HostedUsageTab
