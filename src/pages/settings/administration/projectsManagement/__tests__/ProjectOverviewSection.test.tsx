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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'

import { OverviewMetricType } from '@/types/analytics'
import { ProjectDetail } from '@/types/entity/projectManagement'

import ProjectOverviewSection from '../ProjectOverviewSection'

const { mockPush, mockFetchSummaries, featureFlagState } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockFetchSummaries: vi.fn(),
  featureFlagState: { enabled: false },
}))

// helpers.ts imports @/router which cascades into the a2ui build-time failure.
vi.mock('@/utils/helpers', () => ({
  formatDateTime: (d: string | null) => d ?? '',
  pluralize: (n: number, word: string) => (n === 1 ? word : `${word}s`),
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: () => [featureFlagState.enabled, true] as [boolean, boolean],
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ push: mockPush }),
}))

vi.mock('@/store/projectBudgets', () => ({
  projectBudgetsStore: { listProjectBudgets: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@/store/user', () => ({
  userStore: { getUserById: vi.fn().mockRejectedValue(new Error('not found')) },
}))

vi.mock('@/store/analytics', () => ({
  analyticsStore: { fetchSummaries: mockFetchSummaries },
}))

vi.mock('@/pages/analytics/components/widgets/SpendingProgressBar', () => ({
  default: () => <div />,
}))

const controlProps = vi.fn()
vi.mock('../ProjectBudgetsSection', () => ({
  ProjectBudgetManagementControl: (props: Record<string, unknown>) => {
    controlProps(props)
    return <div />
  },
}))

const renderOverview = (overrides: Partial<ProjectDetail> = {}) =>
  render(
    <ProjectOverviewSection
      project={
        {
          name: 'p1',
          project_type: 'shared',
          user_count: 1,
          admin_count: 1,
          members: [],
          ...overrides,
        } as ProjectDetail
      }
      onCostCenterOpen={vi.fn()}
      budgetsAccess="view"
      canViewBudgets={false}
    />
  )

mockFetchSummaries.mockResolvedValue(null)

afterEach(() => {
  vi.useRealTimers()
  mockPush.mockClear()
  mockFetchSummaries.mockClear()
  featureFlagState.enabled = false
})

describe('ProjectOverviewSection - no-budget analytics period (EPMCDME-16642)', () => {
  const monthStart = () => new Date(2026, 9, 1).toISOString()

  it('opens Analytics from "View analytics" with start of the current month and no end_date/time_period', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 30, 12))
    renderOverview({})

    fireEvent.click(screen.getByRole('button', { name: 'View analytics' }))

    expect(mockPush).toHaveBeenCalledTimes(1)
    const { query } = mockPush.mock.calls[0][0]
    expect(query).toEqual({ projects: ['p1'], start_date: monthStart() })
    expect(query).not.toHaveProperty('end_date')
    expect(query).not.toHaveProperty('time_period')
  })

  it('fetches the routing summary with start of the current month and no end_date/time_period', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 30, 12))
    featureFlagState.enabled = true
    renderOverview({})

    await waitFor(() => expect(mockFetchSummaries).toHaveBeenCalled())
    expect(mockFetchSummaries).toHaveBeenCalledWith(OverviewMetricType.ROUTING_SUMMARY, {
      projects: ['p1'],
      start_date: monthStart(),
    })
  })
})

describe('ProjectOverviewSection - CLI Analytics status (EPMCDME-16025)', () => {
  it('O1 shows "Enabled" when the project carries cli_analytics_enabled: true', () => {
    renderOverview({ cli_analytics_enabled: true })

    expect(screen.getByText('AI Attribution')).toBeTruthy()
    expect(screen.getByText('Enabled', { selector: 'div' })).toBeTruthy()
  })

  it('O1 shows "Disabled" when the project carries cli_analytics_enabled: false', () => {
    renderOverview({ cli_analytics_enabled: false })

    const label = screen.getByText('AI Attribution')
    expect(label.nextElementSibling?.textContent).toBe('Disabled')
  })

  it('O2 renders no status when the key is absent', () => {
    renderOverview({})

    expect(screen.queryByText('AI Attribution')).toBeNull()
  })

  it('O3 shows "Disabled" for a personal project carrying false', () => {
    renderOverview({ project_type: 'personal', cli_analytics_enabled: false })

    const label = screen.getByText('AI Attribution')
    expect(label.nextElementSibling?.textContent).toBe('Disabled')
  })

  it('O4 shows "Enabled" for true', () => {
    renderOverview({ cli_analytics_enabled: true })

    const label = screen.getByText('AI Attribution')
    expect(label.nextElementSibling?.textContent).toBe('Enabled')
  })
})

describe('ProjectOverviewSection budget period spend', () => {
  it('shows no retired lifetime figure', async () => {
    render(
      <ProjectOverviewSection
        project={
          {
            name: 'p1',
            project_type: 'shared',
            user_count: 1,
            admin_count: 1,
            members: [],
            spending: {
              current_spending: 4,
              budget_reset_at: null,
              time_until_reset: null,
              budget_limit: null,
              total: null,
            },
          } as ProjectDetail
        }
        onCostCenterOpen={vi.fn()}
        budgetsAccess="view"
        canViewBudgets
      />
    )

    expect(await screen.findByText('$4.00')).toBeInTheDocument()
    expect(screen.queryByText(/lifetime spend/i)).not.toBeInTheDocument()
  })
})

describe('ProjectOverviewSection budget figures without budget access', () => {
  it('hides budget figures, member spend limits and the active budgets section', () => {
    renderOverview({
      enforce_member_spend_limits: true,
      spending: {
        current_spending: 4,
        budget_reset_at: '2026-12-01T00:00:00Z',
        time_until_reset: '3 days',
        budget_limit: 10,
        total: 4,
        spend_partial: false,
        spend_missing_amount: 0,
      },
    } as Partial<ProjectDetail>)

    for (const label of [
      'Total budget',
      'Budget period spend',
      'Budget reset',
      'Time until reset',
      'Reset period',
      'Member spend limits',
    ]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
    expect(screen.queryByText('Active budgets')).not.toBeInTheDocument()
  })
})

describe('ProjectOverviewSection budget name prefill (EPMCDME-18148)', () => {
  const renderWithBudgets = (overrides: Partial<ProjectDetail>) =>
    render(
      <ProjectOverviewSection
        project={
          {
            name: 'my-team',
            project_type: 'shared',
            user_count: 1,
            admin_count: 1,
            members: [],
            ...overrides,
          } as ProjectDetail
        }
        onCostCenterOpen={vi.fn()}
        budgetsAccess="full"
        canViewBudgets
      />
    )

  it('passes the project name, not the display name', () => {
    renderWithBudgets({ display_name: 'My Team Project' })

    expect(controlProps.mock.calls.at(-1)![0].prefillName).toBe('my-team')
  })

  it('caps the project name at 100 characters', () => {
    renderWithBudgets({ name: 'x'.repeat(150) })

    expect(controlProps.mock.calls.at(-1)![0].prefillName).toBe('x'.repeat(100))
  })
})
