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

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { PrimeReactProvider } from 'primereact/api'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import HostedApplicationsPage from '@/pages/applications/hosted/HostedApplicationsPage'
import HostedCatalogFilters from '@/pages/applications/hosted/HostedCatalogFilters'
import {
  HOSTED_COLLECTIONS,
  type HostedCollectionId,
} from '@/pages/applications/hosted/hostedCollections'
import { useHostedApplicationCatalog } from '@/pages/applications/hosted/useHostedApplicationCatalog'
import { resetHostedCategoriesRequest } from '@/pages/applications/hosted/useHostedCategories'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'

vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  useSnapshot: (value: unknown) => value,
}))
const boundary = vi.hoisted(() => ({
  store: {
    capabilities: { view: true, create: true } as unknown,
    capabilitiesStatus: 'ready',
    items: [] as unknown[],
    nextCursor: null,
    loading: false,
    error: null as string | null,
    ensureCapabilities: vi.fn(),
    setFilters: vi.fn(),
    loadApplications: vi.fn(),
  },
}))
vi.mock('@/store/hostedApplications', () => ({
  hostedApplicationsStore: boundary.store,
  hostedErrorMessage: () => 'error',
  hostedAuthenticationGeneration: () => 1,
}))
vi.mock('@/store/applications', () => ({
  applicationsStore: { applications: [], fetchApplications: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/hooks/useVueRouter', () => ({ useVueRouter: () => ({ push: vi.fn() }) }))

const CREATORS = [
  { id: 'u1', username: 'jane', name: 'Jane Doe' },
  { id: 'u2', username: 'max', name: 'Max Payne' },
]

const SearchProbe = () => <output aria-label="url">{useLocation().search}</output>
const currentSearch = () => new URLSearchParams(screen.getByLabelText('url').textContent ?? '')

const renderFilters = (scope: HostedCollectionId, url = '/apps') => {
  const view = render(
    <MemoryRouter initialEntries={[url]}>
      <PrimeReactProvider value={{ unstyled: true, cssTransition: false }}>
        <HostedCatalogFilters query="" scope={scope} />
        <SearchProbe />
      </PrimeReactProvider>
    </MemoryRouter>
  )
  return view
}

/** Lets the project and creator options arrive before the user picks anything. */
const optionsLoaded = () => act(async () => {})

const renderCatalog = (url: string) =>
  renderHook(() => useHostedApplicationCatalog(), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>,
  })

const lastSentFilters = () => boundary.store.setFilters.mock.calls.at(-1)![0]

beforeEach(() => {
  boundary.store.setFilters.mockReset()
  boundary.store.loadApplications.mockReset()
  vi.spyOn(userStore, 'getProjects').mockResolvedValue([
    { name: 'alpha', display_name: 'Alpha' },
    { name: 'beta', display_name: 'Beta' },
  ] as never)
  vi.spyOn(userStore, 'loadHostedApplicationsUsers').mockResolvedValue(CREATORS as never)
  resetHostedCategoriesRequest()
  assistantsStore.assistantCategories = []
  assistantsStore.assistantCategoriesLoaded = false
  vi.spyOn(assistantsStore, 'getAssistantCategories').mockResolvedValue(undefined as never)
  boundary.store.items = []
  boundary.store.error = null
})

it('offers Project, Created by, Shared and Status on My apps', async () => {
  renderFilters('mine')
  expect(screen.getByRole('textbox', { name: 'Search' })).toBeVisible()
  expect(screen.getByText('PROJECT')).toBeVisible()
  expect(screen.getByText('Created by')).toBeVisible()
  expect(screen.getByText('SHARED')).toBeVisible()
  expect(screen.getByText('STATUS')).toBeVisible()
  expect(screen.getByText('CATEGORIES')).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Not shared' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'With people' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'With project' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Draft' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Published' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Unpublished' })).toBeInTheDocument()
  expect(screen.queryByText('ARTIFACT TYPE')).not.toBeInTheDocument()
  expect(screen.queryByText('VERSION STATE')).not.toBeInTheDocument()
  await waitFor(() => expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith('mine'))
})

