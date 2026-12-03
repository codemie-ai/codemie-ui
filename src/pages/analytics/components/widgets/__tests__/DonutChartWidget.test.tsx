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

import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { TabularMetricType } from '@/types/analytics'
import type { TabularResponse } from '@/types/analytics'

import DonutChartWidget from '../DonutChartWidget'

vi.mock('react-chartjs-2', () => ({
  Doughnut: () => <canvas data-testid="donut-chart" />,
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

const emptyOverride: TabularResponse = {
  data: { columns: [], rows: [] },
  metadata: { timestamp: '', data_as_of: '' },
  pagination: { page: 0, per_page: 100, total_count: 0, has_more: false },
}

describe('DonutChartWidget — empty response', () => {
  it('renders a "No data available" empty state instead of a chart or crashing', () => {
    render(
      <DonutChartWidget
        metricType={TabularMetricType.TOOLS_USAGE}
        title="Tools usage"
        labelField="tool"
        valueField="count"
        dataOverride={emptyOverride}
      />
    )
    expect(screen.getByText('No data available')).toBeInTheDocument()
    expect(screen.queryByTestId('donut-chart')).not.toBeInTheDocument()
    expect(screen.queryByText('undefined')).not.toBeInTheDocument()
    expect(screen.queryByText('NaN')).not.toBeInTheDocument()
  })
})

describe('DonutChartWidget — null cost values', () => {
  it('shows the empty state (not a chart or NaN) when every value is null or missing', () => {
    const nullCosts: TabularResponse = {
      ...emptyOverride,
      data: {
        columns: [{ id: 'total_cost_usd', label: 'Cost', type: 'number', format: 'currency' }],
        rows: [{ model_name: 'gpt-5', total_cost_usd: null }, { model_name: 'claude-4-5-sonnet' }],
      },
    } as TabularResponse
    render(
      <DonutChartWidget
        metricType={TabularMetricType.LLMS_EXPENSES}
        title="Top LLMs by Cost"
        labelField="model_name"
        valueField="total_cost_usd"
        emptyStateLabel="Cost is not available for the selected client source"
        dataOverride={nullCosts}
      />
    )
    expect(
      screen.getByText('Cost is not available for the selected client source')
    ).toBeInTheDocument()
    expect(screen.queryByTestId('donut-chart')).not.toBeInTheDocument()
    expect(screen.queryByText('NaN')).not.toBeInTheDocument()
  })
})

describe('DonutChartWidget — legendPosition', () => {
  const withData = {
    ...emptyOverride,
    data: {
      columns: [{ id: 'count', label: 'Count', type: 'number' }],
      rows: [{ tool: 'a', count: 3 }],
    },
  } as TabularResponse
  const renderWidget = (legendPosition?: 'right' | 'bottom') =>
    render(
      <DonutChartWidget
        metricType={TabularMetricType.TOOLS_USAGE}
        title="Tools usage"
        labelField="tool"
        valueField="count"
        dataOverride={withData}
        legendPosition={legendPosition}
      />
    ).getByTestId('donut-content')

  it('stacks the legend below with a 400-600px height range in bottom mode', () => {
    const el = renderWidget('bottom')
    expect(el).toHaveClass(
      'flex-col',
      'min-h-donut-stacked',
      'max-h-donut-stacked',
      'overflow-hidden'
    )
    expect(el).not.toHaveClass('h-[400px]')
  })

  it('caps the chart height in bottom mode so the legend stays visible', () => {
    const chart = renderWidget('bottom').firstElementChild
    expect(chart).toHaveClass('max-h-72', 'shrink-0')
  })

  it('keeps the fixed 400px right-legend layout by default', () => {
    const el = renderWidget()
    expect(el).toHaveClass('h-[400px]')
    expect(el).not.toHaveClass('flex-col')
    expect(el).not.toHaveClass('min-h-donut-stacked')
    expect(el).not.toHaveClass('max-h-donut-stacked')
  })
})
