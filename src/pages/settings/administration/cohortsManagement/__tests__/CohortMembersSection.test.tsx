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
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { COHORTS_MANAGEMENT_MEMBERS } from '@/constants/routes'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { cohortsStore, EnrichmentUser } from '@/store/cohorts'

import CohortDetailsPage from '../CohortDetailsPage'
import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

// Real snapshots: the table must re-render when a load lands in the store.
vi.unmock('valtio')

vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))

vi.mock('@/components/Table', () => ({
  default: ({
    items,
    columnDefinitions,
    selected,
    onSelectRow,
    pagination,
    perPageOptions,
    onPaginationChange,
    loading,
  }: any) => (
    <div>
      {loading && <div>Loading members</div>}
      <div data-testid="total">{pagination.totalCount}</div>
      <div data-testid="per-page-options">{perPageOptions.map((o: any) => o.value).join(',')}</div>
      <div data-testid="columns">{columnDefinitions.map((c: any) => c.key).join(',')}</div>
      <div data-testid="selectable">{String(Boolean(onSelectRow || selected))}</div>
      {items.map((item: any) => (
        <div key={item.email}>{item.name}</div>
      ))}
      <button type="button" onClick={() => onPaginationChange(pagination.page + 1)}>
        next page
      </button>
      <button type="button" onClick={() => onPaginationChange(0, 100)}>
        per page 100
      </button>
    </div>
  ),
}))

const member = (n: number): EnrichmentUser => ({
  email: `m${n}@x.com`,
  first_name: `First${n}`,
  last_name: `Last${n}`,
  country: 'PL',
  job_title: 'Dev',
  primary_skill: 'Java',
  job_title_group: 'Eng',
})

const loaded = (id: string, params: unknown) => ({ cohortId: id, query: JSON.stringify(params) })

const lastParams = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.at(-1)! as any[]