it.each(['project', 'marketplace', 'shared'] as const)(
  "offers only Project, Created by and Categories on %s, with that tab's creators",
  async (scope) => {
    renderFilters(scope, '/apps/' + scope)
    expect(screen.getByText('PROJECT')).toBeVisible()
    expect(screen.getByText('Created by')).toBeVisible()
    expect(screen.getByText('CATEGORIES')).toBeVisible()
    expect(screen.queryByText('SHARED')).not.toBeInTheDocument()
    expect(screen.queryByText('STATUS')).not.toBeInTheDocument()
    expect(screen.queryByText('ARTIFACT TYPE')).not.toBeInTheDocument()
    expect(screen.queryByText('VERSION STATE')).not.toBeInTheDocument()
    await waitFor(() => expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith(scope))
  }
)

it('applies the search through the URL', async () => {
  renderFilters('mine')
  fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'idea' } })
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('idea'))
})

it('writes Shared and Status to the URL on My apps', async () => {
  renderFilters('mine', '/apps')
  await optionsLoaded()
  fireEvent.click(screen.getByRole('radio', { name: 'With people' }))
  await waitFor(() => expect(currentSearch().get('shared')).toBe('people'))
  fireEvent.click(screen.getByRole('radio', { name: 'Unpublished' }))
  await waitFor(() => expect(currentSearch().get('status')).toBe('unpublished'))
})

it('drops My apps-only filters from the URL on other tabs', async () => {
  renderFilters('project', '/apps/project?shared=people&status=draft&project=alpha')
  await optionsLoaded()
  fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'map' } })
  // The search box applies after its own one-second debounce.
  await waitFor(() => expect(currentSearch().get('q')).toBe('map'), { timeout: 3000 })
  const search = currentSearch()
  expect(search.getAll('project')).toEqual(['alpha'])
  expect(search.has('shared')).toBe(false)
  expect(search.has('status')).toBe(false)
})

it('sends repeated projects, the creator and My apps-only filters on My apps', async () => {
  renderCatalog('/apps?project=alpha&project=beta&created_by=Jane%20Doe&shared=people&status=draft')
  await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
  const sent = lastSentFilters()
  expect(sent).toEqual({
    scope: 'mine',
    q: '',
    sort: 'updated_desc',
    project: ['alpha', 'beta'],
    created_by: 'Jane Doe',
    shared: 'people',
    status: 'draft',
  })
})

it('ignores unknown Shared and Status values', async () => {
  renderCatalog('/apps?shared=everyone&status=archived')
  await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
  const sent = lastSentFilters()
  expect(sent.shared).toBeUndefined()
  expect(sent.status).toBeUndefined()
})

it('drops Shared and Status when the tab leaves My apps', async () => {
  const query = '?project=alpha&created_by=Jane%20Doe&shared=people&status=draft'
  let url = '/apps' + query
  const { rerender } = renderHook(() => useHostedApplicationCatalog(), {
    wrapper: ({ children }) => (
      <MemoryRouter key={url} initialEntries={[url]}>
        {children}
      </MemoryRouter>
    ),
  })
  await waitFor(() => expect(lastSentFilters()).toMatchObject({ scope: 'mine', shared: 'people' }))

  url = '/apps/marketplace' + query
  rerender()
  await waitFor(() => expect(lastSentFilters().scope).toBe('marketplace'))
  const sent = lastSentFilters()
  expect(sent).toMatchObject({ project: ['alpha'], created_by: 'Jane Doe' })
  expect(sent).not.toHaveProperty('shared')
  expect(sent).not.toHaveProperty('status')
})

