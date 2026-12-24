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

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { favoritesStore } from '@/store/favorites'
import { preferencesStore } from '@/store/preferences'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { requestUrl } from '@/tests/requestUrl'

const createAssistantFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'assistant-1',
  name: 'Assistant 1',
  slug: 'assistant-1',
  description: 'Test description',
  is_global: false,
  shared: false,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  system_prompt: 'You are a helpful assistant',
  llm_model_type: 'gpt-4',
  mcp_servers: [],
  system_prompt_history: [],
  guardrail_assignments: [],
  is_liked: false,
  is_disliked: false,
  unique_likes_count: 0,
  unique_dislikes_count: 0,
  user_abilities: ['read', 'write'],
  ...overrides,
})

const createSkillFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'skill-1',
  name: 'Skill 1',
  description: 'A test skill',
  content: 'Skill content',
  project: 'test-project',
  visibility: 'project',
  categories: [],
  version: '1.0.0',
  is_favorited: true,
  ...overrides,
})

const createWorkflowFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'workflow-1',
  name: 'Workflow 1',
  slug: 'workflow-1',
  description: 'Test workflow description',
  is_global: false,
  shared: false,
  is_favorited: true,
  update_date: '2024-01-01T00:00:00Z',
  yaml_config: 'test: config',
  yaml_config_history: [],
  user_abilities: ['read', 'write', 'delete'],
  unique_users_count: 5,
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

describe('FavoritesPage - Pagination (narrowed for assistants, skills and workflows: no pagination UI in production)', () => {
  beforeEach(() => {
    mockAPI('GET', 'v1/config', [])
  })

  it('never shows pagination controls and always fetches fixed page=0&per_page=12 for the "all" view', async () => {
    // 13 of each, one past per_page: this view renders all three lists, and 25 of each took
    // about 20 s alone and over the 30 s test timeout under load.
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
      data: createItems(createAssistantFixture, 13, 'Assistant'),
      page: 0,
      per_page: 12,
      pages: 2,
      total: 13,
    })
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/skills', {
      data: createItems(createSkillFixture, 13, 'Skill'),
      page: 0,
      per_page: 12,
      pages: 2,
      total: 13,
    })
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
      data: createItems(createWorkflowFixture, 13, 'Workflow'),
      page: 0,
      per_page: 12,
      pages: 2,
      total: 13,
    })
    mockAPI('GET', 'v1/user/reactions', { items: [] })

    renderPage('/favorites')

    await waitFor(() => {
      expect(screen.getByText('Assistant 1')).toBeInTheDocument()
      // FavoritesPage renders every item the API returns with no client-side
      // slicing (fetchFavoriteAssistants/Skills/Workflows just assign the response
      // array to the store) — asserting item 13 is absent would assert behavior the
      // page doesn't implement. The only real guarantee is that pagination controls
      // never appear and the fetch always requests the fixed page=0&per_page=12.
      expect(screen.getByText('Assistant 13')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/assistants?page=0&per_page=12'),
      expect.anything()
    )
  })

  it('never shows pagination controls and always fetches fixed page=0&per_page=12 for the "assistant" view', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
      data: createItems(createAssistantFixture, 13, 'Assistant'),
      page: 0,
      per_page: 12,
      pages: 3,
      total: 25,
    })

    renderPage('/favorites/assistants')

    await waitFor(() => {
      expect(screen.getByText('Assistant 1')).toBeInTheDocument()
      // See note in the "all" view test above — no client-side slicing exists.
      expect(screen.getByText('Assistant 13')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/assistants?page=0&per_page=12'),
      expect.anything()
    )
  })

  it('never shows pagination controls and always fetches fixed page=0&per_page=12 for the "skill" view', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/skills', {
      data: createItems(createSkillFixture, 13, 'Skill'),
      page: 0,
      per_page: 12,
      pages: 3,
      total: 25,
    })
    mockAPI('GET', 'v1/user/reactions', { items: [] })

    renderPage('/favorites/skills')

    await waitFor(() => {
      expect(screen.getByText('Skill 1')).toBeInTheDocument()
      // See note in the "all" view test above — no client-side slicing exists.
      expect(screen.getByText('Skill 13')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/skills?page=0&per_page=12'),
      expect.anything()
    )
  })

  it('never shows pagination controls and always fetches fixed page=0&per_page=12 for the "workflow" view', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
      data: createItems(createWorkflowFixture, 13, 'Workflow'),
      page: 0,
      per_page: 12,
      pages: 3,
      total: 25,
    })

    renderPage('/favorites/workflows')

    await waitFor(() => {
      expect(screen.getByText('Workflow 1')).toBeInTheDocument()
      // See note in the "all" view test above — no client-side slicing exists.
      expect(screen.getByText('Workflow 13')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/workflows?page=0&per_page=12'),
      expect.anything()
    )
  })
})

