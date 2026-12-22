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

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type ButtonComponent from '@/components/Button'
import type { TableProps } from '@/components/Table/Table'
import type NameLinkCellComponent from '@/pages/settings/administration/components/NameLinkCell'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import type { Project } from '@/types/entity/project'
import type { FilterOption } from '@/types/filters'
import ProjectsManagementFull from '../ProjectsManagementFull'

type TestTableProps = Pick<
  TableProps<Project>,
  'items' | 'columnDefinitions' | 'customRenderColumns'
>
type TestButtonProps = Pick<ComponentProps<typeof ButtonComponent>, 'children' | 'onClick'>
// Select is generic and its props type is not exported, so the double declares the subset it reads.
interface TestSelectProps {
  id?: string
  value?: string | number | null
  onChangeValue?: (value: string | null) => void
  options: FilterOption[]
}
type TestNameLinkCellProps = Pick<ComponentProps<typeof NameLinkCellComponent>, 'children'>

const flags = vi.hoisted(() => ({ cliAnalytics: true }))

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn() },
}))

// Real storage (tests/setup/unit.ts mocks it) so a stored filter is read on mount.
vi.mock('@/utils/storage', async (importOriginal) => importOriginal())

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn((flag: string) => [
    flag === 'features:cliAnalytics' ? flags.cliAnalytics : false,
    true,
  ]),
  useBudgetManagementEnabled: vi.fn(() => [false, true]),
}))

vi.mock('@/components/Table', () => ({
  default: ({ items, columnDefinitions, customRenderColumns = {} }: TestTableProps) => (
    <div data-testid="projects-table">
      <div data-testid="headers">
        {columnDefinitions.map((c) => (typeof c.label === 'string' ? c.label : '')).join('|')}
      </div>
      {items.map((item, index) => (
        <div key={item.name} data-testid={`row-${item.name}`}>
          {columnDefinitions.some((c) => c.key === 'cli_analytics_enabled') &&
            customRenderColumns.cli_analytics_enabled(item, index)}
        </div>
      ))}
    </div>
  ),
}))

