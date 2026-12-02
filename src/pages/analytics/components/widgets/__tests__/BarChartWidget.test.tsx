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

import { render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { analyticsStore } from '@/store/analytics'
import { ColumnType, TabularMetricType } from '@/types/analytics'
import type { TabularResponse } from '@/types/analytics'

import BarChartWidget, { activeElementsFor } from '../BarChartWidget'

vi.mock('react-chartjs-2', () => ({
  Bar: ({
    data,
    options,
  }: {
    data: {
      labels?: string[]
      datasets: Array<{
        label?: string
        data: Array<number | null>
        backgroundColor?: string | string[]
      }>
    }
    options?: {
      scales?: { y?: { ticks?: { autoSkip?: boolean } } }
      interaction?: { mode?: string; intersect?: boolean }
      plugins?: {
        legend?: { display?: boolean }
        tooltip?: {
          callbacks?: {
            title?: (c: Array<{ dataIndex: number; label: string }>) => string
            label?: (c: {
              datasetIndex: number
              dataset: { label?: string }
              parsed: { y: number | null }
            }) => string
          }
        }
      }
    }
  }) => (
    <canvas
      data-testid="bar-chart"
      data-labels={JSON.stringify(data.labels ?? [])}
      data-values={JSON.stringify(data.datasets[0]?.data ?? [])}
      data-y-autoskip={String(options?.scales?.y?.ticks?.autoSkip)}
      data-dataset-count={String(data.datasets.length)}
      data-datasets={JSON.stringify(data.datasets)}
      data-legend={String(options?.plugins?.legend?.display)}
      data-interaction={JSON.stringify(options?.interaction ?? null)}
      data-tooltip-title={options?.plugins?.tooltip?.callbacks?.title?.([
        { dataIndex: 0, label: 'x' },
      ])}
      data-tooltip-lines={JSON.stringify(
        data.datasets.map((dataset, datasetIndex) =>
          options?.plugins?.tooltip?.callbacks?.label?.({
            datasetIndex,
            dataset,
            parsed: { y: dataset.data[0] },
          })
        )
      )}
    />
  ),
}))

vi.mock('valtio', async () => {
  const actual = await vi.importActual<typeof import('valtio')>('valtio')
  return { ...actual, useSnapshot: vi.fn(() => ({ loading: {}, error: {} })) }
})

vi.mock('@/utils/tailwindColors', () => ({
  getTailwindColor: (_varName: string, fallback: string) => fallback,
}))

vi.mock('@/utils/chartColors', () => ({
  generateChartColors: (n: number) => Array(n).fill('#06B6D4'),
}))

const makeOverride = (rows: Array<Record<string, unknown>>): TabularResponse => ({
  data: {
    columns: [
      { id: 'day', label: 'Day', type: ColumnType.STRING },
      { id: 'net_lines', label: 'Net lines', type: ColumnType.INTEGER },
    ],
    rows,
  },
  metadata: { timestamp: '', data_as_of: '' },
  pagination: { page: 0, per_page: 100, total_count: rows.length, has_more: false },
})

describe('BarChartWidget — net_lines', () => {
  it('renders a bar chart when dataOverride contains positive net_lines', () => {
    const override = makeOverride([{ day: '2026-07-01', net_lines: 42 }])
    render(
      <BarChartWidget
        title="Net lines over time"
        labelField="day"
        valueField="net_lines"
        yAxisLabel="net_lines"
        dataOverride={override}
      />
    )
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument()
  })

  it('renders a bar chart when dataOverride contains negative net_lines (more deletions than insertions)', () => {
    const override = makeOverride([{ day: '2026-07-01', net_lines: -15 }])
    render(
      <BarChartWidget
        title="Net lines over time"
        labelField="day"
        valueField="net_lines"
        yAxisLabel="net_lines"
        dataOverride={override}
      />
    )
    const canvas = screen.getByTestId('bar-chart')
    expect(canvas).toBeInTheDocument()
    const values = JSON.parse(canvas.getAttribute('data-values') ?? '[]') as number[]
    expect(values[0]).toBe(-15)
  })

  it('renders a bar chart when dataOverride contains mixed positive and negative net_lines', () => {
    const override = makeOverride([
      { day: '2026-07-01', net_lines: 30 },
      { day: '2026-07-02', net_lines: -10 },
      { day: '2026-07-03', net_lines: 0 },
    ])
    render(
      <BarChartWidget
        title="Net lines over time"
        labelField="day"
        valueField="net_lines"
        yAxisLabel="net_lines"
        dataOverride={override}
      />
    )
    const canvas = screen.getByTestId('bar-chart')
    const values = JSON.parse(canvas.getAttribute('data-values') ?? '[]') as number[]
    expect(values).toEqual([30, -10, 0])
  })
})

describe('BarChartWidget — category labels', () => {
  const renderChart = (horizontal: boolean) =>
    render(
      <BarChartWidget
        title="Most Used Tools"
        labelField="day"
        valueField="net_lines"
        yAxisLabel="net_lines"
        horizontal={horizontal}
        dataOverride={makeOverride([{ day: 'Bash', net_lines: 3 }])}
      />
    )

  it('labels every bar of a horizontal chart, not every other one', () => {
    renderChart(true)
    expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-y-autoskip', 'false')
  })

  it('keeps skipping value ticks on a vertical chart', () => {
    renderChart(false)
    expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-y-autoskip', 'true')
  })
})

describe('BarChartWidget — transformData', () => {
  it('draws the transformed rows when it fetches its own data', async () => {
    const fetched = makeOverride([{ day: 'Sun', net_lines: 5 }])
    vi.spyOn(analyticsStore, 'fetchTabularData').mockResolvedValue(fetched)
    // Reorders and zero-fills the way the CLI Insights weekday transform does.
    const transformData = (data: TabularResponse): TabularResponse => ({
      ...data,
      data: {
        ...data.data,
        rows: [{ day: 'Mon', net_lines: 0 }, ...data.data.rows],
      },
    })

    render(
      <BarChartWidget
        metricType={TabularMetricType.CLI_LLMS}
        title="Activity"
        labelField="day"
        valueField="net_lines"
        yAxisLabel="net_lines"
        transformData={transformData}
      />
    )

    await waitFor(() => {
      const canvas = screen.getByTestId('bar-chart')
      expect(JSON.parse(canvas.getAttribute('data-labels') ?? '[]')).toEqual(['Mon', 'Sun'])
      expect(JSON.parse(canvas.getAttribute('data-values') ?? '[]')).toEqual([0, 5])
    })
  })
})

describe('BarChartWidget — second series', () => {
  const pairOverride = (rows: Array<Record<string, unknown>>): TabularResponse => ({
    data: {
      columns: [
        { id: 'date', label: 'Date', type: ColumnType.STRING },
        { id: 'opens', label: 'Opens', type: ColumnType.INTEGER },
        { id: 'unique_users', label: 'Unique users', type: ColumnType.INTEGER },
      ],
      rows,
    },
    metadata: { timestamp: '', data_as_of: '' },
    pagination: { page: 0, per_page: 100, total_count: rows.length, has_more: false },
  })
  const rows = [
    { date: '2026-11-01', opens: 5, unique_users: 3 },
    { date: '2026-11-02', opens: null, unique_users: null },
  ]
  const renderPair = (withSecond: boolean) =>
    render(
      <BarChartWidget
        title="Opens and unique users per day"
        labelField="date"
        valueField="opens"
        yAxisLabel="opens"
        dataOverride={pairOverride(rows)}
        secondarySeries={
          withSecond
            ? { valueField: 'unique_users', label: 'Unique users', color: '#f97316' }
            : undefined
        }
      />
    )

  it('draws one dataset and no legend when no secondarySeries is given', () => {
    renderPair(false)
    const canvas = screen.getByTestId('bar-chart')
    expect(canvas).toHaveAttribute('data-dataset-count', '1')
    expect(canvas).toHaveAttribute('data-legend', 'false')
  })

  it('draws a second dataset in the given colour with the given label and a legend', () => {
    renderPair(true)
    const canvas = screen.getByTestId('bar-chart')
    expect(canvas).toHaveAttribute('data-dataset-count', '2')
    expect(canvas).toHaveAttribute('data-legend', 'true')
    const datasets = JSON.parse(canvas.getAttribute('data-datasets') ?? '[]')
    expect(datasets[0].label).toBe('Opens')
    expect(datasets[1].label).toBe('Unique users')
    expect(datasets[1].backgroundColor).toBe('#f97316')
  })

  it('keeps a null in either series as null, never 0', () => {
    renderPair(true)
    const datasets = JSON.parse(
      screen.getByTestId('bar-chart').getAttribute('data-datasets') ?? '[]'
    )
    expect(datasets[0].data).toEqual([5, null])
    expect(datasets[1].data).toEqual([3, null])
  })

  it('names each series in its own tooltip line', () => {
    renderPair(true)
    const lines = JSON.parse(
      screen.getByTestId('bar-chart').getAttribute('data-tooltip-lines') ?? '[]'
    )
    expect(lines[0]).toContain('Opens: 5')
    expect(lines[1]).toContain('Unique users: 3')
  })

  it('shows every series in the tooltip for the hovered bucket, not only the nearest bar', () => {
    renderPair(true)
    const canvas = screen.getByTestId('bar-chart')
    expect(JSON.parse(canvas.getAttribute('data-interaction') ?? 'null')).toEqual({
      mode: 'index',
      intersect: false,
    })
  })

  it('keeps the default interaction with one series', () => {
    renderPair(false)
    expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-interaction', 'null')
  })

  it('activates both datasets of a bucket for the keyboard tooltip', () => {
    expect(activeElementsFor(3, 1)).toEqual([{ datasetIndex: 0, index: 3 }])
    expect(activeElementsFor(3, 2)).toEqual([
      { datasetIndex: 0, index: 3 },
      { datasetIndex: 1, index: 3 },
    ])
  })

  it('names the week in the tooltip title and the keyboard instructions in the weekly view', () => {
    render(
      <BarChartWidget
        title="Opens and unique users per week"
        labelField="date"
        valueField="opens"
        yAxisLabel="opens"
        dataOverride={pairOverride(rows)}
        bucketUnit="week"
        keyboardDataPoints={[{ label: 'Week of November 1, 2026', value: '5 opens' }]}
      />
    )
    expect(screen.getByTestId('bar-chart').getAttribute('data-tooltip-title')).toMatch(/^Week of /)
    expect(screen.getByText(/inspect weekly values.*first week.*last week/)).toBeInTheDocument()
  })

  it('keeps the daily wording and plain date title by default', () => {
    render(
      <BarChartWidget
        title="Opens per day"
        labelField="date"
        valueField="opens"
        yAxisLabel="opens"
        dataOverride={pairOverride(rows)}
        keyboardDataPoints={[{ label: 'Sunday, November 1, 2026', value: '5 opens' }]}
      />
    )
    expect(screen.getByTestId('bar-chart').getAttribute('data-tooltip-title')).not.toMatch(
      /^Week of /
    )
    expect(screen.getByText(/inspect daily values.*first day.*last day/)).toBeInTheDocument()
  })
})