describe('FavoritesPage - assistant pinned state derived from preferences', () => {
  beforeEach(() => {
    preferencesStore.preferences = null
    mockAPI('GET', 'v1/config', [{ id: 'features:pinnedAssistants', settings: { enabled: true } }])
  })

  it('shows a favorite assistant as pinned once preferences arrive after the list', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
      data: [createAssistantFixture({ id: 'assistant-1', name: 'Assistant 1' })],
      page: 0,
      per_page: 12,
      pages: 1,
      total: 1,
    })

    renderPage('/favorites/assistants')

    expect(await screen.findByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()

    act(() => {
      preferencesStore.preferences = {
        user_id: 'test-user-id',
        pinned_assistants: ['assistant-1'],
        favorites: { assistants: ['assistant-1'], workflows: [], skills: [] },
      }
    })

    expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
  })
})

describe('FavoritesPage - assistant status label', () => {
  beforeEach(() => {
    mockAPI('GET', 'v1/config', [])
  })

  it('shows the project-share status on cards of assistants the user owns', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
      data: [
        createAssistantFixture({
          shared: true,
          created_by: { id: 'test-user-id', name: 'Me', email: 'me@test.com' },
        }),
      ],
      page: 0,
      per_page: 12,
      pages: 1,
      total: 1,
    })

    renderPage('/favorites/assistants')

    expect(await screen.findByText('Shared with project')).toBeInTheDocument()
  })

  it('hides the project-share status on cards of assistants owned by someone outside the project', async () => {
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
      data: [
        createAssistantFixture({
          shared: true,
          created_by: { id: 'someone-else', name: 'Other', email: 'other@test.com' },
        }),
      ],
      page: 0,
      per_page: 12,
      pages: 1,
      total: 1,
    })

    renderPage('/favorites/assistants')

    await screen.findByText('Assistant 1')
    expect(screen.queryByText('Shared with project')).not.toBeInTheDocument()
  })
})