it.each(['project', 'marketplace', 'shared'] as const)(
  'opens the create page from the %s tab and tells it where to return',
  (scope) => {
    // useNavigate is a shared spy (tests/setup/moduleMocks.tsx).
    const opened = renderHook(() => useHostedApplicationCatalog(), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={['/apps/' + scope]}>{children}</MemoryRouter>
      ),
    })
    const { navigate } = opened.result.current
    act(() => opened.result.current.create())
    expect(navigate).toHaveBeenLastCalledWith('/apps/new', { state: { from: scope } })
  }
)

it('lets the collection registry decide which filters a tab offers, keeps and sends', async () => {
  const declared = HOSTED_COLLECTIONS.marketplace.filters
  HOSTED_COLLECTIONS.marketplace.filters = ['status']
  try {
    renderFilters('marketplace', '/apps/marketplace?status=draft&project=alpha')
    expect(screen.getByText('STATUS')).toBeVisible()
    expect(screen.queryByText('PROJECT')).not.toBeInTheDocument()
    expect(screen.queryByText('Created by')).not.toBeInTheDocument()
    expect(screen.queryByText('SHARED')).not.toBeInTheDocument()
    await optionsLoaded()
    fireEvent.click(screen.getByRole('radio', { name: 'Unpublished' }))
    await waitFor(() => expect(currentSearch().get('status')).toBe('unpublished'))
    expect(currentSearch().has('project')).toBe(false)

    renderCatalog('/apps/marketplace?status=draft&project=alpha&shared=people')
    await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
    expect(lastSentFilters()).toEqual({
      scope: 'marketplace',
      q: '',
      sort: 'updated_desc',
      status: 'draft',
    })
  } finally {
    HOSTED_COLLECTIONS.marketplace.filters = declared
  }
})

const TAB_PATHS = {
  mine: '/apps',
  project: '/apps/project',
  marketplace: '/apps/marketplace',
  shared: '/apps/shared',
}

it.each(Object.entries(TAB_PATHS))(
  'sends each URL category once on %s, before the category list loads',
  async (_tab, path) => {
    vi.mocked(assistantsStore.getAssistantCategories).mockReturnValue(new Promise(() => {}))
    renderCatalog(path + '?category=a&category=a&category=b')
    await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
    expect(lastSentFilters().category).toEqual(['a', 'b'])
  }
)

it('sends no category when none is picked', async () => {
  renderCatalog('/apps/marketplace?project=alpha')
  await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
  expect(lastSentFilters()).not.toHaveProperty('category')
})

it('writes picked categories as repeated URL keys and keeps the projects', async () => {
  assistantsStore.assistantCategories = [
    { id: 'c1', name: 'Dev', description: '' },
    { id: 'c2', name: 'Ops', description: '' },
  ] as never
  renderFilters('project', '/apps/project?project=alpha')
  await optionsLoaded()
  fireEvent.click(screen.getByText('Categories').closest('[data-pc-name="multiselect"]')!)
  fireEvent.click(await screen.findByText('Dev'))
  fireEvent.click(screen.getByText('Ops'))
  await waitFor(() => expect(currentSearch().getAll('category')).toEqual(['c1', 'c2']))
  expect(currentSearch().getAll('project')).toEqual(['alpha'])
})

const CatalogProbe = () => {
  useHostedApplicationCatalog()
  return null
}

const NavigationProbe = () => <output aria-label="navigation">{useNavigationType()}</output>

const barAndCatalog = (url: string, scope: HostedCollectionId) => (
  <MemoryRouter initialEntries={[url]}>
    <PrimeReactProvider value={{ unstyled: true, cssTransition: false }}>
      <CatalogProbe />
      <HostedCatalogFilters query="" scope={scope} />
      <SearchProbe />
      <NavigationProbe />
    </PrimeReactProvider>
  </MemoryRouter>
)

const renderBarAndCatalog = (url: string, scope: HostedCollectionId = 'project') =>
  render(barAndCatalog(url, scope))

