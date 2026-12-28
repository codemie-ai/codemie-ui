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
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { COHORTS_PATH } from '@/constants/routes'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { cohortsStore, EnrichmentUser } from '@/store/cohorts'

import CreateCohortPage from '../CreateCohortPage'
import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

const { push } = mockRouterState

// Real snapshots: the table must re-render when a page load lands in the store.
vi.unmock('valtio')

vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }))

vi.mock('../components/AttributeFilterSelect', () => ({
  default: ({ attribute, value, onChange }: any) => (
    <button
      type="button"
      aria-label={`filter ${attribute}`}
      data-value={value.join(',')}
      onClick={() => onChange(['PL'])}
    />
  ),
}))

// A thin stand-in for Table that exposes selection and pagination.
vi.mock('@/components/Table', () => ({
  default: ({
    items,
    selected,
    onSelectRow,
    pagination,
    perPageOptions,
    onPaginationChange,
    loading,
  }: any) => (
    <div>
      {loading && <div>Loading users</div>}
      <div data-testid="total">{pagination.totalCount}</div>
      <div data-testid="per-page-options">{perPageOptions.map((o: any) => o.value).join(',')}</div>
      <input
        type="checkbox"
        aria-label="select page"
        checked={items.length > 0 && selected.length === items.length}
        onChange={() => onSelectRow(selected.length === items.length ? [] : items)}
      />
      {items.map((item: any) => {
        const isChecked = selected.some((s: any) => s.email === item.email)
        return (
          <label key={item.email}>
            <input
              type="checkbox"
              aria-label={`select ${item.email}`}
              checked={isChecked}
              onChange={() =>
                onSelectRow(
                  isChecked
                    ? selected.filter((s: any) => s.email !== item.email)
                    : [...selected, item]
                )
              }
            />
            {item.name}
          </label>
        )
      })}
      <button type="button" onClick={() => onPaginationChange(pagination.page + 1)}>
        next page
      </button>
      <button type="button" onClick={() => onPaginationChange(0, 50)}>
        per page 50
      </button>
    </div>
  ),
}))

const user = (n: number, country = 'PL'): EnrichmentUser => ({
  email: `u${n}@x.com`,
  first_name: `First${n}`,
  last_name: `Last${n}`,
  country,
  job_title: 'Dev',
  primary_skill: 'Java',
  job_title_group: 'Eng',
})

const PAGES: Record<number, EnrichmentUser[]> = {
  0: [user(1), user(2)],
  1: [user(3), user(4)],
}

const lastParams = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.at(-1)![0]

const CREATE_PATH = `${COHORTS_PATH}/new`

