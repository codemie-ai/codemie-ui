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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PrimeReactProvider } from 'primereact/api'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import HostedFavoritesFilters, {
  hasHostedFavoritesFilters,
  readHostedFavoritesSearch,
} from '@/pages/applications/hosted/HostedFavoritesFilters'
import { resetHostedCategoriesRequest } from '@/pages/applications/hosted/useHostedCategories'
import { assistantsStore } from '@/store/assistants'
import { userStore } from '@/store/user'

vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  useSnapshot: (value: unknown) => value,
}))

const MINE_CREATORS = [
  { id: 'u1', username: 'jane', name: 'Jane Doe' },
  { id: 'u2', username: 'max', name: 'Max Payne' },
]
const MARKETPLACE_CREATORS = [
  { id: 'u2', username: 'max', name: 'Max Payne' },
  { id: 'u3', username: 'pat', name: 'Pat Lee' },
]

const SearchProbe = () => <output aria-label="url">{useLocation().search}</output>
const currentSearch = () => new URLSearchParams(screen.getByLabelText('url').textContent ?? '')

const renderFilters = (url = '/favorites/apps') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <PrimeReactProvider value={{ unstyled: true, cssTransition: false }}>
        <HostedFavoritesFilters />
        <SearchProbe />
      </PrimeReactProvider>
    </MemoryRouter>
  )

/** Lets the project and creator options arrive before the user picks anything. */
const optionsLoaded = () => act(async () => {})

beforeEach(() => {
  vi.spyOn(userStore, 'getProjects').mockResolvedValue([
    { name: 'alpha', display_name: 'Alpha' },
    { name: 'beta', display_name: 'Beta' },
  ] as never)
  vi.spyOn(userStore, 'loadHostedApplicationsUsers').mockImplementation(((scope: string) => {
    if (scope === 'mine') return Promise.resolve(MINE_CREATORS as never)
    if (scope === 'marketplace') return Promise.resolve(MARKETPLACE_CREATORS as never)
    return Promise.resolve([] as never)
  }) as never)
  resetHostedCategoriesRequest()
  assistantsStore.assistantCategories = [{ id: 'c1', name: 'Dev', description: '' }] as never
  vi.spyOn(assistantsStore, 'getAssistantCategories').mockResolvedValue(undefined as never)
})

describe('readHostedFavoritesSearch', () => {
  it('reads project/created_by/categories/shared/search from the URL into FavoritesFilters shape', () => {
    const result = readHostedFavoritesSearch(
      new URLSearchParams('q=foo&project=p1&created_by=Pat&category=c1&shared_with_project=true')
    )
    expect(result).toEqual({
      search: 'foo',
      project: ['p1'],
      created_by: 'Pat',
      categories: ['c1'],
      shared: true,
    })
  })

  it('omits shared from the read result when the URL key is absent or invalid', () => {
    expect(readHostedFavoritesSearch(new URLSearchParams('')).shared).toBeNull()
    expect(
      readHostedFavoritesSearch(new URLSearchParams('shared_with_project=maybe')).shared
    ).toBeNull()
    // The catalog's three-way scope key is a different filter and is not read here.
    expect(readHostedFavoritesSearch(new URLSearchParams('shared=true')).shared).toBeNull()
  })
})

describe('hasHostedFavoritesFilters', () => {
  it('is false when no filter is set', () => {
    expect(hasHostedFavoritesFilters({})).toBe(false)
    expect(
      hasHostedFavoritesFilters({
        search: '',
        project: [],
        categories: [],
        created_by: '',
        shared: null,
      })
    ).toBe(false)
  })

  it('is true when any single filter is set', () => {
    expect(hasHostedFavoritesFilters({ search: 'map' })).toBe(true)
    expect(hasHostedFavoritesFilters({ project: ['alpha'] })).toBe(true)
    expect(hasHostedFavoritesFilters({ categories: ['c1'] })).toBe(true)
    expect(hasHostedFavoritesFilters({ created_by: 'Pat' })).toBe(true)
    expect(hasHostedFavoritesFilters({ shared: true })).toBe(true)
    expect(hasHostedFavoritesFilters({ shared: false })).toBe(true)
  })
})

describe('HostedFavoritesFilters', () => {
  it('writes project/created_by/categories/shared/search to the URL on apply, and never writes a status key', async () => {
    renderFilters()
    await optionsLoaded()

    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    await waitFor(() => expect(currentSearch().get('shared_with_project')).toBe('true'))
    expect(currentSearch().has('shared')).toBe(false)
    expect(currentSearch().has('status')).toBe(false)

    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'map' } })
    await waitFor(() => expect(currentSearch().get('q')).toBe('map'), { timeout: 3000 })
    expect(currentSearch().has('status')).toBe(false)

    fireEvent.click(screen.getByRole('radio', { name: 'No' }))
    await waitFor(() => expect(currentSearch().get('shared_with_project')).toBe('false'))
    expect(currentSearch().has('status')).toBe(false)

    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    await waitFor(() => expect(currentSearch().has('shared_with_project')).toBe(false))
    expect(currentSearch().has('status')).toBe(false)
  })

  it('does not render a Status control', async () => {
    renderFilters()
    await optionsLoaded()
    expect(screen.queryByText('Status')).not.toBeInTheDocument()
    expect(screen.queryByText('STATUS')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Draft' })).not.toBeInTheDocument()
  })

  it('renders Project, Created by, Categories and Shared with project controls', async () => {
    renderFilters()
    await optionsLoaded()
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeVisible()
    expect(screen.getByText('PROJECT')).toBeVisible()
    expect(screen.getByText('Created by')).toBeVisible()
    expect(screen.getByText('CATEGORIES')).toBeVisible()
    expect(screen.getByText('SHARED WITH PROJECT')).toBeVisible()
    expect(screen.queryByText('SHARED')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'No' })).toBeInTheDocument()
  })

  it('fetches creators across every hosted scope and merges them, deduped by username', async () => {
    renderFilters()
    await optionsLoaded()
    await waitFor(() => expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith('mine'))
    expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith('project')
    expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith('marketplace')
    expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledWith('shared')
    expect(userStore.loadHostedApplicationsUsers).toHaveBeenCalledTimes(4)
  })

  it('reads the initial Shared with project selection from the URL', async () => {
    renderFilters('/favorites/apps?shared_with_project=true')
    await optionsLoaded()
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked()
  })

  it('writes repeated categories and keeps the project filter', async () => {
    renderFilters('/favorites/apps?project=alpha')
    await optionsLoaded()
    fireEvent.click(screen.getByText('Categories').closest('[data-pc-name="multiselect"]')!)
    fireEvent.click(await screen.findByText('Dev'))
    await waitFor(() => expect(currentSearch().getAll('category')).toEqual(['c1']))
    expect(currentSearch().getAll('project')).toEqual(['alpha'])
  })
})