describe('CohortDetailsPage, Members tab', () => {
  let loadSpy: ReturnType<typeof vi.spyOn>
  let getCohortSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
    vi.mocked(useVueRouter).mockReturnValue({
      ...mockRouterState,
      name: COHORTS_MANAGEMENT_MEMBERS,
      params: { cohortId: 'c1' },
    } as never)
    cohortsStore.members = []
    cohortsStore.membersTotal = 0
    cohortsStore.membersError = null
    cohortsStore.membersLoaded = null
    loadSpy = vi.spyOn(cohortsStore, 'loadMembers').mockImplementation(async (id, params) => {
      cohortsStore.members = [member(1), member(2)]
      cohortsStore.membersTotal = 40
      cohortsStore.membersError = null
      cohortsStore.membersLoaded = loaded(id, params)
    })
    getCohortSpy = vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue({
      id: 'c1',
      name: 'Java UA',
      type: 'custom',
      attributes: {},
      member_count: 40,
      models: null,
      status: 'Ready',
      failure_reason: null,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const flush = () =>
    new Promise<void>((resolve) => {
      queueMicrotask(resolve)
    })

  const renderPage = async () => {
    await act(async () => {
      render(<CohortDetailsPage />)
    })
    await act(flush)
  }

  const click = async (element: HTMLElement) => {
    await act(async () => {
      fireEvent.click(element)
    })
    await act(flush)
  }

  it('shows a read-only members table with the count, the total and the user columns', async () => {
    await renderPage()
    expect(loadSpy).toHaveBeenCalled()
    expect(lastParams(loadSpy)[0]).toBe('c1')
    expect(lastParams(loadSpy)[1]).toMatchObject({ page: 0, per_page: 50 })
    expect(screen.getByRole('heading', { level: 2, name: 'Cohort members' })).toBeInTheDocument()
    expect(screen.getByText('40 cohort members')).toBeInTheDocument()
    expect(screen.getByText('First1 Last1')).toBeInTheDocument()
    expect(screen.getByTestId('total')).toHaveTextContent('40')
    expect(screen.getByTestId('per-page-options')).toHaveTextContent('10,20,50,100')
    expect(screen.getByTestId('columns')).toHaveTextContent('user,country,job_title')
    expect(screen.getByTestId('selectable')).toHaveTextContent('false')
    // Only the page header edits the cohort; the table itself has no actions.
    expect(
      screen
        .getAllByRole('button', { name: /add|remove|delete|edit/i })
        .map((button) => button.textContent)
    ).toEqual(['Edit Cohort'])
    expect(useCohortStatusWatch).toHaveBeenCalled()
  })

  it('re-queries on pagination changes', async () => {
    await renderPage()
    await click(screen.getByText('next page'))
    expect(lastParams(loadSpy)[1]).toMatchObject({ page: 1, per_page: 50 })
    await click(screen.getByText('per page 100'))
    expect(lastParams(loadSpy)[1]).toMatchObject({ page: 0, per_page: 100 })
  })

  it('searches after a debounce and resets to the first page', async () => {
    await renderPage()
    await click(screen.getByText('next page'))
    vi.useFakeTimers()
    loadSpy.mockImplementation(async (id: string, params: unknown) => {
      cohortsStore.members = [member(1)]
      cohortsStore.membersTotal = 3
      cohortsStore.membersLoaded = loaded(id, params)
    })
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: ' ann ' } })
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    vi.useRealTimers()
    await act(flush)
    expect(lastParams(loadSpy)[1]).toMatchObject({ page: 0, q: 'ann' })
    expect(screen.getByText('40 cohort members · 3 match')).toBeInTheDocument()
  })

  it.each([
    [
      'Creating',
      null,
      'Members are being resolved',
      'The list appears here when the cohort is ready.',
    ],
    ['Failed', 'interrupted', 'Members could not be resolved', 'interrupted'],
  ] as const)('shows no list for a %s cohort', async (status, reason, title, detail) => {
    getCohortSpy.mockResolvedValue({
      id: 'c1',
      name: 'Java UA',
      type: 'custom',
      attributes: {},
      member_count: null,
      models: null,
      status,
      failure_reason: reason,
    })
    await renderPage()
    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText(detail)).toBeInTheDocument()
    expect(screen.queryByTestId('columns')).toBeNull()
  })

  it('titles the page with the cohort name', async () => {
    await renderPage()
    expect(cohortsStore.getCohort).toHaveBeenCalledWith('c1')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Java UA')
  })

  it("does not show a previous cohort's members state while loading", async () => {
    cohortsStore.members = [member(9)]
    cohortsStore.membersTotal = 99
    cohortsStore.membersError = 'Old error'
    cohortsStore.membersLoaded = loaded('other', { page: 0, per_page: 50 })
    loadSpy.mockImplementation(() => new Promise(() => {}))
    await renderPage()
    expect(screen.queryByText('Old error')).toBeNull()
    expect(screen.queryByText('First9 Last9')).toBeNull()
    expect(screen.getByTestId('total')).toHaveTextContent('0')
  })

  it('loads the members once a watched cohort becomes ready', async () => {
    getCohortSpy.mockResolvedValue({ ...(await getCohortSpy('c1')), status: 'Creating' })
    await renderPage()
    expect(screen.getByText('Members are being resolved')).toBeInTheDocument()
    const calls = loadSpy.mock.calls.length
    await act(async () => {
      cohortsStore.creatingIds.add('c1')
      cohortsStore.settleCohort({ ...cohortsStore.detail.cohort!, status: 'Ready' })
    })
    await act(flush)
    expect(loadSpy.mock.calls.length).toBe(calls + 1)
    expect(screen.getByText('First1 Last1')).toBeInTheDocument()
  })

  it('shows the loading state only for a query that is not loaded yet', async () => {
    await renderPage()
    expect(screen.queryByText('Loading members')).toBeNull()
    loadSpy.mockImplementation(() => new Promise(() => {}))
    await click(screen.getByText('next page'))
    expect(screen.getByText('Loading members')).toBeInTheDocument()
  })

  it('shows the loaded members at once when the tab is opened again', async () => {
    cohortsStore.members = [member(1)]
    cohortsStore.membersTotal = 1
    cohortsStore.membersLoaded = loaded('c1', { page: 0, per_page: 50 })
    loadSpy.mockImplementation(() => new Promise(() => {}))
    await renderPage()
    expect(loadSpy).toHaveBeenCalled()
    expect(screen.getByText('First1 Last1')).toBeInTheDocument()
    expect(screen.queryByText('Loading members')).toBeNull()
  })

  it('shows a failed cohort-details load with its own Retry', async () => {
    getCohortSpy.mockRejectedValueOnce(new Error('Cohort lookup failed'))
    await renderPage()
    expect(screen.getByText('Failed to load cohort.')).toBeInTheDocument()
    expect(screen.getByText('Cohort lookup failed')).toBeInTheDocument()
    const membersLoads = loadSpy.mock.calls.length
    await click(screen.getByRole('button', { name: 'Retry' }))
    await act(flush)
    expect(getCohortSpy).toHaveBeenCalledTimes(2)
    expect(loadSpy.mock.calls.length).toBe(membersLoads)
    expect(screen.queryByText('Failed to load cohort.')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Java UA' })).toBeInTheDocument()
  })

  it('shows the load error with Retry that reloads', async () => {
    loadSpy.mockImplementation(async () => {
      cohortsStore.membersError = 'Boom'
    })
    await renderPage()
    expect(screen.getByText('Boom')).toBeInTheDocument()
    const calls = loadSpy.mock.calls.length
    await click(screen.getByRole('button', { name: 'Retry' }))
    expect(loadSpy.mock.calls.length).toBe(calls + 1)
  })
})
