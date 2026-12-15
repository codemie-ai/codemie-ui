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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { favoritesStore } from '@/store/favorites'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { preferencesStore } from '@/store/preferences'
import { userStore } from '@/store/user'
import { mockAPI } from '@/test-utils/integration'
import { requestUrl } from '@/test-utils/requestUrl'

import HostedApplicationFavoritesPage from '../HostedApplicationFavoritesPage'

const CAPABILITIES_URL = 'v1/hosted-applications/capabilities'
const HOSTED_URL = 'v1/preferences/test-user-id/favorites/hosted-applications'

const FLAGS = [
  { id: 'features:favorites', settings: { enabled: true } },
  { id: 'features:hostedApplications', settings: { enabled: true } },
]

const createHostedFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Hosted app',
  description: 'A hosted app',
  artifact_kind: 'html',
  publisher: { display_name: 'Pat' },
  updated_at: '2026-10-05T12:00:00Z',
  capabilities: { can_launch: true, can_manage: false },
  user_abilities: ['read'],
  has_active_version: true,
  created_by: { id: 'u-2' },
  ...overrides,
})

const createItems = (
  factory: (overrides: Record<string, unknown>) => Record<string, unknown>,
  count: number,
  namePrefix: string
) =>
  Array.from({ length: count }, (_, i) =>
    factory({ id: `${namePrefix.toLowerCase()}-${i + 1}`, name: `${namePrefix} ${i + 1}` })
  )

const hostedPage = (count: number, page: number, pages: number, total: number) => ({
  data: createItems(createHostedFixture, count, 'Hosted').map((item, i) => ({
    ...item,
    id: `hosted-${page}-${i + 1}`,
    name: `Hosted ${page}-${i + 1}`,
  })),
  page,
  per_page: 12,
  pages,
  total,
})

const renderFavoritesTab = (path = '/apps/favorites') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HostedApplicationFavoritesPage />
    </MemoryRouter>
  )

beforeEach(() => {
  userStore.user = { userId: 'test-user-id', user_type: 'INTERNAL', projects: [] } as never
  hostedApplicationsStore.reset()
  favoritesStore.hostedApps = []
  favoritesStore.hostedAppsPagination = { page: 0, perPage: 12, totalPages: 0, totalCount: 0 }
  preferencesStore.preferences = null
  mockAPI('GET', CAPABILITIES_URL, { view: true })
  mockAPI('GET', 'v1/config', FLAGS)
  // The real store's fetchFavoriteHostedApps gates the request on the non-reactive
  // isHostedApplicationsEnabled()/isFeatureEnabled(), which reads appInfoStore directly.
  // Nothing in this isolated render triggers appInfoStore.fetchCustomerConfig() (that's
  // App's useInitialDataFetch), so the flags are set on the store directly, the same way
  // userStore.user is set directly below instead of waiting on a 'v1/user' fetch.
  appInfoStore.configs = FLAGS as never
  appInfoStore.isConfigFetched = true
})

afterEach(() => {
  userStore.user = null
  vi.restoreAllMocks()
})

