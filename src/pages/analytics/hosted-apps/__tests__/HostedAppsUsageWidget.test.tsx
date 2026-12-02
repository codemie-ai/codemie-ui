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

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { analyticsStore } from '@/store/analytics'
import { ColumnType, TimePeriod, type TabularResponse } from '@/types/analytics'

import HostedAppsUsageWidget from '../HostedAppsUsageWidget'

const COLUMNS = [
  { id: 'app_id', label: 'Application ID', type: ColumnType.STRING },
  { id: 'name', label: 'Application', type: ColumnType.STRING },
  { id: 'project', label: 'Project', type: ColumnType.STRING },
  { id: 'owner', label: 'Owner', type: ColumnType.STRING },
  { id: 'opens', label: 'Opens', type: ColumnType.NUMBER },
  { id: 'unique_users', label: 'Unique users', type: ColumnType.NUMBER },
  { id: 'manageable', label: 'Viewer manages the application', type: ColumnType.BOOLEAN },
]

const response = (
  rows: Record<string, string | number | boolean | null>[] | null = null,
  totalCount = 1
): TabularResponse => ({
  data: {
    columns: COLUMNS,
    rows: rows ?? [
      {
        app_id: 'a1',
        name: 'Sales Portal',
        project: 'proj-x',
        owner: 'Jane Doe',
        opens: 12,
        unique_users: 5,
        manageable: true,
      },
    ],
  },
  metadata: { timestamp: '', data_as_of: '' },
  pagination: { page: 0, per_page: 10, total_count: totalCount, has_more: false },
})

const renderWidget = (filters = {}) =>
  render(
    <MemoryRouter>
      <HostedAppsUsageWidget filters={filters} />
    </MemoryRouter>
  )

describe('HostedAppsUsageWidget', () => {
  let fetchList: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchList = vi.spyOn(analyticsStore, 'fetchHostedAppsUsage').mockResolvedValue(response())
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('does not claim that any filter is ignored', async () => {
    renderWidget()
    await screen.findByText('Sales Portal')
    expect(screen.queryByText(/do not apply/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Follows the time filter only/i)).not.toBeInTheDocument()
  })

  it('passes every Insights filter through with the sort and page', async () => {
    const filters = { time_period: TimePeriod.LAST_7_DAYS, users: ['a@b.c'], projects: ['p'] }
    renderWidget(filters)
    await screen.findByText('Sales Portal')
    expect(fetchList).toHaveBeenCalledWith({ ...filters, sort: 'opens', page: 0, per_page: 10 })
  })

  it('sends a custom range as given', async () => {
    const range = { start_date: '2026-11-01T00:00:00Z', end_date: '2026-11-10T00:00:00Z' }
    renderWidget(range)
    await screen.findByText('Sales Portal')
    expect(fetchList).toHaveBeenCalledWith({ ...range, sort: 'opens', page: 0, per_page: 10 })
  })

  it('does not refetch for an equal filter object', async () => {
    const { rerender } = renderWidget({ users: ['x'] })
    await screen.findByText('Sales Portal')
    rerender(
      <MemoryRouter>
        <HostedAppsUsageWidget filters={{ users: ['x'] }} />
      </MemoryRouter>
    )
    expect(fetchList).toHaveBeenCalledTimes(1)
  })

  it('refetches from page 0 when the user filter changes after paging', async () => {
    fetchList.mockResolvedValue(response(null, 25))
    const { rerender } = renderWidget({ users: ['x'] })
    await screen.findByText('Sales Portal')
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
    )
    fetchList.mockClear()

    rerender(
      <MemoryRouter>
        <HostedAppsUsageWidget filters={{ users: ['y'] }} />
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith({
        users: ['y'],
        sort: 'opens',
        page: 0,
        per_page: 10,
      })
    )
    expect(fetchList).toHaveBeenCalledTimes(1)
  })

  it('clears the previous selection while a new filter request is in flight', async () => {
    fetchList.mockResolvedValueOnce(response())
    const { rerender } = renderWidget({ users: ['x'] })
    await screen.findByText('Sales Portal')

    // The replacement request never resolves, so the old rows must disappear, not linger.
    fetchList.mockImplementationOnce(() => new Promise<TabularResponse | null>(() => {}))
    rerender(
      <MemoryRouter>
        <HostedAppsUsageWidget filters={{ users: ['y'] }} />
      </MemoryRouter>
    )

    await waitFor(() => expect(screen.queryByText('Sales Portal')).not.toBeInTheDocument())
  })

  it('sorts by unique users from page 0 when its header is clicked', async () => {
    renderWidget()
    await screen.findByText('Sales Portal')
    await userEvent.click(screen.getByRole('button', { name: /Unique users/ }))
    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith({ sort: 'unique_users', page: 0, per_page: 10 })
    )
  })

  it('goes to the next page with the same page size', async () => {
    fetchList.mockResolvedValue(response(null, 25))
    renderWidget()
    await screen.findByText('Sales Portal')

    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))

    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith({ sort: 'opens', page: 1, per_page: 10 })
    )
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
  })

  it('returns to page 0 and requests the new size when the page size changes after paging', async () => {
    fetchList.mockResolvedValue(response(null, 60))
    renderWidget()
    await screen.findByText('Sales Portal')
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
    )

    fireEvent.click(document.querySelector('#per-page') as HTMLElement)
    fireEvent.click(screen.getByLabelText('25'))

    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith({ sort: 'opens', page: 0, per_page: 25 })
    )
  })

  it('opens no details modal; a managed app name links to its details page', async () => {
    renderWidget()
    const link = await screen.findByRole('link', { name: 'Sales Portal' })
    expect(link).toHaveAttribute('href', '/apps/a1')
    await userEvent.click(link)
    expect(screen.queryByText('Hosted application usage')).not.toBeInTheDocument()
  })

  it('shows an app the viewer cannot manage as plain text', async () => {
    fetchList.mockResolvedValue(
      response([
        {
          app_id: 'a2',
          name: 'Other App',
          project: 'p',
          owner: 'Bob',
          opens: 1,
          unique_users: 1,
          manageable: false,
        },
      ])
    )
    renderWidget()
    expect(await screen.findByText('Other App')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Other App' })).not.toBeInTheDocument()
  })

  it('shows placeholders for an app with redacted details', async () => {
    fetchList.mockResolvedValue(
      response([
        {
          app_id: 'a3',
          name: null,
          project: null,
          owner: null,
          opens: 3,
          unique_users: 2,
          manageable: false,
        },
      ])
    )
    renderWidget()

    const app = await screen.findByText('Private application')
    const row = app.closest('tr')
    if (!row) throw new Error('Expected the redacted application to be in a table row')
    expect(within(row).getAllByText('—')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Private application' })).not.toBeInTheDocument()
  })

  it('shows an empty-scope message when there are no apps', async () => {
    fetchList.mockResolvedValue(response([], 0))
    renderWidget()
    expect(await screen.findByText('No hosted applications in your scope.')).toBeInTheDocument()
  })
})