vi.mock('@/pages/settings/administration/components/NameLinkCell', () => ({
  default: ({ children }: TestNameLinkCellProps) => <div>{children}</div>,
}))
vi.mock('@/pages/settings/administration/components/BudgetSpendCell', () => ({
  default: () => null,
}))
vi.mock('@/pages/settings/administration/projectsManagement/ProjectResourceCounters', () => ({
  default: () => null,
}))
vi.mock('@/pages/settings/administration/projectsManagement/ProjectModal', () => ({
  default: () => null,
}))
vi.mock('@/components/ConfirmationModal', () => ({ default: () => null }))
vi.mock('@/components/NavigationMore/NavigationMore', () => ({
  default: () => null,
  NavigationItem: {},
}))
vi.mock('@/components/InfoWarning', () => ({ default: () => null }))
vi.mock('@/components/Button', () => ({
  default: ({ children, onClick }: TestButtonProps) => (
    <button onClick={onClick}>{children}</button>
  ),
}))
vi.mock('@/components/form/Select', () => ({
  default: ({ id, value, onChangeValue, options }: TestSelectProps) => (
    <select
      data-testid={id}
      value={value ?? undefined}
      onChange={(e) => onChangeValue?.(e.target.value)}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))

const STORAGE_KEY = 'user-1_filters_projects'

const lastCall = () => vi.mocked(projectsStore.indexProjects).mock.calls.at(-1)!

describe('ProjectsManagementFull - AI Attribution (EPMCDME-18061)', () => {
  beforeEach(() => {
    flags.cliAnalytics = true
    localStorage.clear()
    userStore.user = {
      userId: 'user-1',
      isAdmin: true,
      applications: [],
      applicationsAdmin: [],
    } as any
    projectsStore.projects = [
      { id: 'on', name: 'on', cli_analytics_enabled: true },
      { id: 'off', name: 'off', cli_analytics_enabled: false },
      { id: 'na', name: 'na' },
    ] as any
    projectsStore.pagination = { page: 0, perPage: 10, totalPages: 0, totalCount: 0 }
    vi.spyOn(projectsStore, 'indexProjects').mockResolvedValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows Enabled, Disabled and N/A with a tooltip for an absent value', () => {
    render(<ProjectsManagementFull />)

    expect(screen.getByTestId('headers')).toHaveTextContent('AI Attribution')
    expect(screen.getByTestId('row-on')).toHaveTextContent('Enabled')
    expect(screen.getByTestId('row-off')).toHaveTextContent('Disabled')
    const na = screen.getByTestId('row-na')
    expect(na).toHaveTextContent('N/A')
    expect(na).not.toHaveTextContent('Disabled')
    const trigger = within(na).getByRole('button', {
      name: "N/A. You don't have access to this setting",
    })
    expect(trigger).toHaveAttribute('data-tooltip-id', 'react-tooltip')
    expect(trigger).toHaveAttribute('data-tooltip-content', "You don't have access to this setting")
  })

  it('requests enabled-only projects from page 0 and clears on All projects', () => {
    render(<ProjectsManagementFull />)
    expect(lastCall()[6]?.cliAnalyticsEnabled).toBeUndefined()

    fireEvent.change(screen.getByTestId('ai-attribution-filter'), { target: { value: 'enabled' } })
    expect(lastCall()[0]).toBe(0)
    expect(lastCall()[6]?.cliAnalyticsEnabled).toBe(true)

    fireEvent.change(screen.getByTestId('ai-attribution-filter'), { target: { value: 'all' } })
    expect(lastCall()[6]?.cliAnalyticsEnabled).toBeUndefined()
  })

  it('searches from page 0 without a sort after the debounce', () => {
    vi.useFakeTimers()
    try {
      render(<ProjectsManagementFull />)
      fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'abc' } })
      act(() => {
        vi.advanceTimersByTime(500)
      })

      const call = lastCall()
      expect(call[0]).toBe(0)
      expect(call[2]).toBe('abc')
      expect(call[3]).toBeUndefined()
      expect(call[4]).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the filter when Clear All is pressed', () => {
    render(<ProjectsManagementFull />)
    fireEvent.change(screen.getByTestId('ai-attribution-filter'), { target: { value: 'enabled' } })
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'x' } })
    fireEvent.click(screen.getByText('Clear All'))

    expect(screen.getByTestId('ai-attribution-filter')).toHaveValue('enabled')
  })

  it('shows neither column nor control and never sends the option when the flag is off', async () => {
    flags.cliAnalytics = false
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cli_analytics: 'enabled' }))
    render(<ProjectsManagementFull />)
    await act(async () => {})

    expect(screen.getByTestId('headers')).not.toHaveTextContent('AI Attribution')
    expect(screen.queryByTestId('ai-attribution-filter')).not.toBeInTheDocument()
    vi.mocked(projectsStore.indexProjects).mock.calls.forEach((call) =>
      expect(call[6]?.cliAnalyticsEnabled).toBeUndefined()
    )
  })

  describe.each([
    ['a plain member', { isAdmin: false, applicationsAdmin: [] }],
    ['an auditor', { isAdmin: false, isAuditor: true, applicationsAdmin: [] }],
  ])('for %s', (_label, role) => {
    it('hides the column and filter and never sends the stored filter', async () => {
      userStore.user = { userId: 'user-1', applications: [], ...role } as any
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ cli_analytics: 'enabled' }))
      render(<ProjectsManagementFull />)
      await act(async () => {})

      expect(screen.getByTestId('headers')).not.toHaveTextContent('AI Attribution')
      expect(screen.queryByTestId('ai-attribution-filter')).not.toBeInTheDocument()
      vi.mocked(projectsStore.indexProjects).mock.calls.forEach((call) =>
        expect(call[6]?.cliAnalyticsEnabled).toBeUndefined()
      )
    })
  })

  it.each([
    ['a maintainer', { isAdmin: false, isMaintainer: true, applicationsAdmin: [] }],
    ['a project admin', { isAdmin: false, applicationsAdmin: ['on'] }],
  ])('shows the column and filter for %s, keeping N/A for hidden rows', (_label, role) => {
    userStore.user = { userId: 'user-1', applications: [], ...role } as any
    render(<ProjectsManagementFull />)

    expect(screen.getByTestId('headers')).toHaveTextContent('AI Attribution')
    expect(screen.getByTestId('ai-attribution-filter')).toBeInTheDocument()
    expect(screen.getByTestId('row-na')).toHaveTextContent('N/A')
  })
})
