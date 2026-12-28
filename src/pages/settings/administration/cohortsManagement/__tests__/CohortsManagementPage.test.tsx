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
import { act, fireEvent, render as rtlRender, screen, within } from '@testing-library/react'
import { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Cohort, cohortsStore } from '@/store/cohorts'
import { FILTER_ENTITY } from '@/utils/filters'
import toaster from '@/utils/toaster'

import CohortsManagementPage from '../CohortsManagementPage'
import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

// The name cell is a router Link, so the page renders inside a router.
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter })

const { push } = mockRouterState
const setFiltersMock = vi.hoisted(() => vi.fn())

vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }))
vi.mock('@/utils/filters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/filters')>()),
  getFilters: vi.fn(() => ({})),
  setFilters: setFiltersMock,
}))

vi.mock('@/components/Table', () => ({
  default: ({
    items,
    customRenderColumns,
    columnDefinitions,
    emptyState,
    loading,
    pagination,
    showTotalCount,
    onPaginationChange,
    perPageOptions,
  }: any) => (
    <div>
      <div data-testid="per-page-options">{perPageOptions.map((o: any) => o.value).join(',')}</div>
      <div data-testid="total">{showTotalCount ? pagination.totalCount : ''}</div>
      <button type="button" onClick={() => onPaginationChange(pagination.page + 1)}>
        next page
      </button>
      {loading && <div>Loading cohorts</div>}
      {!items.length && !loading ? (
        <div>{emptyState}</div>
      ) : (
        items.map((item: any) => (
          <div key={item.id} data-testid={`row-${item.id}`}>
            {columnDefinitions.map((c: any) => (
              <span key={c.key} data-testid={`${item.id}-${c.key}`}>
                {customRenderColumns[c.key]?.(item)}
              </span>
            ))}
          </div>
        ))
      )}
    </div>
  ),
}))

vi.mock('@/components/NavigationMore/NavigationMore', () => ({
  default: ({ items }: any) => (
    <ul>
      {items.map((i: any) => (
        <li key={i.title}>
          <button type="button" disabled={i.disabled} onClick={i.onClick}>
            {i.title}
          </button>
        </li>
      ))}
    </ul>
  ),
}))

vi.mock('@/components/form/MultiSelect/MultiSelect', () => ({
  default: ({ label, options, onChange }: any) => (
    <div>
      {options.map((o: any) => (
        <button
          key={o.value}
          type="button"
          aria-label={`${label}: ${o.label}`}
          onClick={() => onChange({ value: [o.value] })}
        />
      ))}
      <button
        type="button"
        aria-label={`${label}: clear`}
        onClick={() => onChange({ value: [] })}
      />
    </div>
  ),
}))

vi.mock('../components/AttributeFilterSelect', () => ({
  default: ({ attribute, onChange }: any) => (
    <button type="button" aria-label={`filter ${attribute}`} onClick={() => onChange(['X'])} />
  ),
}))

vi.mock('@/components/ConfirmationModal', () => ({
  default: ({ visible, message, onConfirm, confirmDisabled }: any) => (
    <div>
      <p data-testid="confirm-message">{message}</p>
      {visible && (
        <button type="button" disabled={confirmDisabled} onClick={onConfirm}>
          Confirm delete
        </button>
      )}
    </div>
  ),
}))

vi.mock('../components/AssignCohortModelsPopup', () => ({
  default: ({ cohort, onSaved }: any) => (
    <div data-testid="assign-popup">
      {cohort.name}
      <button type="button" onClick={onSaved}>
        save models
      </button>
    </div>
  ),
}))

vi.mock('../components/OrphanedAssignmentsNotice', () => ({
  default: ({ orphaned, onCleared }: any) => (
    <div data-testid="orphans">
      {orphaned.map((o: any) => o.value).join(',')}
      <button type="button" onClick={onCleared}>
        clear orphans
      </button>
    </div>
  ),
}))

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const base: Cohort = {
  id: 'c1',
  name: 'Custom A',
  type: 'custom',
  attributes: { country: 'PL', job_title: 'Mixed', primary_skill: 'Java', job_title_group: null },
  member_count: 12,
  models: ['gpt-4'],
  status: 'Ready',
  failure_reason: null,
  mixed_values: { job_title: ['Dev', 'QA'] },
}
const predefined: Cohort = {
  ...base,
  id: 'p1',
  name: 'Poland',
  type: 'predefined',
  attributes: { country: 'PL' },
  models: null,
  status: null,
}
const creating: Cohort = {
  ...base,
  id: 'c2',
  name: 'Making',
  attributes: {},
  member_count: null,
  models: null,
  status: 'Creating',
}
const failed: Cohort = {
  ...base,
  id: 'c3',
  name: 'Broken',
  attributes: {},
  member_count: null,
  models: null,
  status: 'Failed',
  failure_reason: 'Enrichment down',
}

