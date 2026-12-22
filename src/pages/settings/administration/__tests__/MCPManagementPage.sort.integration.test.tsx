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

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

// Allow MCPManagementPage to render: bypass the appInfoStore feature-flag check.
vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useFeatureFlags')>()
  return {
    ...actual,
    useMcpEnabled: (): [boolean, boolean] => [true, true],
    useUserManagementEnabled: vi.fn((): [boolean, boolean] => [false, true]),
  }
})

const ROUTE = '/settings/administration/mcps'
const LIST_RESPONSE = {
  configs: [
    {
      id: 'mcp1',
      name: 'Alpha MCP',
      description: '',
      is_active: true,
      is_public: false,
      categories: [],
    },
  ],
  page: 0,
  per_page: 20,
  total: 50,
}

/** Every GET of the MCP list endpoint, in request order, as parsed URLs. */
const mcpListRequests = (): URL[] =>
  vi
    .mocked(globalThis.fetch)
    .mock.calls.map(
      ([input]) => new URL(input instanceof Request ? input.url : String(input), 'http://localhost')
    )
    .filter((url) => url.pathname.endsWith('/v1/mcp-configs'))

const lastListParams = (): URLSearchParams => {
  const requests = mcpListRequests()
  return requests.at(-1)!.searchParams
}

const nameHeaderButton = (): HTMLElement =>
  within(screen.getByRole('table')).getByRole('button', { name: 'Name' })

/** Clicks the Name header and waits for the resulting list request to be issued. */
const clickNameHeader = async (): Promise<void> => {
  const before = mcpListRequests().length
  fireEvent.click(nameHeaderButton())
  await waitFor(() => expect(mcpListRequests().length).toBeGreaterThan(before))
}

describe('MCPManagementPage - server-side name sort', () => {
  it('requests name ascending on load, keeping the store filters', async () => {
    mockAPI('GET', 'v1/mcp-configs', LIST_RESPONSE)
    renderPage(ROUTE)

    await screen.findByText('Alpha MCP')

    const params = lastListParams()
    expect(params.get('sort_by')).toBe('name')
    expect(params.get('sort_order')).toBe('asc')
    expect(params.get('is_public')).toBe('true')
    expect(params.get('active_only')).toBe('true')
  })

  it('cycles the Name header asc -> desc -> none -> asc, always requesting page 0', async () => {
    mockAPI('GET', 'v1/mcp-configs', LIST_RESPONSE)
    renderPage(ROUTE)
    await screen.findByText('Alpha MCP')

    await clickNameHeader()
    expect(lastListParams().get('sort_by')).toBe('name')
    expect(lastListParams().get('sort_order')).toBe('desc')
    expect(lastListParams().get('page')).toBe('0')

    await clickNameHeader()
    expect(lastListParams().has('sort_by')).toBe(false)
    expect(lastListParams().has('sort_order')).toBe(false)
    expect(lastListParams().get('page')).toBe('0')

    await clickNameHeader()
    expect(lastListParams().get('sort_by')).toBe('name')
    expect(lastListParams().get('sort_order')).toBe('asc')
    expect(lastListParams().get('page')).toBe('0')
  })

  it('keeps the active sort when the page changes', async () => {
    mockAPI('GET', 'v1/mcp-configs', LIST_RESPONSE)
    renderPage(ROUTE)
    await screen.findByText('Alpha MCP')

    await clickNameHeader()
    const nextPage = await screen.findByRole('button', { name: 'Next page' })
    const before = mcpListRequests().length
    fireEvent.click(nextPage)
    await waitFor(() => expect(mcpListRequests().length).toBeGreaterThan(before))

    expect(lastListParams().get('page')).toBe('1')
    expect(lastListParams().get('sort_by')).toBe('name')
    expect(lastListParams().get('sort_order')).toBe('desc')
  })
})