describe('HostedApplicationFavoritesPage', () => {
  it('renders favorited hosted apps on mount', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(1, 0, 1, 1))

    renderFavoritesTab()

    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()
  })

  it("pages: clicking Next page requests page=1 and shows that page's items", async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderFavoritesTab()
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    mockAPI('GET', HOSTED_URL, hostedPage(1, 1, 2, 13))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    expect(await screen.findByText('Hosted 1-1')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/hosted-applications?page=1&per_page=12'),
      expect.anything()
    )
  })

  it('changing a filter resets the visible page to 0', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderFavoritesTab()
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    mockAPI('GET', HOSTED_URL, hostedPage(1, 1, 2, 13))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByText('Hosted 1-1')).toBeInTheDocument()

    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/favorites/hosted-applications?page=0&per_page=12&shared=true'),
        expect.anything()
      )
    )
  })

  it('steps back to the previous page when the last item on the current page is removed', async () => {
    preferencesStore.preferences = {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: { assistants: [], workflows: [], skills: [], hosted_applications: ['hosted-1-1'] },
    } as never
    mockAPI('PUT', 'v1/preferences/test-user-id', {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: { assistants: [], workflows: [], skills: [], hosted_applications: [] },
    })
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderFavoritesTab()
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    // Page 1 holds one item on its first load and is empty once that item is removed.
    const original = vi.mocked(globalThis.fetch).getMockImplementation()!
    let page1Loads = 0
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (requestUrl(input).includes('/favorites/hosted-applications?page=1')) {
        page1Loads += 1
        return new Response(JSON.stringify(hostedPage(page1Loads === 1 ? 1 : 0, 1, 2, 13)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return original(input, init)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByText('Hosted 1-1')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Remove from favorites' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    // The emptied page 1 is reloaded, found empty, and the pager steps back to page 0.
    await waitFor(() => expect(page1Loads).toBe(2), { timeout: 5000 })
    await waitFor(() => expect(screen.getByText('Hosted 0-1')).toBeInTheDocument(), {
      timeout: 5000,
    })
    expect(screen.queryByText('Hosted 1-1')).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/hosted-applications?page=0&per_page=12'),
      expect.anything()
    )
  })

  it('shows a retry-able error state (not the empty-state copy) when the favorites fetch fails after the tab has already loaded', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderFavoritesTab()
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    mockAPI('GET', HOSTED_URL, { error: { message: 'boom', code: 'ACCESS_DENIED' } }, 500)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your favorites.")
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText('No favorites yet')).not.toBeInTheDocument()
    // The page itself has no navigation/redirect logic: it stays mounted and showing content.
    expect(screen.getByRole('heading', { name: 'Favorites' })).toBeInTheDocument()
  })

  it('shows the plain empty-state copy, not the error state, when the list is genuinely empty', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(0, 0, 1, 0))

    renderFavoritesTab()

    expect(await screen.findByText('No favorites yet')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a spinner (not the false-empty copy) before the first fetch resolves', async () => {
    let resolveFetch: (value: boolean) => void = () => {}
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        })
    )

    renderFavoritesTab()

    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    expect(screen.queryByText('No favorites yet')).not.toBeInTheDocument()

    await act(async () => {
      favoritesStore.hostedApps = []
      resolveFetch(true)
    })
  })

  it('shows a spinner (not the false-empty copy) while the refetch after removing the last favorite is in flight', async () => {
    preferencesStore.preferences = {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: { assistants: [], workflows: [], skills: [], hosted_applications: ['hosted-0-1'] },
    } as never
    mockAPI('PUT', 'v1/preferences/test-user-id', {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: { assistants: [], workflows: [], skills: [], hosted_applications: [] },
    })
    mockAPI('GET', HOSTED_URL, hostedPage(1, 0, 1, 1))

    renderFavoritesTab()
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    let resolveRefetch: (value: boolean) => void = () => {}
    vi.spyOn(favoritesStore, 'fetchFavoriteHostedApps').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefetch = resolve
        })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.getByLabelText('Loading')).toBeInTheDocument())
    expect(screen.queryByText('No favorites yet')).not.toBeInTheDocument()

    await act(async () => {
      favoritesStore.hostedApps = []
      resolveRefetch(true)
    })
  })

  it('shows "No matching favorites" (not "No favorites yet") when a filter is active and the result is empty', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(0, 0, 1, 0))

    renderFavoritesTab('/apps/favorites?q=xyz')

    expect(await screen.findByText('No matching favorites')).toBeInTheDocument()
    expect(screen.queryByText('No favorites yet')).not.toBeInTheDocument()
  })

  it('still shows "No favorites yet" when no filter is active and the result is genuinely empty', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(0, 0, 1, 0))

    renderFavoritesTab()

    expect(await screen.findByText('No favorites yet')).toBeInTheDocument()
    expect(screen.queryByText('No matching favorites')).not.toBeInTheDocument()
  })

  it('shows the Suspended badge on a readable suspended favorite, same as the catalog card', async () => {
    mockAPI('GET', HOSTED_URL, {
      data: [createHostedFixture({ id: 'hosted-susp-1', name: 'Suspended App', suspended: true })],
      page: 0,
      per_page: 12,
      pages: 1,
      total: 1,
    })

    renderFavoritesTab()

    expect(await screen.findByText('Suspended App')).toBeInTheDocument()
    expect(screen.getByText('Suspended')).toBeInTheDocument()
  })

  it('reflects the preferences-driven star state consistently with the rest of the app', async () => {
    preferencesStore.preferences = {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: {
        assistants: [],
        workflows: [],
        skills: [],
        hosted_applications: ['hosted-star-1'],
      },
    } as never
    mockAPI('GET', HOSTED_URL, {
      data: [createHostedFixture({ id: 'hosted-star-1', name: 'Starred App' })],
      page: 0,
      per_page: 12,
      pages: 1,
      total: 1,
    })

    renderFavoritesTab()

    expect(await screen.findByText('Starred App')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
  })
})
