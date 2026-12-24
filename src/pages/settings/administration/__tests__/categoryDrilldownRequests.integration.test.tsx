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

import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { userStore } from '@/store/user'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { setFilters } from '@/utils/filters'

const CATEGORY = 'c1'

const EMPTY_PAGE = { data: [], pagination: { total: 0, page: 0, per_page: 12, pages: 0 } }

/** Every GET the page made whose path (without the query) is `path`, as parsed URLs. */
const requestsTo = (path: string): URL[] =>
  (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
    .map(([url]) => new URL(String(url), 'http://localhost/'))
    .filter((url) => url.pathname.replace(/^\/+/, '').endsWith(path))

const filtersOf = (url: URL) => JSON.parse(url.searchParams.get('filters') ?? '{}')

describe('category drill-down requests (MR !5009 contract)', () => {
  beforeEach(() => {
    userStore.user = { userId: 'test-user-id', user_id: 'test-user-id' } as never
    localStorage.clear()
    mockAPI('GET', 'v1/user', {
      user_id: 'test-user-id',
      id: 'test-user-id',
      name: 'Test User',
      username: 'testuser',
      is_admin: false,
      user_type: 'INTERNAL',
      applications: [],
    })
    mockAPI('GET', 'v1/config', [
      { id: 'features:hostedApplications', settings: { enabled: true } },
    ])
    mockAPI('GET', 'v1/hosted-applications/capabilities', {
      create: true,
      view: true,
      limits: {},
    })
    mockAPI('GET', 'v1/hosted-applications', { items: [], next_cursor: null })
    mockAPI('GET', 'v1/assistants', EMPTY_PAGE)
    // The category exists; saved and URL ids that no category has are dropped once the list loads.
    mockAPI('GET', 'v1/assistants/categories', [{ id: CATEGORY, name: 'Dev', description: '' }])
    mockAPI('GET', 'v1/workflows', EMPTY_PAGE)
    mockAPI('GET', 'v1/skills', EMPTY_PAGE)
    mockAPI('GET', 'v1/skills/categories', [{ value: CATEGORY, label: 'Dev' }])
  })

  it('hosted project: scope=project&is_global=false&category=c1', async () => {
    renderPage(`/apps/project?category=${CATEGORY}&is_global=false`)

    await waitFor(() => expect(requestsTo('v1/hosted-applications')).not.toHaveLength(0))
    const { searchParams } = requestsTo('v1/hosted-applications').at(-1)!
    expect(searchParams.get('scope')).toBe('project')
    expect(searchParams.get('is_global')).toBe('false')
    expect(searchParams.getAll('category')).toEqual([CATEGORY])
  })

  it('hosted marketplace: scope=marketplace&category=c1 and no is_global', async () => {
    renderPage(`/apps/marketplace?category=${CATEGORY}`)

    await waitFor(() => expect(requestsTo('v1/hosted-applications')).not.toHaveLength(0))
    const { searchParams } = requestsTo('v1/hosted-applications').at(-1)!
    expect(searchParams.get('scope')).toBe('marketplace')
    expect(searchParams.has('is_global')).toBe(false)
    expect(searchParams.getAll('category')).toEqual([CATEGORY])
  })

  it('workflows marketplace: scope=marketplace and the category in filters', async () => {
    setFilters('workflows.marketplace', { categories: [CATEGORY] })
    renderPage('/workflows/marketplace')

    await waitFor(() => expect(requestsTo('v1/workflows')).not.toHaveLength(0))
    await waitFor(() =>
      expect(filtersOf(requestsTo('v1/workflows').at(-1)!).categories).toEqual([CATEGORY])
    )
    const url = requestsTo('v1/workflows').at(-1)!
    expect(url.searchParams.get('scope')).toBe('marketplace')
  })

  it('workflows project (workflows-all): no scope and the category in filters', async () => {
    setFilters('workflows.all', { categories: [CATEGORY] })
    renderPage('/workflows/all')

    await waitFor(() => expect(requestsTo('v1/workflows')).not.toHaveLength(0))
    await waitFor(() =>
      expect(filtersOf(requestsTo('v1/workflows').at(-1)!).categories).toEqual([CATEGORY])
    )
    const url = requestsTo('v1/workflows').at(-1)!
    expect(url.searchParams.has('scope')).toBe(false)
  })

  it.each([
    ['project', '/assistants/project', 'visible_to_user'],
    ['marketplace', '/assistants/marketplace', 'marketplace'],
  ])('assistants %s: unchanged request with the category in filters', async (_n, path, scope) => {
    setFilters(`assistants.${scope}`, { categories: [CATEGORY] })
    renderPage(path)

    await waitFor(() =>
      expect(
        requestsTo('v1/assistants').filter((url) => url.searchParams.get('scope') === scope)
      ).not.toHaveLength(0)
    )
    await waitFor(() =>
      expect(
        filtersOf(
          requestsTo('v1/assistants').findLast((url) => url.searchParams.get('scope') === scope)!
        ).categories
      ).toEqual([CATEGORY])
    )
  })

  it.each([
    ['project', '/skills/project', 'skills.project', undefined],
    ['marketplace', '/skills/marketplace', 'skills.marketplace', 'marketplace'],
  ])(
    'skills %s: the list request carries only the saved category',
    async (_name, path, filterKey, scope) => {
      setFilters(filterKey, { categories: [CATEGORY] })
      renderPage(path)

      await waitFor(() =>
        expect(
          requestsTo('v1/skills').filter((url) => filtersOf(url).categories?.length)
        ).not.toHaveLength(0)
      )
      const url = requestsTo('v1/skills').findLast((u) => filtersOf(u).categories?.length)!
      expect(filtersOf(url).categories).toEqual([CATEGORY])
      if (scope) expect(filtersOf(url).scope).toBe(scope)
    }
  )
})