const setList = (list: Cohort[], listError: string | null = null) => {
  cohortsStore.list = list
  cohortsStore.listTotal = list.length
  cohortsStore.listError = listError
}

const cell = (id: string, key: string) => screen.getByTestId(`${id}-${key}`)
const menuButton = (id: string, title: string) =>
  within(screen.getByTestId(`row-${id}`)).queryByRole('button', { name: title })

describe('CohortsManagementPage', () => {
  let loadSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useVueRouter).mockReturnValue(mockRouterState as never)
    loadSpy = vi.spyOn(cohortsStore, 'loadCohorts').mockResolvedValue(undefined)
    setList([])
    cohortsStore.orphaned = []
    // Loads are mocked, so the store's flag stays where the test puts it.
    cohortsStore.listLoading = false
  })

  it('renders a Ready custom row with common values, Mixed, a dash for no value, members and models', () => {
    setList([base])
    render(<CohortsManagementPage />)
    expect(within(cell('c1', 'name')).getByRole('link', { name: 'Custom A' })).toHaveAttribute(
      'href',
      '/settings/administration/cohorts/c1'
    )
    expect(cell('c1', 'type')).toHaveTextContent('Custom')
    expect(cell('c1', 'country')).toHaveTextContent('PL')
    expect(cell('c1', 'job_title')).toHaveTextContent('Mixed')
    expect(within(cell('c1', 'job_title')).getByText('Mixed')).toHaveAttribute(
      'data-tooltip-content',
      'Dev, QA'
    )
    expect(cell('c1', 'primary_skill')).toHaveTextContent('Java')
    expect(cell('c1', 'job_title_group')).toHaveTextContent('-')
    expect(cell('c1', 'member_count')).toHaveTextContent('12')
    expect(cell('c1', 'models')).toHaveTextContent('1 model')
    expect(within(cell('c1', 'models')).getByText('1 model')).toHaveAttribute(
      'data-tooltip-content',
      'gpt-4'
    )
  })

  it('shows Predefined type and No restriction when models are null', () => {
    setList([predefined])
    render(<CohortsManagementPage />)
    expect(cell('p1', 'type')).toHaveTextContent('Predefined')
    expect(cell('p1', 'models')).toHaveTextContent('No restriction')
  })

  it('lets a predefined cohort, which has no status, be opened and assigned models', () => {
    setList([predefined])
    render(<CohortsManagementPage />)
    expect(within(cell('p1', 'name')).getByRole('link', { name: 'Poland' })).toBeInTheDocument()
    expect(menuButton('p1', 'View')).toBeEnabled()
    expect(menuButton('p1', 'Assign models')).toBeEnabled()
    expect(menuButton('p1', 'Delete cohort')).toBeNull()
  })

  it("links the name under the deployment's base path, so a new tab opens the cohort", () => {
    setList([base])
    rtlRender(
      <MemoryRouter
        basename="/codemie"
        initialEntries={['/codemie/settings/administration/cohorts']}
      >
        <CohortsManagementPage />
      </MemoryRouter>
    )
    expect(within(cell('c1', 'name')).getByRole('link')).toHaveAttribute(
      'href',
      '/codemie/settings/administration/cohorts/c1'
    )
  })

  it('shows a Creating row with pending values, View enabled and Assign models disabled', () => {
    setList([creating])
    render(<CohortsManagementPage />)
    expect(cell('c2', 'status')).toHaveTextContent('Creating')
    expect(cell('c2', 'country')).toHaveTextContent('Pending')
    expect(cell('c2', 'member_count')).toHaveTextContent('Pending')
    expect(menuButton('c2', 'View')).toBeEnabled()
    expect(within(cell('c2', 'name')).getByRole('link', { name: 'Making' })).toBeInTheDocument()
    expect(menuButton('c2', 'Assign models')).toBeDisabled()
    expect(menuButton('c2', 'Delete cohort')).toBeEnabled()
  })

  it('shows a Failed row with the reason, blank count and no Assign models', () => {
    setList([failed])
    render(<CohortsManagementPage />)
    expect(cell('c3', 'status')).toHaveTextContent('Failed')
    expect(cell('c3', 'status')).toHaveTextContent('Enrichment down')
    expect(cell('c3', 'member_count')).toBeEmptyDOMElement()
    expect(menuButton('c3', 'Assign models')).toBeNull()
    expect(menuButton('c3', 'View')).toBeEnabled()
    expect(menuButton('c3', 'Delete cohort')).toBeEnabled()
  })

  it('offers Delete cohort only for custom rows', () => {
    setList([base, predefined])
    render(<CohortsManagementPage />)
    expect(menuButton('c1', 'Delete cohort')).toBeInTheDocument()
    expect(menuButton('p1', 'Delete cohort')).toBeNull()
    expect(menuButton('p1', 'View')).toBeEnabled()
    expect(menuButton('p1', 'Assign models')).toBeEnabled()
  })

  it('opens the edit form of a Ready custom cohort from the menu', () => {
    setList([base])
    render(<CohortsManagementPage />)
    fireEvent.click(menuButton('c1', 'Edit Cohort')!)
    expect(push).toHaveBeenCalledWith('/settings/administration/cohorts/c1/edit')
  })

  it('disables Edit Cohort while Creating and leaves it out for Failed and predefined cohorts', () => {
    setList([creating, failed, predefined])
    render(<CohortsManagementPage />)
    expect(menuButton('c2', 'Edit Cohort')).toBeDisabled()
    expect(menuButton('c3', 'Edit Cohort')).toBeNull()
    expect(menuButton('p1', 'Edit Cohort')).toBeNull()
  })

  it('deletes after confirmation and reloads', async () => {
    const del = vi.spyOn(cohortsStore, 'deleteCohort').mockResolvedValue(undefined)
    setList([base])
    render(<CohortsManagementPage />)
    fireEvent.click(menuButton('c1', 'Delete cohort')!)
    expect(del).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByText('Confirm delete'))
    })
    expect(del).toHaveBeenCalledWith(base)
    expect(loadSpy).toHaveBeenCalledTimes(2)
  })

  it('closes the dialog and keeps the list when delete fails (the store reports it)', async () => {
    vi.spyOn(cohortsStore, 'deleteCohort').mockRejectedValue(new Error('Cohort is in use'))
    setList([base])
    render(<CohortsManagementPage />)
    fireEvent.click(menuButton('c1', 'Delete cohort')!)
    await act(async () => {
      fireEvent.click(screen.getByText('Confirm delete'))
    })
    expect(screen.queryByText('Confirm delete')).toBeNull()
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('shows an empty state with New cohort', () => {
    render(<CohortsManagementPage />)
    const buttons = screen.getAllByRole('button', { name: /New cohort/ })
    fireEvent.click(buttons.at(-1)!)
    expect(push).toHaveBeenCalledWith('/settings/administration/cohorts/new')
  })

  it('loads with the type filter: predefined, custom, or both', () => {
    render(<CohortsManagementPage />)
    expect(loadSpy.mock.calls[0][0]).toMatchObject({ page: 0, per_page: 20 })
    expect(loadSpy.mock.calls[0][0]).not.toHaveProperty('type')
    fireEvent.click(screen.getByLabelText('Type: Predefined'))
    expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ type: ['predefined'] })
    fireEvent.click(screen.getByLabelText('Type: Custom'))
    expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ type: ['custom'] })
    fireEvent.click(screen.getByLabelText('Type: clear'))
    expect(loadSpy.mock.calls.at(-1)![0]).not.toHaveProperty('type')
  })

  it('searches the name after a pause and returns to the first page', () => {
    vi.useFakeTimers()
    try {
      render(<CohortsManagementPage />)
      fireEvent.change(screen.getByPlaceholderText('Search by name'), {
        target: { value: ' team ' },
      })
      expect(loadSpy.mock.calls.at(-1)![0]).not.toHaveProperty('q')
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ q: 'team', page: 0 })
      fireEvent.click(screen.getByText('Clear All'))
      expect(loadSpy.mock.calls.at(-1)![0]).not.toHaveProperty('q')
    } finally {
      vi.useRealTimers()
    }
  })

  it('applies an attribute filter and persists the filters under COHORTS', () => {
    render(<CohortsManagementPage />)
    fireEvent.click(screen.getByLabelText('filter country'))
    expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ country: ['X'], page: 0 })
    expect(setFiltersMock).toHaveBeenLastCalledWith(
      FILTER_ENTITY.COHORTS,
      expect.objectContaining({ country: ['X'] })
    )
  })

  it('reloads the list when a watched cohort settles', async () => {
    render(<CohortsManagementPage />)
    const onSettled = vi.mocked(useCohortStatusWatch).mock.calls.at(-1)![0]
    expect(onSettled).toEqual(expect.any(Function))
    const before = loadSpy.mock.calls.length
    await act(async () => {
      onSettled!()
    })
    expect(loadSpy.mock.calls.length).toBe(before + 1)
  })

  it('opens Assign models for the clicked cohort and reloads after a save', async () => {
    setList([base, predefined])
    render(<CohortsManagementPage />)
    expect(screen.queryByTestId('assign-popup')).toBeNull()
    fireEvent.click(menuButton('p1', 'Assign models')!)
    expect(screen.getByTestId('assign-popup')).toHaveTextContent('Poland')
    const before = loadSpy.mock.calls.length
    await act(async () => {
      fireEvent.click(screen.getByText('save models'))
    })
    expect(screen.queryByTestId('assign-popup')).toBeNull()
    expect(loadSpy.mock.calls.length).toBe(before + 1)
  })

  it('shows orphaned assignments only when there are some, and reloads after a clear', async () => {
    const { unmount } = render(<CohortsManagementPage />)
    expect(screen.queryByTestId('orphans')).toBeNull()
    unmount()
    cohortsStore.orphaned = [{ id: 'o1', attribute: 'country', value: 'Atlantis', models: ['m'] }]
    render(<CohortsManagementPage />)
    expect(screen.getByTestId('orphans')).toHaveTextContent('Atlantis')
    const before = loadSpy.mock.calls.length
    await act(async () => {
      fireEvent.click(screen.getByText('clear orphans'))
    })
    expect(loadSpy.mock.calls.length).toBe(before + 1)
  })

  it('requests 20 cohorts per page by default and offers 10, 20, 50 and 100', () => {
    render(<CohortsManagementPage />)
    expect(loadSpy.mock.calls[0][0]).toMatchObject({ per_page: 20 })
    expect(screen.getByTestId('per-page-options')).toHaveTextContent(/^10,20,50,100$/)
  })

  it('shows the cohort total under the table', () => {
    setList([base])
    cohortsStore.listTotal = 42
    render(<CohortsManagementPage />)
    expect(screen.getByTestId('total')).toHaveTextContent('42')
  })

  it('goes back a page after deleting the last row of a later page', async () => {
    vi.spyOn(cohortsStore, 'deleteCohort').mockResolvedValue(undefined)
    setList([base])
    cohortsStore.listTotal = 21
    render(<CohortsManagementPage />)
    await act(async () => {
      fireEvent.click(screen.getByText('next page'))
    })
    expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ page: 1 })
    fireEvent.click(menuButton('c1', 'Delete cohort')!)
    await act(async () => {
      fireEvent.click(screen.getByText('Confirm delete'))
    })
    expect(loadSpy.mock.calls.at(-1)![0]).toMatchObject({ page: 0 })
  })

  it('disables Confirm while the delete is in flight', async () => {
    const pending = deferred<void>()
    const del = vi.spyOn(cohortsStore, 'deleteCohort').mockReturnValue(pending.promise)
    setList([base])
    render(<CohortsManagementPage />)
    fireEvent.click(menuButton('c1', 'Delete cohort')!)
    await act(async () => {
      fireEvent.click(screen.getByText('Confirm delete'))
    })
    expect(screen.getByText('Confirm delete')).toBeDisabled()
    expect(del).toHaveBeenCalledTimes(1)
    await act(async () => pending.resolve())
  })

  it('keeps the cohort name in the confirmation message while it closes', async () => {
    vi.spyOn(cohortsStore, 'deleteCohort').mockResolvedValue(undefined)
    setList([base])
    render(<CohortsManagementPage />)
    fireEvent.click(menuButton('c1', 'Delete cohort')!)
    await act(async () => {
      fireEvent.click(screen.getByText('Confirm delete'))
    })
    expect(screen.queryByText('Confirm delete')).toBeNull()
    expect(screen.getByTestId('confirm-message')).toHaveTextContent('Custom A')
    expect(screen.getByTestId('confirm-message')).not.toHaveTextContent('undefined')
  })

  it("shows the store's loading state", () => {
    cohortsStore.listLoading = true
    const { rerender } = render(<CohortsManagementPage />)
    expect(screen.getByText('Loading cohorts')).toBeInTheDocument()
    act(() => {
      cohortsStore.listLoading = false
    })
    rerender(<CohortsManagementPage />)
    expect(screen.queryByText('Loading cohorts')).toBeNull()
  })

  it('shows the error banner and Retry reloads', () => {
    setList([], 'Forbidden')
    render(<CohortsManagementPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Forbidden')
    const before = loadSpy.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(loadSpy.mock.calls.length).toBe(before + 1)
  })
})