describe('CreateCohortPage', () => {
  let loadSpy: ReturnType<typeof vi.spyOn>
  let createSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useVueRouter).mockReturnValue(mockRouterState as never)
    cohortsStore.users = []
    cohortsStore.usersTotal = 0
    cohortsStore.usersError = null
    loadSpy = vi
      .spyOn(cohortsStore, 'loadEnrichmentUsers')
      .mockImplementation(async (params: any) => {
        // Mirrors the store: loading while the request runs, settled with the response.
        cohortsStore.usersLoading = true
        await Promise.resolve()
        cohortsStore.users = PAGES[params.page] ?? []
        cohortsStore.usersTotal = 40
        cohortsStore.usersError = null
        cohortsStore.usersLoading = false
      })
    createSpy = vi.spyOn(cohortsStore, 'createCohort').mockResolvedValue({
      id: 'new-1',
      name: 'Team',
      status: 'Creating',
      failure_reason: null,
      member_count: null,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // A reload starts in the commit that ends one act; its load and valtio's notification land in the next.
  const flush = () =>
    new Promise<void>((resolve) => {
      queueMicrotask(resolve)
    })

  const renderPage = async () => {
    const router = createMemoryRouter(
      [
        { path: CREATE_PATH, element: <CreateCohortPage /> },
        { path: COHORTS_PATH, element: <div>Cohorts list</div> },
      ],
      { initialEntries: [CREATE_PATH] }
    )
    onTestFinished(() => router.dispose())
    push.mockImplementation((to: string) => {
      router.navigate(to)
    })
    await act(async () => {
      render(<RouterProvider router={router} />)
    })
    await act(flush)
    return router
  }

  const click = async (element: HTMLElement) => {
    await act(async () => {
      fireEvent.click(element)
    })
    await act(flush)
  }

  const createButton = () => screen.getByRole('button', { name: /^Create/ })

  it('shows a name field and a users table paged 10/20/50/100 with the total', async () => {
    await renderPage()
    expect(screen.getByLabelText(/Cohort name/)).toBeInTheDocument()
    expect(lastParams(loadSpy)).toMatchObject({ page: 0, per_page: 20 })
    expect(screen.getByTestId('per-page-options')).toHaveTextContent('10,20,50,100')
    expect(screen.getByTestId('total')).toHaveTextContent('40')
    expect(screen.getByText('First1 Last1')).toBeInTheDocument()
    await click(screen.getByText('per page 50'))
    expect(lastParams(loadSpy)).toMatchObject({ page: 0, per_page: 50 })
  })

  it('shows the loading state while users load', async () => {
    loadSpy.mockImplementation(() => {
      cohortsStore.usersLoading = true
      return new Promise(() => {})
    })
    await renderPage()
    expect(screen.getByText('Loading users')).toBeInTheDocument()
  })

  it('offers Country, Job title and Primary skill filters but not Job title group', async () => {
    await renderPage()
    expect(screen.getByLabelText('filter country')).toBeInTheDocument()
    expect(screen.getByLabelText('filter job_title')).toBeInTheDocument()
    expect(screen.getByLabelText('filter primary_skill')).toBeInTheDocument()
    expect(screen.queryByLabelText('filter job_title_group')).toBeNull()
  })

  it('reloads with a filter and shows Clear All only while a filter is set', async () => {
    await renderPage()
    expect(screen.queryByRole('button', { name: /Clear All/ })).toBeNull()
    await click(screen.getByText('next page'))
    await click(screen.getByLabelText('filter country'))
    expect(lastParams(loadSpy)).toMatchObject({ country: ['PL'], page: 0 })
    await click(screen.getByRole('button', { name: /Clear All/ }))
    expect(lastParams(loadSpy)).not.toHaveProperty('country')
    expect(screen.queryByRole('button', { name: /Clear All/ })).toBeNull()
  })

  it('debounces the search before reloading', async () => {
    vi.useFakeTimers()
    await renderPage()
    const calls = loadSpy.mock.calls.length
    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: 'ann' } })
    expect(loadSpy.mock.calls.length).toBe(calls)
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(lastParams(loadSpy)).toMatchObject({ q: 'ann', page: 0 })
  })

  it('keeps "N selected" across pages', async () => {
    await renderPage()
    await click(screen.getByLabelText('select u1@x.com'))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    await click(screen.getByText('next page'))
    expect(screen.getByText('First3 Last3')).toBeInTheDocument()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    await click(screen.getByLabelText('select page'))
    expect(screen.getByText('3 selected')).toBeInTheDocument()
    await click(screen.getByLabelText('select u3@x.com'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
  })

  it('offers "Select all N users" on a ticked page only under an attribute filter and no search', async () => {
    vi.useFakeTimers()
    await renderPage()
    await click(screen.getByLabelText('select page'))
    // No filter: the create request could not name the group.
    expect(screen.queryByRole('button', { name: /Select all/ })).toBeNull()

    // The page stays ticked: hand-ticked users survive a filter change.
    await click(screen.getByLabelText('filter country'))
    expect(screen.getByRole('button', { name: 'Select all 40 users' })).toBeInTheDocument()

    // A search hides it: the create request has no search.
    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: 'ann' } })
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    await act(flush)
    expect(lastParams(loadSpy)).toMatchObject({ q: 'ann' })
    expect(screen.queryByRole('button', { name: /Select all/ })).toBeNull()

    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: '' } })
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    await act(flush)
    await click(screen.getByRole('button', { name: 'Select all 40 users' }))
    expect(screen.getByText('40 selected')).toBeInTheDocument()
  })

  describe('leaving with unsaved changes', () => {
    const cancelButton = () => screen.getByRole('button', { name: 'Cancel' })

    it('leaves without asking before a name or a user is entered', async () => {
      await renderPage()
      fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: '   ' } })
      await click(cancelButton())

      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
    })

    it('asks once a name is typed, offering Cancel and Discard changes only', async () => {
      await renderPage()
      fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: 'Team' } })
      await click(cancelButton())

      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
      expect(
        within(dialog)
          .getAllByRole('button')
          .map((button) => button.textContent)
      ).toEqual(['Cancel', 'Discard changes'])
    })

    it('stays on the page on Cancel', async () => {
      const router = await renderPage()
      await click(screen.getByLabelText('select u1@x.com'))
      await click(cancelButton())
      await click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))

      expect(router.state.location.pathname).toBe(CREATE_PATH)
      expect(screen.getByText('1 selected')).toBeInTheDocument()
      expect(screen.queryByText('Cohorts list')).not.toBeInTheDocument()
    })

    it('leaves without creating on Discard changes', async () => {
      await renderPage()
      await click(screen.getByLabelText('select u1@x.com'))
      await click(cancelButton())
      await click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard changes' })
      )

      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
      expect(createSpy).not.toHaveBeenCalled()
    })

    it('returns to the list without asking after a successful Create', async () => {
      await renderPage()
      fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: 'Team' } })
      await click(screen.getByLabelText('select u1@x.com'))
      await click(createButton())

      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('shows the resulting count on the Create button', async () => {
    await renderPage()
    expect(createButton()).toHaveTextContent('Create (0)')
    await click(screen.getByLabelText('select u1@x.com'))
    expect(createButton()).toHaveTextContent('Create (1)')
  })

  it('hides Select all when the newest load failed, since the count is for the old filters', async () => {
    await renderPage()
    await click(screen.getByLabelText('filter country'))
    await click(screen.getByLabelText('select page'))
    expect(screen.getByRole('button', { name: 'Select all 40 users' })).toBeInTheDocument()
    await act(async () => {
      cohortsStore.usersError = 'Boom'
    })
    await act(flush)
    expect(screen.queryByRole('button', { name: /Select all/ })).toBeNull()
  })

  it("hides Select all while the store's users load is running", async () => {
    await renderPage()
    await click(screen.getByLabelText('select page'))
    await click(screen.getByLabelText('filter country'))
    expect(screen.getByRole('button', { name: 'Select all 40 users' })).toBeInTheDocument()
    await act(async () => {
      cohortsStore.usersLoading = true
    })
    await act(flush)
    expect(screen.getByText('Loading users')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Select all/ })).toBeNull()
    await act(async () => {
      cohortsStore.usersLoading = false
    })
    await act(flush)
    expect(screen.queryByText('Loading users')).toBeNull()
  })

  it('disables Create without a name or without users', async () => {
    await renderPage()
    expect(createButton()).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: 'Team' } })
    expect(createButton()).toBeDisabled()
    await click(screen.getByLabelText('select u1@x.com'))
    expect(createButton()).toBeEnabled()
    fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: '   ' } })
    expect(createButton()).toBeDisabled()
  })

  it('has no hint about missing members, since a new cohort starts empty', async () => {
    await renderPage()
    expect(screen.queryByText('A cohort needs at least one member.')).toBeNull()
  })

  it('posts filters, exceptions and chosen ids, then returns to the list', async () => {
    await renderPage()
    fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: ' Team ' } })
    await click(screen.getByLabelText('filter country'))
    await click(screen.getByLabelText('select page'))
    await click(screen.getByRole('button', { name: 'Select all 40 users' }))
    await click(screen.getByLabelText('select u2@x.com'))
    expect(screen.getByText('39 selected')).toBeInTheDocument()
    await click(createButton())
    expect(createSpy).toHaveBeenCalledWith({
      name: 'Team',
      filters: { country: ['PL'] },
      exceptions: ['u2@x.com'],
      chosen_ids: [],
    })
    expect(push).toHaveBeenCalledWith('/settings/administration/cohorts')
  })

  it('shows a duplicate-name rejection from the backend on the page', async () => {
    createSpy.mockRejectedValue(
      Object.assign(new Response(null, { status: 409 }), {
        parsedError: { message: 'Cohort name already exists' },
      })
    )
    await renderPage()
    fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: 'Team' } })
    await click(screen.getByLabelText('select u1@x.com'))
    await click(createButton())
    expect(screen.getByText('Cohort name already exists')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('shows an over-limit rejection on the page', async () => {
    createSpy.mockRejectedValue(new Error('Selection exceeds the limit of 5000 users'))
    await renderPage()
    fireEvent.change(screen.getByLabelText(/Cohort name/), { target: { value: 'Team' } })
    await click(screen.getByLabelText('select u1@x.com'))
    await click(createButton())
    expect(screen.getByText('Selection exceeds the limit of 5000 users')).toBeInTheDocument()
  })

  it('shows the users load error with Retry', async () => {
    loadSpy.mockImplementation(async () => {
      cohortsStore.usersError = 'Forbidden'
    })
    await renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent('Forbidden')
    const before = loadSpy.mock.calls.length
    await click(screen.getByRole('button', { name: 'Retry' }))
    expect(loadSpy.mock.calls.length).toBe(before + 1)
  })

  it('watches cohort status', async () => {
    await renderPage()
    expect(useCohortStatusWatch).toHaveBeenCalled()
  })
})