describe('is_global drill-down filter on the project tab', () => {
  const CHIP = 'Project-created apps only'

  it('requests scope=project with is_global=false and the category', async () => {
    renderCatalog('/apps/project?is_global=false&category=c1')
    await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
    expect(lastSentFilters()).toEqual({
      scope: 'project',
      q: '',
      sort: 'updated_desc',
      category: ['c1'],
      is_global: false,
    })
  })

  it.each(['/apps/project?category=c1', '/apps/project?category=c1&is_global=true'])(
    'sends no is_global for %s',
    async (url) => {
      renderCatalog(url)
      await waitFor(() => expect(boundary.store.setFilters).toHaveBeenCalled())
      expect(lastSentFilters()).not.toHaveProperty('is_global')
    }
  )

  it('shows no chip and no filter control for it', async () => {
    renderFilters('project', '/apps/project?category=c1')
    await optionsLoaded()
    expect(screen.queryByText(CHIP)).not.toBeInTheDocument()
    renderFilters('marketplace', '/apps/marketplace?is_global=false')
    await optionsLoaded()
    expect(screen.queryByText(CHIP)).not.toBeInTheDocument()
  })

  it('shows a chip, keeps is_global on Apply and sends it', async () => {
    renderBarAndCatalog('/apps/project?is_global=false&category=c1')
    await optionsLoaded()
    expect(screen.getByText(CHIP)).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'map' } })
    await waitFor(() => expect(currentSearch().get('q')).toBe('map'), { timeout: 3000 })
    expect(currentSearch().get('is_global')).toBe('false')
    expect(currentSearch().getAll('category')).toEqual(['c1'])
    await waitFor(() => expect(lastSentFilters()).toMatchObject({ q: 'map', is_global: false }))
  })

  it('keeps is_global and its chip when the search is erased and the bar becomes empty', async () => {
    renderBarAndCatalog('/apps/project?is_global=false')
    await optionsLoaded()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'map' } })
    await waitFor(() => expect(currentSearch().get('q')).toBe('map'), { timeout: 3000 })
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: '' } })
    await waitFor(() => expect(currentSearch().has('q')).toBe(false), { timeout: 3000 })
    expect(currentSearch().get('is_global')).toBe('false')
    expect(screen.getByText(CHIP)).toBeVisible()
    await waitFor(() => expect(lastSentFilters()).toMatchObject({ is_global: false }))
  })

  it('keeps is_global and its chip when the last category is deselected', async () => {
    assistantsStore.assistantCategories = [{ id: 'c1', name: 'Dev', description: '' }] as never
    assistantsStore.assistantCategoriesLoaded = true
    renderBarAndCatalog('/apps/project?is_global=false&category=c1')
    await optionsLoaded()
    // The selected category labels the control; once it opens, the same name is also an option.
    fireEvent.click(screen.getByText('Dev').closest('[data-pc-name="multiselect"]')!)
    await waitFor(() => expect(screen.getAllByText('Dev')).toHaveLength(2))
    fireEvent.click(screen.getAllByText('Dev')[1])
    await waitFor(() => expect(currentSearch().has('category')).toBe(false))
    expect(currentSearch().get('is_global')).toBe('false')
    expect(screen.getByText(CHIP)).toBeVisible()
    await waitFor(() => expect(lastSentFilters()).toMatchObject({ is_global: false }))
  })

  it('removes only is_global when the chip is removed, and re-requests without it', async () => {
    renderBarAndCatalog('/apps/project?is_global=false&category=c1')
    await optionsLoaded()
    fireEvent.click(screen.getByRole('button', { name: `Remove ${CHIP}` }))
    await waitFor(() => expect(currentSearch().has('is_global')).toBe(false))
    expect(currentSearch().getAll('category')).toEqual(['c1'])
    await waitFor(() => expect(screen.queryByText(CHIP)).not.toBeInTheDocument())
    expect(lastSentFilters()).toMatchObject({ scope: 'project', category: ['c1'] })
    expect(lastSentFilters()).not.toHaveProperty('is_global')
  })

  it.each(['/apps/project?is_global=false', '/apps/project?is_global=false&category=c1'])(
    'bar Clear on %s drops is_global and re-requests the list without it',
    async (url) => {
      renderBarAndCatalog(url)
      await optionsLoaded()
      expect(lastSentFilters()).toMatchObject({ is_global: false })
      fireEvent.click(screen.getByRole('button', { name: /Clear all/ }))
      await waitFor(() => expect(currentSearch().has('is_global')).toBe(false))
      expect(currentSearch().has('category')).toBe(false)
      await waitFor(() => expect(lastSentFilters()).not.toHaveProperty('is_global'))
    }
  )
})

