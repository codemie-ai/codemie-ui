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

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { TabularMetricType } from '@/types/analytics'

import InsightsTab from '../InsightsTab'

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn(),
}))

vi.mock('@/components/form/Select', () => ({
  default: () => <div />,
}))

vi.mock('../widgets/DonutChartWidget', () => ({
  default: ({
    metricType,
    title,
    labelField,
    valueField,
    emptyStateLabel,
    legendPosition,
  }: Record<string, string>) => (
    <div
      data-testid={`donut-${metricType}`}
      data-title={title}
      data-label={labelField}
      data-value={valueField}
      data-empty={emptyStateLabel}
      data-legend-position={legendPosition}
    />
  ),
}))

vi.mock('../widgets/MetricsWidget', () => ({
  default: () => <div />,
}))

vi.mock('../widgets/StackedBarChartWidget', () => ({
  default: () => <div />,
}))

vi.mock('../widgets/TableWidget', () => ({
  default: ({ title }: { title: string }) => <div>{title}</div>,
}))

vi.mock('../../hosted-apps/HostedAppsUsageWidget', () => ({
  default: () => <div data-testid="hosted-usage-widget" />,
}))

vi.mock('../RoutingAnalyticsSection', () => ({
  default: () => <div data-testid="routing-analytics-section" />,
}))

vi.mock('../HeadroomAnalyticsSection', () => ({
  default: () => <div data-testid="headroom-analytics-section" />,
}))

afterEach(cleanup)

const enableOnly = (enabledFlag: string) =>
  vi.mocked(useFeatureFlag).mockImplementation((name: string) => [name === enabledFlag, true])

describe('InsightsTab', () => {
  it('shows the legend below the chart for the LLM Usage donuts only', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])

    render(<InsightsTab filters={{}} />)

    const bottom = [
      TabularMetricType.LLMS_USAGE,
      TabularMetricType.CLI_LLMS,
      TabularMetricType.LLMS_EXPENSES,
    ]
    bottom.forEach((m) =>
      expect(screen.getByTestId(`donut-${m}`)).toHaveAttribute('data-legend-position', 'bottom')
    )
    document
      .querySelectorAll('[data-testid^="donut-"]')
      .forEach((el) =>
        expect(el.getAttribute('data-legend-position') === 'bottom').toBe(
          bottom.some((m) => el.getAttribute('data-testid') === `donut-${m}`)
        )
      )
  })

  it('hides routing analytics when its feature flag is disabled', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])

    render(<InsightsTab filters={{}} />)

    expect(screen.queryByTestId('routing-analytics-section')).not.toBeInTheDocument()
  })

  it('shows routing analytics when its feature flag is enabled', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true, true])

    render(<InsightsTab filters={{}} />)

    expect(screen.getByTestId('routing-analytics-section')).toBeInTheDocument()
  })

  it('shows Context Compression only when the Headroom flag is on', () => {
    enableOnly(FEATURE_FLAGS.HEADROOM)

    render(<InsightsTab filters={{}} />)

    expect(screen.getByText('Context Compression')).toBeInTheDocument()
    expect(screen.getByTestId('headroom-analytics-section')).toBeInTheDocument()
    expect(screen.queryByTestId('routing-analytics-section')).not.toBeInTheDocument()
  })

  it('hides Context Compression when only the routing flag is on', () => {
    enableOnly(FEATURE_FLAGS.ROUTING_ANALYTICS)

    render(<InsightsTab filters={{}} />)

    expect(screen.getByTestId('routing-analytics-section')).toBeInTheDocument()
    expect(screen.queryByText('Context Compression')).not.toBeInTheDocument()
    expect(screen.queryByTestId('headroom-analytics-section')).not.toBeInTheDocument()
  })

  it('renders the Top LLMs by Cost donut chart with cost values', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])

    render(<InsightsTab filters={{}} />)

    const chart = screen.getByTestId(`donut-${TabularMetricType.LLMS_EXPENSES}`)
    expect(chart).toHaveAttribute('data-title', 'Top LLMs by Cost')
    expect(chart).toHaveAttribute('data-label', 'model_name')
    expect(chart).toHaveAttribute('data-value', 'total_cost_usd')
  })

  it('explains missing cost when a client source is selected', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])

    render(<InsightsTab filters={{ client_source: 'codemie-cli' }} />)

    expect(screen.getByTestId(`donut-${TabularMetricType.LLMS_EXPENSES}`)).toHaveAttribute(
      'data-empty',
      'Cost is not available for the selected client source'
    )
  })

  it('keeps the default empty state when no client source is selected', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])

    render(<InsightsTab filters={{}} />)

    expect(screen.getByTestId(`donut-${TabularMetricType.LLMS_EXPENSES}`)).not.toHaveAttribute(
      'data-empty'
    )
  })

  describe('hosted usage widget', () => {
    const mockFlags = (hosted: boolean, loaded = true) =>
      vi
        .mocked(useFeatureFlag)
        .mockImplementation((flag: string) =>
          flag === 'features:hostedApplications' ? [hosted, loaded] : [false, true]
        )

    it('is hidden when hosted applications are off', () => {
      mockFlags(false)
      render(<InsightsTab filters={{}} />)
      expect(screen.queryByTestId('hosted-usage-widget')).not.toBeInTheDocument()
    })

    it('is hidden while the flag is still unresolved', () => {
      mockFlags(false, false)
      render(<InsightsTab filters={{}} />)
      expect(screen.queryByTestId('hosted-usage-widget')).not.toBeInTheDocument()
    })

    it('sits in its own section right after Workflows when hosted applications are on', () => {
      mockFlags(true)
      render(<InsightsTab filters={{}} />)
      const workflowsSection = screen.getByText('Workflows').closest('section')
      expect(workflowsSection?.nextElementSibling).toContainElement(
        screen.getByTestId('hosted-usage-widget')
      )
    })
  })
})
