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

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// eslint-disable-next-line import/order
import { appInfoStore } from '@/store/appInfo'
import { mockAPI, renderPage } from '@/test-utils/integration'

const HINT = /not on this page/i

const maintainerUser = {
  user_id: 'maintainer-1',
  id: 'maintainer-1',
  email: 'maintainer@test.com',
  name: 'Maintainer User',
  username: 'maintainer',
  is_admin: true,
  is_maintainer: true,
  user_type: 'INTERNAL',
  applications: [],
  projects: [],
}

const buildUser = (id: string, name: string, email: string) => ({
  id,
  name,
  username: id,
  email,
  is_admin: false,
  user_type: 'INTERNAL',
  applications: [],
  projects: [],
})

const janeDoe = buildUser('jane-1', 'Jane Doe', 'jane@epam.com')
const janeDough = buildUser('jane-2', 'Jane Dough', 'jane.dough@epam.com')

const usersResponse = (data: unknown[]) => ({
  data,
  pagination: { page: 0, per_page: 10, total: data.length },
})

const seedUrl = (query: Record<string, string>) => {
  const qs = new URLSearchParams(query).toString()
  const path = `/settings/administration/users?${qs}`
  globalThis.history.replaceState({}, '', path)
  return path
}

const highlightedRows = () => document.querySelectorAll('[data-highlighted="true"]')

describe('UsersManagementPage — exact project member highlight', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.configs = [] as never
    appInfoStore.isConfigFetched = true
    mockAPI('GET', 'v1/user', maintainerUser)
  })

  afterEach(() => {
    globalThis.history.replaceState({}, '', '/')
    vi.restoreAllMocks()
  })

  it('highlights only the seeded row among lookalike rows', async () => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe, janeDough]))
    const path = seedUrl({ search: 'jane', user_id: 'jane-1' })

    renderPage(path)

    await screen.findByText('Jane Doe')
    await waitFor(() => expect(highlightedRows()).toHaveLength(1))
    expect(highlightedRows()[0]).toHaveTextContent('Jane Doe')
    expect(highlightedRows()[0]).not.toHaveTextContent('Jane Dough')
    expect(screen.getAllByText('Selected member')).toHaveLength(1)
    expect(highlightedRows()[0]).toHaveTextContent('Selected member')
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('shows no highlight when the search finds only the seeded user', async () => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe]))
    const path = seedUrl({ search: 'jane@epam.com', user_id: 'jane-1' })

    renderPage(path)

    await screen.findByText('Jane Doe')
    expect(highlightedRows()).toHaveLength(0)
    expect(screen.queryByText('Selected member')).toBeNull()
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('shows no highlight and no hint without a user_id seed', async () => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe, janeDough]))
    const path = seedUrl({ search: 'jane' })

    renderPage(path)

    await screen.findByText('Jane Doe')
    expect(highlightedRows()).toHaveLength(0)
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('shows the hint and a plain list when the seeded user is not loaded', async () => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe, janeDough]))
    const path = seedUrl({ search: 'jane', user_id: 'missing-9' })

    renderPage(path)

    // Hidden while the list is still loading.
    expect(screen.queryByText(HINT)).toBeNull()

    await screen.findByText('Jane Doe')
    expect(await screen.findByText(HINT)).toBeInTheDocument()
    expect(highlightedRows()).toHaveLength(0)
    expect(screen.getByText('Jane Dough')).toBeInTheDocument()
  })

  it('clears the highlight and the hint when the search box changes', async () => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe, janeDough]))
    const path = seedUrl({ search: 'jane', user_id: 'jane-1' })

    renderPage(path)

    await waitFor(() => expect(highlightedRows()).toHaveLength(1))

    await userEvent.setup().type(screen.getByPlaceholderText('Search'), 'x')

    await waitFor(() => expect(highlightedRows()).toHaveLength(0))
    expect(screen.queryByText(HINT)).toBeNull()
  })

  // Hostile user_id payloads: an HTML injection and a script URL. The second is a deliberate test string.
  it.each([
    ['HTML injection', '<img src=x onerror=alert(1)>'],
    // eslint-disable-next-line no-script-url
    ['script URL', 'javascript:alert(1)'],
  ])('renders a %s user_id as inert text and never navigates', async (_label, userId) => {
    mockAPI('GET', 'v1/admin/users', usersResponse([janeDoe, janeDough]))
    const openSpy = vi.spyOn(globalThis, 'open').mockImplementation(() => null)

    renderPage(seedUrl({ search: 'jane', user_id: userId }))

    await screen.findByText('Jane Doe')
    await screen.findByText(HINT)

    expect(document.querySelector('img[src="x"]')).toBeNull()
    expect(document.body.innerHTML).not.toContain('onerror=alert')
    expect(document.body.textContent).not.toContain('alert(1)')
    expect(document.body.textContent).not.toMatch(/javascript:/i)
    expect(highlightedRows()).toHaveLength(0)
    expect(openSpy).not.toHaveBeenCalled()
    expect(globalThis.location.pathname).toBe('/settings/administration/users')
  })
})
