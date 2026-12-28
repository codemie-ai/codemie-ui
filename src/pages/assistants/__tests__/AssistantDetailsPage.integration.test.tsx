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

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest'

import { findRouteObject, mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { history } from '@/hooks/appLevel/useHistoryStack'
import { router as hashRouter, routes } from '@/router'
import { appInfoStore } from '@/store/appInfo'
import { preferencesStore } from '@/store/preferences'
import { userSettingsStore } from '@/store/userSettings'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

type AppRoute = (typeof routes)[number]

// Resolve real route objects (mirrors production findRouteObject) so navigateBack's
// history-less fallback matches against the real /assistants route shapes.
const resolveRealRoute = (routeId: string): AppRoute | undefined => {
  const stack: AppRoute[] = [...routes]
  let found: AppRoute | undefined
  while (stack.length > 0 && !found) {
    const route = stack.pop()!
    if (route.id === routeId) {
      found = route
    } else if (route.children?.length) {
      stack.push(...route.children)
    }
  }
  return found
}

describe('AssistantDetailsPage - Integration', () => {
  const user = userEvent.setup()

  beforeEach(() => {
    preferencesStore.preferences = null
    mockRouterState.push.mockClear()
    mockRouterState.replace.mockClear()
    mockRouterState.back.mockClear()
    // AssistantDetailsPage reads assistantId from router.currentRoute.value.params.id
    const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
    routeValue.params = { id: 'asst-123' }
  })

  afterEach(() => {
    const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
    routeValue.params = {}
    history.stack = []
    history.currentIndex = -1
  })

  const createAssistantFixture = (overrides = {}) => ({
    id: 'asst-123',
    name: 'Test Assistant',
    slug: 'test-assistant',
    description: 'A helpful assistant',
    type: 'codemie',
    is_global: false,
    shared: false,
    project: 'test-proj',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    system_prompt: 'You are a helpful assistant',
    llm_model_type: 'gpt-4',
    mcp_servers: [],
    system_prompt_history: [],
    guardrail_assignments: [],
    toolkits: [],
    skills: [],
    nested_assistants: [],
    context: [],
    conversation_starters: [],
    prompt_variables: [],
    is_liked: false,
    is_disliked: false,
    unique_likes_count: 0,
    unique_dislikes_count: 0,
    user_abilities: ['read', 'write'],
    ...overrides,
  })

  describe('Verified Badge', () => {
    const MARKETPLACE_FLAG_ON = [
      { id: 'features:marketplaceManagement', settings: { enabled: true } },
      { id: 'features:marketplaceApprovalGate', settings: { enabled: true } },
    ]

    it('shows Verified pill in detail header when is_verified', async () => {
      mockAPI('GET', 'v1/config', MARKETPLACE_FLAG_ON)
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_verified: true }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(
          screen.getByText(/VERIFIED/, { selector: '[data-testid="assistant-status-badge"]' })
        ).toBeInTheDocument()
      })
    })

    it('shows no Verified pill when is_verified is absent', async () => {
      mockAPI('GET', 'v1/config', MARKETPLACE_FLAG_ON)
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_verified: false }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant').length).toBeGreaterThan(0)
      })

      expect(
        screen.queryByText(/VERIFIED/, { selector: '[data-testid="assistant-status-badge"]' })
      ).not.toBeInTheDocument()
    })

    it('shows no Verified pill when marketplace management is disabled', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_verified: true }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant').length).toBeGreaterThan(0)
      })

      expect(
        screen.queryByText(/VERIFIED/, { selector: '[data-testid="assistant-status-badge"]' })
      ).not.toBeInTheDocument()
    })
  })

  describe('Initial Page Load', () => {
    it('renders conversation starters as a semantic list', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          conversation_starters: ['Tell me a joke', 'Explain quantum physics'],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Conversation Starters:')).toBeInTheDocument()
      })

      const list = screen.getByRole('list', { name: /conversation starters/i })
      const items = within(list).getAllByRole('listitem')
      expect(items).toHaveLength(2)
      expect(items[0]).toHaveTextContent('Tell me a joke')
      expect(items[1]).toHaveTextContent('Explain quantum physics')
    })

    it('filters whitespace-only conversation starters', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          conversation_starters: ['  ', 'Valid starter', ''],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Conversation Starters:')).toBeInTheDocument()
      })

      const list = screen.getByRole('list', { name: /conversation starters/i })
      const items = within(list).getAllByRole('listitem')
      expect(items).toHaveLength(1)
      expect(items[0]).toHaveTextContent('Valid starter')
    })

    it('loads and displays assistant name with Chat Now and Edit buttons', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant').length).toBeGreaterThan(0)
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.getByRole('button', { name: 'Chat Now' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    })

    it('renders template mode with Create Assistant button instead of Chat Now', async () => {
      const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
      routeValue.params = { id: 'template-slug' }
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/template-slug',
        createAssistantFixture({ id: 'tpl-1', name: 'Template Assistant' })
      )

      renderPage('/assistants/templates/template-slug')

      await waitFor(() => {
        expect(screen.getAllByText('Template Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Template Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.getByRole('button', { name: 'Create Assistant' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Chat Now' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    })
  })

  describe('LLM Model Label', () => {
    const PROJECT_ROUTER = { value: 'project-router', label: 'Project Router', isDefault: false }
    let loadProjectModels: MockInstance<typeof appInfoStore.getProjectLLMModels>

    beforeEach(() => {
      appInfoStore.projectLlmModels = {}
      appInfoStore.llmModels = []
      appInfoStore.llmRouters = []
      loadProjectModels = vi
        .spyOn(appInfoStore, 'getProjectLLMModels')
        .mockImplementation(async () => {
          appInfoStore.projectLlmModels['test-proj'] = [PROJECT_ROUTER]
          return [PROJECT_ROUTER]
        })
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/llm_models', [{ base_name: 'shared-model', label: 'Shared Model' }])
    })

    afterEach(() => loadProjectModels.mockRestore())

    const openAs = async (applications: string[], overrides = {}) => {
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications,
      })
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ llm_model_type: 'project-router', ...overrides })
      )
      renderPage('/assistants/asst-123')
      await screen.findByText('LLM model')
      await waitFor(() => expect(appInfoStore.llmModels).toHaveLength(1))
    }

    it("shows the project's label for a model missing from the list without a project", async () => {
      await openAs(['test-proj'])

      expect(await screen.findByText('Project Router')).toBeInTheDocument()
    })

    it.each([
      ['a global assistant', ['test-proj'], { is_global: true }, 'project-router'],
      ['a viewer without access to the project', ['other-proj'], {}, 'project-router'],
      [
        'a model in the shared list',
        ['test-proj'],
        { llm_model_type: 'shared-model' },
        'Shared Model',
      ],
      [
        'an unavailable model',
        ['test-proj'],
        { effective_llm_model_source: 'unavailable' },
        'Unavailable',
      ],
    ])(
      'does not request the project list for %s',
      async (_case, applications, overrides, label) => {
        await openAs(applications, overrides)

        expect(await screen.findByText(label)).toBeInTheDocument()
        expect(loadProjectModels).not.toHaveBeenCalled()
      }
    )
  })

  describe('Chat Actions', () => {
    it('starts new chat and navigates when Chat Now clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/conversations/new', {
        id: 'new-chat-123',
        history: [],
        assistant_ids: ['asst-123'],
      })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Chat Now' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Chat Now' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/conversations/new'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-chat' })
      })
    })
  })

  describe('Edit Actions', () => {
    it('navigates to edit page when Edit button clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Edit' }))

      // With a project+slug, Edit navigates via the human-readable URL
      // (a string path) instead of the GUID route { name: 'edit-assistant', params: { id } }.
      expect(mockRouterState.push).toHaveBeenCalledWith('/assistants/test-proj/test-assistant/edit')
    })

    it('navigates to create from template when Create Assistant clicked', async () => {
      const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
      routeValue.params = { id: 'template-slug' }
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/template-slug',
        createAssistantFixture({ slug: 'template-slug' })
      )

      renderPage('/assistants/templates/template-slug')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Create Assistant' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Create Assistant' }))

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'new-assistant-from-template',
        params: { slug: 'template-slug' },
      })
    })
  })

  describe('Sub Assistants Navigation', () => {
    it('navigates to a sub-assistant via the human-readable URL when its card is clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          nested_assistants: [
            {
              id: 'sub-guid-1',
              name: 'Nested Assistant',
              slug: 'nested-slug',
              project: 'nested-proj',
              is_global: false,
              icon_url: '',
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const card = await screen.findByText('Nested Assistant')
      await user.click(card)

      // Same human-readable format as search/list entry points, not the GUID URL.
      expect(mockRouterState.push).toHaveBeenCalledWith('/assistants/nested-proj/nested-slug')
    })

    it('falls back to the GUID route when a sub-assistant has no slug/project', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          // Nested-assistant entries are raw objects (not built via createAssistantFixture),
          // so slug/project are genuinely absent here and getAssistantRoute must take the
          // GUID-fallback branch rather than emitting a readable string path.
          nested_assistants: [
            {
              id: 'sub-guid-2',
              name: 'Legacy Nested Assistant',
              slug: undefined,
              project: undefined,
              is_global: false,
              icon_url: '',
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const card = await screen.findByText('Legacy Nested Assistant')
      await user.click(card)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'assistant',
        params: { id: 'sub-guid-2' },
      })
      // Guard the fallback branch: no readable string path (`/assistants/...`) is pushed.
      expect(mockRouterState.push).not.toHaveBeenCalledWith(expect.any(String))
    })

    it('falls back to the GUID route when a sub-assistant has slug but no project', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          nested_assistants: [
            {
              id: 'sub-guid-3',
              name: 'Slug Only Nested Assistant',
              slug: 'slug-only',
              project: undefined,
              is_global: false,
              icon_url: '',
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const card = await screen.findByText('Slug Only Nested Assistant')
      await user.click(card)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'assistant',
        params: { id: 'sub-guid-3' },
      })
      expect(mockRouterState.push).not.toHaveBeenCalledWith(expect.any(String))
    })

    it('falls back to the GUID route when a sub-assistant has project but no slug', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          nested_assistants: [
            {
              id: 'sub-guid-4',
              name: 'Project Only Nested Assistant',
              slug: undefined,
              project: 'project-only',
              is_global: false,
              icon_url: '',
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const card = await screen.findByText('Project Only Nested Assistant')
      await user.click(card)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'assistant',
        params: { id: 'sub-guid-4' },
      })
      expect(mockRouterState.push).not.toHaveBeenCalledWith(expect.any(String))
    })
  })

  describe('Context Menu Actions', () => {
    it('clones assistant when Clone action clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Clone' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Clone' }))

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'clone-assistant',
        params: { id: 'asst-123' },
      })
    })

    it('deletes assistant when Delete action confirmed and navigates to assistants list', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ user_abilities: ['read', 'write', 'delete'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('DELETE', 'v1/assistants/asst-123', {})

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      expect(screen.getByText('Delete this Assistant?')).toBeInTheDocument()

      const confirmButton = await screen.findByRole('button', { name: /^Delete$/i })
      await user.click(confirmButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123'),
          expect.objectContaining({ method: 'DELETE' })
        )
      })

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'assistants' })
      })
    })

    it('cancels delete when Cancel clicked and dialog closes without navigation', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ user_abilities: ['read', 'write', 'delete'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
      expect(mockRouterState.push).not.toHaveBeenCalledWith({ name: 'assistants' })
    })

    it('removes assistant from marketplace when Unpublish confirmed', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_global: true }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('POST', 'v1/assistants/asst-123/marketplace/unpublish', {
        id: 'asst-123',
        is_global: false,
      })

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(
          screen.getByRole('menuitem', { name: 'Remove from Marketplace' })
        ).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Remove from Marketplace' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      expect(screen.getByText('Remove from Marketplace?')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Unpublish' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123/marketplace/unpublish'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })

    it('opens Publish to Marketplace modal when Publish action clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_global: false }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('POST', 'v1/assistants/asst-123/marketplace/publish/validate', {
        sub_assistants: [],
        inline_credentials: [],
        prompt_variables: [],
      })
      mockAPI('GET', 'v1/assistants/categories', [])

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Publish to Marketplace' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Publish to Marketplace' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      expect(screen.getByText('Publish to Marketplace')).toBeInTheDocument()
    })
  })

  describe('Navigation (Back Button)', () => {
    const spyOnNavigate = () => vi.spyOn(hashRouter, 'navigate')
    let navigateSpy: ReturnType<typeof spyOnNavigate> | undefined

    afterEach(() => {
      // Reset here (not inline at the end of a test) so a failing assertion can't leak the
      // findRouteObject mock or the navigate spy into neighbouring tests.
      navigateSpy?.mockRestore()
      navigateSpy = undefined
      findRouteObject.mockReset()
    })

    it('calls router.back() when previous route is a different assistant-details page', async () => {
      // renderPage triggers useHistoryStack.updateStack() on mount, pushing one entry.
      // Set only the parent entry so after mount: stack=[parent, current], currentIndex=1,
      // prevRoute=parent (different id) → router.back() is called.
      history.stack = [{ name: 'assistant', params: { id: 'parent-asst' }, query: {} }]
      history.currentIndex = 0

      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(mockRouterState.back).toHaveBeenCalled()
    })

    it('does not call router.back() when no previous assistant-details in history', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(mockRouterState.back).not.toHaveBeenCalled()
    })

    it('redirects to the assistants list in one click when opened via a human-readable slug URL without history', async () => {
      // A details page opened directly via /assistants/{project}/{slug} has no
      // history, so Back falls back to the parent route. It must land on the list in one click
      // and must NOT resolve /assistants/{project} (a broken GUID URL that toasts an error).
      findRouteObject.mockImplementation(resolveRealRoute)
      // Drive the real hash router onto the slug route so navigateBack reads the correct current
      // route, then spy on navigate (after the setup navigation so it isn't counted).
      await hashRouter.navigate('/assistants/test-proj/test-assistant')
      navigateSpy = spyOnNavigate()

      const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
      routeValue.params = { projectName: 'test-proj', slug: 'test-assistant' }

      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/slug/test-assistant', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/test-proj/test-assistant')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(navigateSpy).toHaveBeenCalledWith('/assistants')
      expect(navigateSpy).not.toHaveBeenCalledWith('/assistants/test-proj')
      expect(mockRouterState.back).not.toHaveBeenCalled()
    })
  })

  describe('Error Handling', () => {
    it('renders empty page content when assistant fails to load', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', { error: 'Not found' }, 404)

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/id/asst-123'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Chat Now' })).not.toBeInTheDocument()
        expect(screen.queryByText('Test Assistant')).not.toBeInTheDocument()
      })
    })

    it('closes dialog without navigation when delete API fails', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ user_abilities: ['read', 'write', 'delete'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('DELETE', 'v1/assistants/asst-123', { error: 'Internal server error' }, 500)

      renderPage('/assistants/asst-123')

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      await user.click(await screen.findByRole('button', { name: /^Delete$/i }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123'),
          expect.objectContaining({ method: 'DELETE' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      expect(mockRouterState.push).not.toHaveBeenCalledWith({ name: 'assistants' })
    })

    it('shows an alert element when the assistant fails to load', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', { error: 'Not found' }, 404)

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/id/asst-123'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.getByTestId('assistant-detail-error')).toBeInTheDocument()
      })
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
  })

  describe('Pin and Unpin', () => {
    it('pins assistant when Pin assistant button clicked', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: ['asst-123'],
        favorites: { assistants: [], workflows: [], skills: [] },
      })

      renderPage('/assistants/asst-123')

      const pinButton = await screen.findByRole('button', { name: 'Pin assistant' })
      await user.click(pinButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
      })
    })

    it('shows pinned and favorited when preferences load after the details actions mounted', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
        { id: 'features:favorites', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      expect(await screen.findByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()

      act(() => {
        preferencesStore.preferences = {
          user_id: 'test-user-id',
          pinned_assistants: ['asst-123'],
          favorites: { assistants: ['asst-123'], workflows: [], skills: [] },
        }
      })

      expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
    })

    it('does not show pinned when the pin request fails', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('PUT', 'v1/preferences/test-user-id', { error: { message: 'boom' } }, 500)

      renderPage('/assistants/asst-123')

      await user.click(await screen.findByRole('button', { name: 'Pin assistant' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      expect(screen.getByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Unpin assistant' })).not.toBeInTheDocument()
    })

    it('shows unpin confirmation dialog when Unpin assistant button clicked', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: ['asst-123'],
        favorites: { assistants: [], workflows: [], skills: [] },
      })
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const unpinButton = await screen.findByRole('button', { name: 'Unpin assistant' })
      await user.click(unpinButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      expect(screen.getByText('Remove from sidebar')).toBeInTheDocument()
      expect(
        screen.getByText(
          'Test Assistant will be removed from your sidebar shortcuts. You can pin it again at any time. Are you sure?'
        )
      ).toBeInTheDocument()
    })

    it('unpins assistant when unpin confirmation is confirmed', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: ['asst-123'],
        favorites: { assistants: [], workflows: [], skills: [] },
      })
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: [], workflows: [], skills: [] },
      })

      renderPage('/assistants/asst-123')

      const unpinButton = await screen.findByRole('button', { name: 'Unpin assistant' })
      await user.click(unpinButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Remove' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      })
    })

    it('keeps the assistant favorited and the confirmation open when the confirmed remove request fails', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: ['asst-123'], workflows: [], skills: [] },
      })
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('PUT', 'v1/preferences/test-user-id', { error: { message: 'boom' } }, 500)

      renderPage('/assistants/asst-123')

      await user.click(await screen.findByRole('button', { name: 'Remove from favorites' }))
      await user.click(await screen.findByRole('button', { name: 'Remove' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
      expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
    })
  })

  describe('Feature Flags (Config)', () => {
    it('hides Pin button when features:pinnedAssistants is disabled', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByRole('button', { name: 'Pin assistant' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Unpin assistant' })).not.toBeInTheDocument()
    })

    it('shows Pin button when features:pinnedAssistants is enabled', async () => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:pinnedAssistants', settings: { enabled: true } },
      ])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      })
    })

    it('hides Favorites button when features:favorites is disabled', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
    })

    it('shows Favorites button when features:favorites is enabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      })
    })

    it('hides Pin and Favorites buttons on marketplace assistant when both flags disabled', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ is_global: true, user_abilities: ['read'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByRole('button', { name: 'Pin assistant' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Like' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dislike' })).toBeInTheDocument()
    })

    it('hides Pin and Favorites buttons on template when both flags disabled', async () => {
      const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
      routeValue.params = { id: 'template-slug' }
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/template-slug',
        createAssistantFixture({ id: 'tpl-1', name: 'Template Assistant' })
      )

      renderPage('/assistants/templates/template-slug')

      await waitFor(() => {
        expect(screen.getAllByText('Template Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Template Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByRole('button', { name: 'Pin assistant' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
    })
  })

  describe('Reactions (Marketplace)', () => {
    it('shows like and dislike buttons for marketplace assistant', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ is_global: true, user_abilities: ['read'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.getByRole('button', { name: 'Like' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dislike' })).toBeInTheDocument()
    })

    it('does not show reaction buttons for project assistant', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ is_global: false }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByRole('button', { name: 'Like' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Dislike' })).not.toBeInTheDocument()
    })

    it('toggles like reaction and updates button label', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ is_global: true, user_abilities: ['read'] })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('POST', 'v1/assistants/asst-123/reactions', { like_count: 1, dislike_count: 0 })

      renderPage('/assistants/asst-123')

      const likeButton = await screen.findByRole('button', { name: 'Like' })
      await user.click(likeButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123/reactions'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Remove like' })).toBeInTheDocument()
      })
    })
  })

  describe('Remote Assistant (A2A)', () => {
    it('renders RemoteAssistantDetails with capabilities when assistant type is A2A', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          type: 'A2A',
          agent_card: {
            url: 'https://remote-agent.example.com',
            capabilities: {
              streaming: true,
              pushNotifications: false,
              stateTransitionHistory: true,
            },
            defaultInputModes: ['text'],
            defaultOutputModes: ['text'],
          },
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.getByText('Streaming')).toBeInTheDocument()
      expect(screen.getByText('Notifications')).toBeInTheDocument()
      expect(screen.getByText('State History')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument()
    })
  })

  describe('Prompt Variables', () => {
    it('shows Prompt Variables section when assistant has prompt variables', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          prompt_variables: [
            {
              key: 'USER_NAME',
              default_value: 'default-user',
              description: '',
              is_sensitive: false,
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/assistants/asst-123/users/prompt-variables', { variables_config: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Prompt Variables')).toBeInTheDocument()
        expect(screen.getByText('USER_NAME')).toBeInTheDocument()
      })
    })

    it('does not show Prompt Variables section when assistant has no prompt variables', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture({ prompt_variables: [] }))
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByText('Prompt Variables')).not.toBeInTheDocument()
    })

    it('fetches user variable overrides and displays custom value', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          prompt_variables: [
            {
              key: 'API_ENDPOINT',
              default_value: 'https://default.example.com',
              description: '',
              is_sensitive: false,
            },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/assistants/asst-123/users/prompt-variables', {
        variables_config: [
          {
            variable_key: 'API_ENDPOINT',
            variable_value: 'https://my-custom.example.com',
            is_sensitive: false,
          },
        ],
      })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123/users/prompt-variables'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.getByText('https://my-custom.example.com')).toBeInTheDocument()
      })
    })

    it('masks value for sensitive prompt variable', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          prompt_variables: [
            { key: 'API_KEY', default_value: 'secret-value', description: '', is_sensitive: true },
          ],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/assistants/asst-123/users/prompt-variables', { variables_config: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Prompt Variables')).toBeInTheDocument()
        expect(screen.getByText('••••••••••')).toBeInTheDocument()
      })
      expect(screen.queryByText('secret-value')).not.toBeInTheDocument()
    })
  })

  describe('User Mapping (Integration Settings)', () => {
    beforeEach(() => {
      userSettingsStore.isSettingsIndexed = false
      userSettingsStore.settings = {}
    })

    const createAssistantWithToolkit = (overrides = {}) =>
      createAssistantFixture({
        is_global: true,
        toolkits: [{ toolkit: 'jira', label: 'Jira', settings_config: true, tools: [] }],
        ...overrides,
      })

    it('does not show integration settings for non-global (project) assistant', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          is_global: false,
          toolkits: [{ toolkit: 'jira', label: 'Jira', settings_config: true, tools: [] }],
        })
      )
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByText('Your Integration Settings')).not.toBeInTheDocument()
    })

    it('does not show integration settings in template mode', async () => {
      const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
      routeValue.params = { id: 'template-slug' }
      mockAPI('GET', 'v1/config', [])
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/template-slug',
        createAssistantFixture({
          id: 'tpl-1',
          is_global: true,
          toolkits: [{ toolkit: 'jira', label: 'Jira', settings_config: true, tools: [] }],
        })
      )

      renderPage('/assistants/templates/template-slug')

      await waitFor(() => {
        expect(screen.getAllByText('Test Assistant')[0]).toBeInTheDocument()
      })

      // Verify the first occurrence is the header subtitle with correct styling
      expect(screen.getAllByText('Test Assistant')[0]).toHaveClass('text-text-quaternary')

      expect(screen.queryByText('Your Integration Settings')).not.toBeInTheDocument()
    })

    it('shows Your Integration Settings for global assistant with configurable toolkits', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantWithToolkit())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [])
      mockAPI('GET', 'v1/assistants/tools', [])

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Your Integration Settings')).toBeInTheDocument()
      })

      expect(screen.getByRole('heading', { name: 'Jira', level: 4 })).toBeInTheDocument()
      expect(screen.getByText('Connected tool:')).toBeInTheDocument()
    })

    it('shows Add Integration button when no settings are available for the toolkit', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantWithToolkit())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [])
      mockAPI('GET', 'v1/assistants/tools', [])

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Your Integration Settings')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'Add Integration' })).toBeInTheDocument()
    })

    it('shows Default integration dropdown when settings are available', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantWithToolkit())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [
        {
          id: 'setting-1',
          alias: 'My Jira',
          credential_type: 'JIRA',
          setting_type: 'user',
          project_name: 'test-proj',
        },
      ])
      mockAPI('GET', 'v1/assistants/tools', [])

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Your Integration Settings')).toBeInTheDocument()
      })

      expect(screen.getByRole('combobox')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add Integration' })).not.toBeInTheDocument()
    })

    it('saves integration settings after selecting an integration and clicking Save', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantWithToolkit())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [
        {
          id: 'setting-1',
          alias: 'My Jira',
          credential_type: 'JIRA',
          setting_type: 'user',
          project_name: 'test-proj',
        },
      ])
      mockAPI('GET', 'v1/assistants/tools', [])
      mockAPI('POST', 'v1/assistants/asst-123/users/mapping', { tools_config: [] })

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Your Integration Settings')).toBeInTheDocument()
      })

      const dropdown = screen.getByRole('combobox')
      fireEvent.click(dropdown)

      await waitFor(() => {
        expect(screen.getByText('My Jira (user)')).toBeInTheDocument()
      })
      await user.click(screen.getByText('My Jira (user)'))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123/users/mapping'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
      })
    })

    it('refetches mapping and hides Save/Cancel buttons when Cancel clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantWithToolkit())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [
        {
          id: 'setting-1',
          alias: 'My Jira',
          credential_type: 'JIRA',
          setting_type: 'user',
          project_name: 'test-proj',
        },
      ])
      mockAPI('GET', 'v1/assistants/tools', [])

      renderPage('/assistants/asst-123')

      await waitFor(() => {
        expect(screen.getByText('Your Integration Settings')).toBeInTheDocument()
      })

      const dropdown = screen.getByRole('combobox')
      fireEvent.click(dropdown)

      await waitFor(() => {
        expect(screen.getByText('My Jira (user)')).toBeInTheDocument()
      })
      await user.click(screen.getByText('My Jira (user)'))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/asst-123/users/mapping'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
      })
    })
  })

  describe('Favorites', () => {
    it('adds assistant to favorites when Add to favorites button clicked', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: ['asst-123'], workflows: [], skills: [] },
      })

      renderPage('/assistants/asst-123')

      const favoriteButton = await screen.findByRole('button', { name: 'Add to favorites' })
      await user.click(favoriteButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
      })
    })

    it('shows remove favorites confirmation when Remove from favorites clicked', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: ['asst-123'], workflows: [], skills: [] },
      })
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/asst-123')

      const removeButton = await screen.findByRole('button', { name: 'Remove from favorites' })
      await user.click(removeButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      expect(screen.getByText('Remove from favorites')).toBeInTheDocument()
      expect(
        screen.getByText(
          'Test Assistant will be removed from your favorites. You can add it back at any time. Are you sure?'
        )
      ).toBeInTheDocument()
    })

    it('removes assistant from favorites when confirmation is confirmed', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: ['asst-123'], workflows: [], skills: [] },
      })
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: [], workflows: [], skills: [] },
      })

      renderPage('/assistants/asst-123')

      const removeButton = await screen.findByRole('button', { name: 'Remove from favorites' })
      await user.click(removeButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Remove' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      })
    })
  })

  describe('CodeMinion', () => {
    const codeminionFixture = (codeminion: object, policy: string) =>
      createAssistantFixture({
        type: 'codeminion',
        system_prompt: '',
        llm_model_type: 'claude-sonnet',
        tool_permissions: { tool_call_policy: policy, allow_override: false },
        // Stored lists the CodeMinion does not use: the page must not show them
        toolkits: [
          {
            toolkit: 'jira',
            label: 'Jira',
            settings_config: false,
            is_external: false,
            tools: [{ name: 'jira_get_issue', label: 'Get Issue', settings_config: false }],
          },
        ],
        context: [{ name: 'stale-datasource', context_type: 'code' }],
        codeminion: {
          agent: 'claude-code',
          repositories: [{ url: 'https://gitlab.example.com/grp/app.git', branch: 'main' }],
          integrations: ['setting-git', 'setting-gone'],
          setup_integrations: null,
          setup_script: 'npm ci',
          ...codeminion,
        },
      })

    const CODEMINIONS_ON = [{ id: 'features:codeminions', settings: { enabled: true } }]

    const mockDetails = (
      codeminion: object = {},
      policy = 'auto_approve',
      config: object[] = CODEMINIONS_ON
    ) => {
      mockAPI('GET', 'v1/config', config)
      mockAPI('GET', 'v1/assistants/id/asst-123', codeminionFixture(codeminion, policy))
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/settings/user/available', [
        {
          id: 'setting-git',
          alias: 'My GitLab',
          credential_type: 'Git',
          project_name: 'test-proj',
          setting_type: 'user',
        },
      ])
    }

    const openDetails = async (codeminion: object = {}, policy = 'auto_approve') => {
      mockDetails(codeminion, policy)
      renderPage('/assistants/asst-123')
      return screen.findByRole('region', { name: 'CodeMinion' })
    }

    it('codeminion details show the CodeMinion block, no toolkits/context', async () => {
      const block = await openDetails()

      expect(within(block).getByText('Claude Code')).toBeInTheDocument()
      expect(
        within(block).getByText('https://gitlab.example.com/grp/app.git · main')
      ).toBeInTheDocument()
      expect(within(block).getByText("Same as the agent's integrations")).toBeInTheDocument()
      expect(block.querySelector('code')?.textContent).toContain('npm ci')

      // Integrations and permissions sit in the sidebar, as the assistant's configuration does
      expect(screen.getByText('INTEGRATIONS')).toBeInTheDocument()
      expect(await screen.findByText('My GitLab · Git')).toBeInTheDocument()
      expect(await screen.findByText('setting-gone · not available to you')).toBeInTheDocument()
      expect(within(block).queryByText('My GitLab · Git')).not.toBeInTheDocument()
      expect(screen.getByText('APPROVAL OF OUTGOING REQUESTS')).toBeInTheDocument()
      expect(screen.getByText('Auto')).toBeInTheDocument()

      expect(screen.queryByText('TOOLS & CAPABILITIES')).not.toBeInTheDocument()
      expect(screen.queryByText('Additional datasource context')).not.toBeInTheDocument()
      expect(screen.queryByText('stale-datasource')).not.toBeInTheDocument()
    })

    it('codeminion details region is absent when the CodeMinions flag is off', async () => {
      mockDetails({}, 'auto_approve', [])
      renderPage('/assistants/asst-123')

      await screen.findAllByText('Test Assistant')
      expect(screen.queryByRole('region', { name: 'CodeMinion' })).not.toBeInTheDocument()
    })

    it('codeminion actions menu offers no Publish to Marketplace', async () => {
      await openDetails()

      await user.click(await screen.findByRole('button', { name: /^More options( |$)/ }))

      await waitFor(() => {
        expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
      })
      expect(
        screen.queryByRole('menuitem', { name: 'Publish to Marketplace' })
      ).not.toBeInTheDocument()
    })

    it('codeminion details list the Claude Code plugins', async () => {
      const block = await openDetails({
        plugins: [
          { marketplace: 'https://git.example.com/grp/skills.git', plugin: 'sdlc-factory' },
        ],
      })

      expect(within(block).getByText('Claude Code plugins')).toBeInTheDocument()
      expect(
        within(block).getByText('https://git.example.com/grp/skills.git · sdlc-factory')
      ).toBeInTheDocument()
    })

    it('codeminion details show a stored approve_for_me as Guarded', async () => {
      await openDetails({}, 'approve_for_me')

      expect(screen.getByText('Guarded')).toBeInTheDocument()
    })

    it('codeminion details show no repositories without an error', async () => {
      const block = await openDetails({ repositories: [] })

      expect(within(block).getByText('Repositories')).toBeInTheDocument()
      expect(within(block).queryByRole('alert')).not.toBeInTheDocument()
    })

    it('empty setup integrations read as setup without credentials', async () => {
      const block = await openDetails({ setup_integrations: [], setup_script: null })

      expect(within(block).getByText('None, setup runs without credentials')).toBeInTheDocument()
      expect(within(block).getByText('No setup script')).toBeInTheDocument()
    })
  })
})