describe('FavoritesPage - hosted apps paging', () => {
  const FLAGS = [
    { id: 'features:favorites', settings: { enabled: true } },
    { id: 'features:hostedApplications', settings: { enabled: true } },
  ]
  const HOSTED_URL = 'v1/preferences/test-user-id/favorites/hosted-applications'
  let originalFetchImpl: ((...args: unknown[]) => unknown) | undefined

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

  afterEach(() => {
    // The step-back test wraps globalThis.fetch; put the shared mock implementation back.
    if (originalFetchImpl)
      vi.mocked(globalThis.fetch).mockImplementation(originalFetchImpl as never)
    originalFetchImpl = undefined
  })

  beforeEach(() => {
    mockAPI('GET', 'v1/config', FLAGS)
    mockAPI('GET', 'v1/hosted-applications/capabilities', { view: true })
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', { data: [], pages: 1 })
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/skills', { data: [], pages: 1 })
    mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', { data: [], pages: 1 })
    mockAPI('GET', 'v1/user/reactions', { items: [] })
  })

  it('pages the Hosted apps section and requests the next page', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderPage('/favorites')

    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()
    mockAPI('GET', HOSTED_URL, hostedPage(1, 1, 2, 13))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    expect(await screen.findByText('Hosted 1-1')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/hosted-applications?page=1&per_page=12'),
      expect.anything()
    )
  })

  it('requests the chosen items-per-page for the Hosted apps section and keeps it selected', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderPage('/favorites')

    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()
    mockAPI('GET', HOSTED_URL, { ...hostedPage(13, 0, 1, 13), per_page: 24 })
    fireEvent.click(document.querySelector('#per-page') as HTMLElement)
    fireEvent.click(screen.getByLabelText('24 items'))

    expect(await screen.findByText('Hosted 0-13')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/favorites/hosted-applications?page=0&per_page=24'),
      expect.anything()
    )
    expect(document.querySelector('option[value="24"][selected]')).toBeInTheDocument()
  })

  it('shows no page controls for a single page', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 1, 12))

    renderPage('/favorites')

    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
  })

  it('steps back to the previous page when the last item of a later page is removed', async () => {
    const prefs = {
      user_id: 'test-user-id',
      pinned_assistants: [],
      favorites: { assistants: [], workflows: [], skills: [], hosted_applications: ['hosted-1-1'] },
    }
    mockAPI('GET', 'v1/preferences/test-user-id', prefs)
    mockAPI('PUT', 'v1/preferences/test-user-id', prefs)
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderPage('/favorites')
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    // Page 1 holds one item on its first load and is empty once that item is removed.
    const original = vi.mocked(globalThis.fetch).getMockImplementation()!
    originalFetchImpl = original as never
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

  it('does not step back a page when the hosted fetch fails', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 2, 13))

    renderPage('/favorites')
    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()

    // Let the initial load (which re-runs when the config flags arrive) settle.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 300)
      })
    })
    const callsBefore = vi.mocked(globalThis.fetch).mock.calls.length
    const hostedCallsAfterClick = (query: string) =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.slice(callsBefore)
        .filter(([url]) => requestUrl(url).includes(`/favorites/hosted-applications?${query}`))

    mockAPI('GET', HOSTED_URL, { detail: 'boom' }, 500)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    await waitFor(() => expect(hostedCallsAfterClick('page=1&')).toHaveLength(1))
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 300)
      })
    })
    expect(hostedCallsAfterClick('page=1&')).toHaveLength(1)
    expect(hostedCallsAfterClick('page=0&')).toHaveLength(0)
  })

  it('renders the hosted items and tab on /favorites/hosted-apps', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(3, 0, 1, 3))

    renderPage('/favorites/hosted-apps')

    expect(await screen.findByText('Hosted 0-1')).toBeInTheDocument()
    expect(screen.getByText('Hosted 0-3')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Applications' }).length).toBeGreaterThan(0)
  })

  it('offers hosted-app creators, not assistant creators, in the Hosted apps tab filters', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(3, 0, 1, 3))
    mockAPI('GET', 'v1/hosted-applications/users', [
      { id: 'u1', name: 'Hosted Creator', username: 'hosted.creator' },
    ])
    mockAPI('GET', 'v1/assistants/users', [
      { id: 'u2', name: 'Assistant Creator', username: 'assistant.creator' },
    ])

    renderPage('/favorites/hosted-apps')
    await screen.findByText('Hosted 0-1')

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('v1/hosted-applications/users'),
        expect.anything()
      )
    )
    expect(globalThis.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('v1/assistants/users'),
      expect.anything()
    )
  })

  it('shows the project-sharing filter as "Shared with project", separate from the catalog scope', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(3, 0, 1, 3))

    renderPage('/favorites/hosted-apps')
    await screen.findByText('Hosted 0-1')

    expect(screen.getByText('SHARED WITH PROJECT')).toBeInTheDocument()
    expect(screen.queryByText('SHARED')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'No' })).toBeInTheDocument()
  })

  it('applies the hosted URL filters to the hosted favorites request', async () => {
    mockAPI('GET', HOSTED_URL, hostedPage(3, 0, 1, 3))

    renderPage('/favorites/hosted-apps?q=map&shared_with_project=true')
    await screen.findByText('Hosted 0-1')

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        '/favorites/hosted-applications?page=0&per_page=12&search=map&shared=true'
      ),
      expect.anything()
    )
  })

  it('shows the empty state on /favorites/hosted-apps when the hosted flag is off', async () => {
    mockAPI('GET', 'v1/config', [FLAGS[0]])
    mockAPI('GET', HOSTED_URL, hostedPage(3, 0, 1, 3))

    renderPage('/favorites/hosted-apps')

    expect(await screen.findByText('No favorites found.')).toBeInTheDocument()
    expect(screen.queryByText('Hosted 0-1')).not.toBeInTheDocument()
  })

  it('shows no hosted items, without an error, when the hosted list answers 403', async () => {
    mockAPI(
      'GET',
      HOSTED_URL,
      { error: { message: 'Hosted applications are disabled', code: 'FEATURE_DISABLED' } },
      403
    )

    renderPage('/favorites')

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/favorites/hosted-applications'),
        expect.anything()
      )
    )
    expect(favoritesStore.hostedApps).toEqual([])
    expect(favoritesStore.error).toBeNull()
  })

  it('makes no hosted request and renders no tab when the hosted flag is off', async () => {
    mockAPI('GET', 'v1/config', [FLAGS[0]])
    mockAPI('GET', HOSTED_URL, hostedPage(12, 0, 1, 12))

    renderPage('/favorites')

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Applications' })).not.toBeInTheDocument()
    expect(globalThis.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/favorites/hosted-applications'),
      expect.anything()
    )
  })
})