describe('category ids that no category has', () => {
  const URL_WITH_GONE = '/apps/marketplace?category=gone&category=keep'
  const KEEP = [{ id: 'keep', name: 'Keep', description: '' }] as never

  it('drops them from the URL in place once the list has loaded, and re-requests', async () => {
    assistantsStore.assistantCategories = KEEP
    assistantsStore.assistantCategoriesLoaded = true
    renderBarAndCatalog(URL_WITH_GONE, 'marketplace')
    await optionsLoaded()

    await waitFor(() => expect(currentSearch().getAll('category')).toEqual(['keep']))
    expect(screen.getByLabelText('navigation').textContent).toBe('REPLACE')
    await waitFor(() => expect(lastSentFilters().category).toEqual(['keep']))
  })

  it('leaves the URL alone before the list has loaded, then cleans it', async () => {
    const view = renderBarAndCatalog(URL_WITH_GONE, 'marketplace')
    await optionsLoaded()
    expect(currentSearch().getAll('category')).toEqual(['gone', 'keep'])
    expect(lastSentFilters().category).toEqual(['gone', 'keep'])

    assistantsStore.assistantCategories = KEEP
    assistantsStore.assistantCategoriesLoaded = true
    view.rerender(barAndCatalog(URL_WITH_GONE, 'marketplace'))
    await waitFor(() => expect(currentSearch().getAll('category')).toEqual(['keep']))
  })

  it('keeps every id while all of them are known', async () => {
    assistantsStore.assistantCategories = [
      { id: 'gone', name: 'Gone', description: '' },
      ...(KEEP as unknown as []),
    ] as never
    assistantsStore.assistantCategoriesLoaded = true
    renderBarAndCatalog(URL_WITH_GONE, 'marketplace')
    await optionsLoaded()

    expect(currentSearch().getAll('category')).toEqual(['gone', 'keep'])
    expect(screen.getByLabelText('navigation').textContent).toBe('POP')
  })
})

it('shows the categories notice in the bar when the list fails to load', async () => {
  vi.mocked(assistantsStore.getAssistantCategories).mockRejectedValue(new Error('boom'))
  renderFilters('mine')
  expect(await screen.findByRole('alert')).toHaveTextContent('Categories could not be loaded')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Search' })).toBeVisible()
})

it('shows a rejected filter error above the previous results and keeps the filter bar', async () => {
  boundary.store.items = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Delivery map',
      description: 'desc',
      artifact_kind: 'html',
      publisher: { display_name: 'Pat' },
      updated_at: '2026-10-05T12:00:00Z',
      capabilities: { can_launch: true, can_manage: false },
      user_abilities: ['read'],
      has_active_version: false,
      created_by: { id: 'u-2' },
    },
  ]
  boundary.store.error = 'INVALID_FILTER: unknown category'
  render(
    <MemoryRouter initialEntries={['/apps/marketplace?category=gone']}>
      <PrimeReactProvider value={{ unstyled: true, cssTransition: false }}>
        <HostedApplicationsPage />
      </PrimeReactProvider>
    </MemoryRouter>
  )
  await optionsLoaded()
  expect(screen.getByRole('alert')).toHaveTextContent('INVALID_FILTER: unknown category')
  expect(screen.getByText('Delivery map')).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Search' })).toBeVisible()
  expect(screen.getByText('CATEGORIES')).toBeVisible()
})
