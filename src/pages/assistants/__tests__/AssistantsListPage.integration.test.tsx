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
import userEvent from '@testing-library/user-event'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import { MARKETPLACE_STATUS } from '@/constants/assistants'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { preferencesStore } from '@/store/preferences'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { selectMultiSelectOptions } from '@/test-utils/component-interactions'
import { renderPage, mockAPI } from '@/test-utils/integration'

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    searchConfigs: vi.fn().mockResolvedValue([]),
    getCachedConfig: vi.fn().mockReturnValue(null),
    getConfig: vi.fn().mockRejectedValue(new Error('Not found')),
  },
}))

describe('AssistantsListPage - Integration', () => {
  const user = userEvent.setup()

  beforeEach(() => {
    preferencesStore.preferences = null
    mockRouterState.push.mockClear()
    mockRouterState.replace.mockClear()
  })

  const createAssistantFixture = (overrides = {}) => ({
    id: 'assistant-1',
    name: 'Test Assistant',
    slug: 'test-assistant',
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

  // The sidebar filters and the list each render their own aria-live region.
  const liveRegionTexts = () =>
    Array.from(document.querySelectorAll('output[aria-live]')).map((el) => el.textContent)

  const createAssistants = (count: number, namePrefix: string) =>
    Array.from({ length: count }, (_, i) =>
      createAssistantFixture({
        id: `${namePrefix.toLowerCase()}-${i + 1}`,
        name: `${namePrefix} ${i + 1}`,
      })
    )

  // The global fetch mock in setupTests.tsx returns user_id: 'test-user-id' for v1/user.
  const ownedOverrides = { created_by: { id: 'test-user-id', name: 'Test User' } }

  describe('Marketplace Review Status', () => {
    beforeEach(() => {
      mockAPI('GET', 'v1/config', [
        { id: 'features:marketplaceManagement', settings: { enabled: true } },
        { id: 'features:marketplaceApprovalGate', settings: { enabled: true } },
      ])
    })

    it('shows Pending Review on owned card', async () => {
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            ...ownedOverrides,
            marketplace_status: MARKETPLACE_STATUS.PENDING_REVIEW,
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(
          screen.getByText(/REVIEW/i, { selector: '[data-testid="assistant-status-badge"]' })
        ).toBeInTheDocument()
      })
    })

    it('shows rejection reason on owned rejected card', async () => {
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            ...ownedOverrides,
            marketplace_status: MARKETPLACE_STATUS.REJECTED,
            marketplace_decision_reason: 'Off-topic',
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByTestId('assistant-status-badge')).toHaveTextContent(
          'REJECTED: Off-topic'
        )
      })
    })

    it('does not show review status on non-owned card', async () => {
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ marketplace_status: MARKETPLACE_STATUS.PENDING_REVIEW })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      expect(
        screen.queryByText(/REVIEW/i, { selector: '[data-testid="assistant-status-badge"]' })
      ).not.toBeInTheDocument()
    })

    it('shows Verified badge on owned verified card', async () => {
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ ...ownedOverrides, is_verified: true })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(
          screen.getByText(/VERIFIED/i, { selector: '[data-testid="assistant-status-badge"]' })
        ).toBeInTheDocument()
      })
    })
  })

  describe('Marketplace Review Status — flag disabled', () => {
    it('shows no status badge on an owned pending, verified card', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            ...ownedOverrides,
            marketplace_status: MARKETPLACE_STATUS.PENDING_REVIEW,
            is_verified: true,
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      expect(
        screen.queryByText(/VERIFIED|REVIEW|REJECTED/i, {
          selector: '[data-testid="assistant-status-badge"]',
        })
      ).not.toBeInTheDocument()
    })
  })

  describe('Initial Page Load', () => {
    it('loads and displays assistants list on PROJECT tab', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: {
          page: 0,
          per_page: 12,
          pages: 1,
          total: 1,
        },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByText('1 ASSISTANT')).toBeInTheDocument()
      })
    })

    it('shows empty state when no assistants found', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText(/no assistants/i)).toBeInTheDocument()
      })
    })
  })

  describe('Tab Navigation', () => {
    it('loads and displays marketplace assistants on MARKETPLACE tab', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            id: 'marketplace-1',
            name: 'Marketplace Assistant',
            is_global: true,
          }),
        ],
        pagination: {
          page: 0,
          per_page: 12,
          pages: 1,
          total: 5,
        },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByText('5 ASSISTANTS')).toBeInTheDocument()
      })
    })

    it('loads and displays favorites when feature flag enabled', async () => {
      mockAPI('GET', 'v1/config', [
        {
          id: 'features:favorites',
          settings: { enabled: true },
        },
      ])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: [
          createAssistantFixture({
            id: 'fav-assistant-1',
            name: 'Favorite Assistant',
          }),
        ],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 3,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite Assistant')).toBeInTheDocument()
      })
    })

    it('navigates to templates tab and loads prebuilt assistants', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            id: 'template-1',
            name: 'Template Assistant',
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })

      renderPage('/assistants/templates')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.getByText('Template Assistant')).toBeInTheDocument()
      })
    })
    // Templates load through assistantsStore.loadAssistantTemplates, not useAssistantsList, so
    // they need their own search version for the count to be announced.
    it('announces the result count after a search on the templates tab', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(3, 'Template'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 3 },
      })

      renderPage('/assistants/templates')

      await waitFor(() => {
        expect(screen.getByText('Template 1')).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ id: 'ai-template', name: 'AI Template' })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'AI')

      await waitFor(() => {
        expect(screen.getByText('AI Template')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(liveRegionTexts()).toContain('1 template')
      })
    })

    it('announces the result count after the search is cleared', async () => {
      window.history.replaceState({}, '', '/')
      localStorage.clear()
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(3, 'Assistant'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 3 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Assistant 1')).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ id: 'ai-assistant', name: 'AI Assistant' })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      const searchInput = screen.getByPlaceholderText('Search')
      await user.type(searchInput, 'AI')
      await waitFor(() => {
        expect(liveRegionTexts()).toContain('1 assistant')
      })

      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(3, 'Assistant'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 3 },
      })
      await user.clear(searchInput)
      await waitFor(() => {
        expect(liveRegionTexts()).toContain('3 assistants')
      })
    })

    it('does not announce the count when the page opens without a search', async () => {
      // Filters are saved to the URL and to storage, which earlier tests in this file leave behind.
      window.history.replaceState({}, '', '/')
      localStorage.clear()
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(3, 'Template'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 3 },
      })

      renderPage('/assistants/templates')

      await waitFor(() => {
        expect(screen.getByText('Template 1')).toBeInTheDocument()
      })
      await new Promise((resolve) => {
        setTimeout(resolve, 1100)
      })
      expect(liveRegionTexts()).not.toContain('3 templates')
    })
  })

  describe('Create Actions', () => {
    it('navigates to create assistant page when Create Assistant button clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Create Assistant' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Create Assistant' }))

      expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-assistant' })
    })

    it('navigates to create remote assistant page when button clicked and config enabled', async () => {
      mockAPI('GET', 'v1/config', [
        {
          id: 'remoteAssistant',
          settings: { enabled: true },
        },
      ])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Create Remote Assistant' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Create Remote Assistant' }))

      expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-remote-assistant' })
    })

    it('hides Create Remote Assistant button when config flag disabled', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Create Assistant' })).toBeInTheDocument()
      })

      expect(
        screen.queryByRole('button', { name: 'Create Remote Assistant' })
      ).not.toBeInTheDocument()
    })

    it('Create CodeMinion shows only with features:codeminions', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      const { unmount } = renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Create Assistant' })).toBeInTheDocument()
      })
      expect(screen.queryByRole('button', { name: 'Create CodeMinion' })).not.toBeInTheDocument()
      unmount()

      // The config loaded once for this test; switch the flag on in the store it went to
      appInfoStore.configs = [{ id: 'features:codeminions', settings: { enabled: true } }]
      renderPage('/assistants')

      await user.click(await screen.findByRole('button', { name: 'Create CodeMinion' }))

      expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-codeminion' })
    })
  })

  describe('Card Interactions', () => {
    it('navigates to assistant details when card clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      await user.click(screen.getByText('Test Assistant'))

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'assistant',
            params: expect.objectContaining({ id: 'assistant-1' }),
          })
        )
      })
    })

    it('starts chat when chat button clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/conversations/new', {
        id: 'new-chat-123',
        conversation_name: 'New Chat',
        history: [],
        assistant_ids: ['assistant-1'],
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const chatButton = screen.getByRole('button', { name: 'Start chat with Test Assistant' })
      await user.click(chatButton)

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

  describe('Context Menu Actions', () => {
    it('deletes assistant when delete action confirmed', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ user_abilities: ['read', 'write', 'delete'] })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('DELETE', 'v1/assistants/assistant-1', { success: true })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      const confirmButton = await screen.findByRole('button', { name: /^Delete$/i })
      await user.click(confirmButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/assistant-1'),
          expect.objectContaining({ method: 'DELETE' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })

    it('shows modal close after delete error', async () => {
      // Suppress expected error log from ActionConfirmationModal
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ user_abilities: ['read', 'write', 'delete'] })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('DELETE', 'v1/assistants/assistant-1', { error: 'Failed to delete' }, 422)

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      const confirmButton = await screen.findByRole('button', { name: /^Delete$/i })
      await user.click(confirmButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/assistant-1'),
          expect.objectContaining({ method: 'DELETE' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      consoleErrorSpy.mockRestore()
    })

    it('navigates to edit page when edit action clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'edit-assistant',
          params: expect.objectContaining({ id: 'assistant-1' }),
        })
      )
    })

    it('navigates to clone page when clone action clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Clone' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Clone' }))

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'clone-assistant',
          params: expect.objectContaining({ id: 'assistant-1' }),
        })
      )
    })

    it.skip('opens export popup when export action clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const menuButton = await screen.findByRole('button', { name: /^More options( |$)/ })
      await user.click(menuButton)

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Export' })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('menuitem', { name: 'Export' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByText(/export assistant/i)).toBeInTheDocument()
      })
    })
  })

  describe('Reactions and Preferences', () => {
    it('toggles like when like button clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ is_global: true })],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('POST', 'v1/assistants/assistant-1/reactions', { like_count: 1, dislike_count: 0 })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const likeButton = screen.getByRole('button', { name: 'Like Test Assistant, 0' })
      await user.click(likeButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/assistant-1/reactions'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Remove like from Test Assistant, 1' })
        ).toBeInTheDocument()
      })
    })

    it('pins assistant when pin button clicked (no confirmation)', async () => {
      mockAPI('GET', 'v1/config', [
        {
          id: 'features:pinnedAssistants',
          settings: { enabled: true },
        },
      ])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: ['assistant-1'],
        favorites: { assistants: [], workflows: [], skills: [] },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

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

    it('adds favorite when favorite button clicked (no confirmation)', async () => {
      mockAPI('GET', 'v1/config', [
        {
          id: 'features:favorites',
          settings: { enabled: true },
        },
      ])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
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
        favorites: { assistants: ['assistant-1'], workflows: [], skills: [] },
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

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
  })

  describe('Pinned and favorited state derived from preferences', () => {
    const bothFlags = [
      { id: 'features:pinnedAssistants', settings: { enabled: true } },
      { id: 'features:favorites', settings: { enabled: true } },
    ]
    const preferencesWithAssistant = {
      user_id: 'test-user-id',
      pinned_assistants: ['assistant-1'],
      favorites: { assistants: ['assistant-1'], workflows: [], skills: [] },
    }
    const mockUser = () =>
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
    const countAssistantListCalls = () =>
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
        ([url, init]) => String(url).includes('v1/assistants') && (init?.method ?? 'GET') === 'GET'
      ).length

    it('flips pin and star when preferences arrive after the list, without refetching the list', async () => {
      mockAPI('GET', 'v1/config', bothFlags)
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      expect(await screen.findByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      const listCallsBefore = countAssistantListCalls()

      act(() => {
        preferencesStore.preferences = preferencesWithAssistant
      })

      expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
      expect(countAssistantListCalls()).toBe(listCallsBefore)
    })

    it('shows pinned and favorited on first render when preferences are set before the list', async () => {
      preferencesStore.preferences = preferencesWithAssistant
      mockAPI('GET', 'v1/config', bothFlags)
      mockUser()
      mockAPI('GET', 'v1/preferences/test-user-id', preferencesWithAssistant)
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Pin assistant' })).not.toBeInTheDocument()
    })

    it('PUTs the appended pinned list and shows the card pinned', async () => {
      mockAPI('GET', 'v1/config', bothFlags)
      mockUser()
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: ['assistant-1'],
        favorites: { assistants: [], workflows: [], skills: [] },
      })

      renderPage('/assistants')

      await user.click(await screen.findByRole('button', { name: 'Pin assistant' }))

      expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
      const putCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        ([url, init]) =>
          String(url).includes('v1/preferences/test-user-id') && init?.method === 'PUT'
      )
      expect(JSON.parse(putCall![1].body)).toEqual({ pinned_assistants: ['assistant-1'] })
    })

    it('favorites then unfavorites, PUTting the matching favorites list each time', async () => {
      mockAPI('GET', 'v1/config', bothFlags)
      mockUser()
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: ['assistant-1'], workflows: [], skills: [] },
      })

      renderPage('/assistants')

      await user.click(await screen.findByRole('button', { name: 'Add to favorites' }))
      await user.click(await screen.findByRole('button', { name: 'Remove from favorites' }))

      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        pinned_assistants: [],
        favorites: { assistants: [], workflows: [], skills: [] },
      })
      await user.click(await screen.findByRole('button', { name: 'Remove' }))

      expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      const putBodies = (global.fetch as ReturnType<typeof vi.fn>).mock.calls
        .filter(
          ([url, init]) =>
            String(url).includes('v1/preferences/test-user-id') && init?.method === 'PUT'
        )
        .map(([, init]) => JSON.parse(init.body))
      expect(putBodies).toEqual([
        {
          favorites: {
            assistants: ['assistant-1'],
            workflows: [],
            skills: [],
            hosted_applications: [],
          },
        },
        { favorites: { assistants: [], workflows: [], skills: [], hosted_applications: [] } },
      ])
    })

    it('shows a Favorites tab item pinned after preferences arrive', async () => {
      mockAPI('GET', 'v1/config', bothFlags)
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: [createAssistantFixture()],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 1,
      })
      mockUser()
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/favorites')

      expect(await screen.findByText('Test Assistant')).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Pin assistant' })).toBeInTheDocument()
      })

      act(() => {
        preferencesStore.preferences = preferencesWithAssistant
      })

      expect(await screen.findByRole('button', { name: 'Unpin assistant' })).toBeInTheDocument()
    })
  })

  describe('Filters and Pagination', () => {
    it('applies filters and reloads assistants list', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'AI')

      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            id: 'ai-assistant',
            name: 'AI Assistant',
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      await new Promise((resolve) => {
        setTimeout(resolve, 1100)
      })

      const isAssistantsCall = (call: any[]) => call[0].includes('v1/assistants')

      await waitFor(() => {
        const { calls } = (global.fetch as any).mock
        const assistantsCalls = calls.filter(isAssistantsCall)
        expect(assistantsCalls.length).toBeGreaterThan(1)
      })

      await waitFor(() => {
        expect(screen.getByText('AI Assistant')).toBeInTheDocument()
      })
    })

    it('changes page when pagination button clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({ id: '1', name: 'Assistant 1' }),
          createAssistantFixture({ id: '2', name: 'Assistant 2' }),
        ],
        pagination: { page: 0, per_page: 12, pages: 3, total: 30 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Assistant 1')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Page 2' })).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({ id: '13', name: 'Assistant 13' }),
          createAssistantFixture({ id: '14', name: 'Assistant 14' }),
        ],
        pagination: { page: 1, per_page: 12, pages: 3, total: 30 },
      })

      await user.click(screen.getByRole('button', { name: 'Page 2' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.getByText('Assistant 13')).toBeInTheDocument()
      })
    })
  })

  describe('Marketplace sorting visibility', () => {
    it('shows Sort by and Sort order on Marketplace', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [
          createAssistantFixture({
            id: 'marketplace-1',
            name: 'Marketplace Assistant',
            is_global: true,
          }),
        ],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/users', { data: [] })
      mockAPI('GET', 'v1/assistants/categories', [])

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace Assistant')).toBeInTheDocument()
        // Prod renders labels via .toUpperCase() in the AccordionTab header.
        expect(screen.getAllByText('SORT BY').length).toBeGreaterThan(0)
        expect(screen.getAllByText('SORT ORDER').length).toBeGreaterThan(0)
      })
    })

    it('does not show Sort by or Sort order on Project Assistants', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })
      mockAPI('GET', 'v1/projects', { data: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      expect(screen.queryByText('SORT BY')).not.toBeInTheDocument()
      expect(screen.queryByText('SORT ORDER')).not.toBeInTheDocument()
    })

    it('does not show Sort by or Sort order on Favorites', async () => {
      mockAPI('GET', 'v1/config', [
        {
          id: 'features:favorites',
          settings: { enabled: true },
        },
      ])
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        name: 'Test User',
        username: 'testuser',
        applications: [],
      })
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: [
          createAssistantFixture({
            id: 'fav-assistant-1',
            name: 'Favorite Assistant',
          }),
        ],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 3,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite Assistant')).toBeInTheDocument()
      })

      expect(screen.queryByText('SORT BY')).not.toBeInTheDocument()
      expect(screen.queryByText('SORT ORDER')).not.toBeInTheDocument()
    })
  })

  describe('Project filter display name', () => {
    beforeEach(() => {
      projectDisplayNamesStore.cache = {}
      localStorage.clear()
    })

    it('shows project display name in filter chip on refresh (resolved state)', async () => {
      localStorage.setItem(
        'test-user-id_filters_assistants.visible_to_user',
        JSON.stringify({ project: ['non-roster-proj'] })
      )

      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 'test@example.com',
        name: 'Test User',
        username: 'testuser',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })

      mockAPI('GET', 'v1/projects/non-roster-proj', {
        name: 'non-roster-proj',
        display_name: 'Non Roster Project',
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('non-roster-proj (Non Roster Project)')).toBeInTheDocument()
      })
    })

    it('shows technical name when display name unavailable (fallback state)', async () => {
      localStorage.setItem(
        'test-user-id_filters_assistants.visible_to_user',
        JSON.stringify({ project: ['non-roster-proj'] })
      )

      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 'test@example.com',
        name: 'Test User',
        username: 'testuser',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: [],
        projects: [],
      })

      mockAPI('GET', 'v1/projects/non-roster-proj', {
        name: 'non-roster-proj',
        display_name: null,
      })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('non-roster-proj')).toBeInTheDocument()
      })
    })
  })

  describe('Marketplace Pagination', () => {
    it('shows next page of marketplace assistants when pagination button is clicked', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(25, 'Marketplace'),
        pagination: { page: 0, per_page: 12, pages: 3, total: 25 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace 1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Page 2' })).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(25, 'Marketplace').slice(12, 24),
        pagination: { page: 1, per_page: 12, pages: 3, total: 25 },
      })

      await user.click(screen.getByRole('button', { name: 'Page 2' }))

      await waitFor(() => {
        expect(screen.getByText('Marketplace 13')).toBeInTheDocument()
        expect(screen.queryByText('Marketplace 1')).not.toBeInTheDocument()
      })
    })

    it('reloads marketplace assistants when per-page selection changes', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(25, 'Marketplace'),
        pagination: { page: 0, per_page: 12, pages: 3, total: 25 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace 1')).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture({ id: 'marketplace-perpage', name: 'Marketplace PerPage' })],
        pagination: { page: 0, per_page: 24, pages: 2, total: 25 },
      })

      const perPageSelect = document.getElementById('per-page') as HTMLElement
      fireEvent.click(perPageSelect)
      fireEvent.click(screen.getByLabelText('24 items'))

      await waitFor(() => {
        expect(screen.getByText('Marketplace PerPage')).toBeInTheDocument()
      })

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('per_page=24'),
        expect.anything()
      )
    })

    it('does not show pagination buttons when marketplace assistants fit on one page', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(6, 'Marketplace'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 6 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
      })
    })

    it('Previous page button absent on first page for marketplace', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(25, 'Marketplace'),
        pagination: { page: 0, per_page: 12, pages: 3, total: 25 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace 1')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    })

    it('Next page button absent on last page for marketplace', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(25, 'Marketplace').slice(24, 25),
        pagination: { page: 2, per_page: 12, pages: 3, total: 25 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace 25')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    })
  })

  describe('Favorites Pagination', () => {
    const mockFavoritesFeatureFlag = () =>
      mockAPI('GET', 'v1/config', [
        {
          id: 'features:favorites',
          settings: { enabled: true },
        },
      ])

    it('shows next page of favorite assistants when pagination button is clicked', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(25, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Page 2' })).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(25, 'Favorite').slice(12, 24),
        page: 1,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      await user.click(screen.getByRole('button', { name: 'Page 2' }))

      await waitFor(() => {
        expect(screen.getByText('Favorite 13')).toBeInTheDocument()
        expect(screen.queryByText('Favorite 1')).not.toBeInTheDocument()
      })

      expect(mockRouterState.replace).not.toHaveBeenCalled()
    })

    it('reloads favorite assistants when per-page selection changes', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(25, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: [createAssistantFixture({ id: 'favorite-perpage', name: 'Favorite PerPage' })],
        page: 0,
        per_page: 24,
        pages: 2,
        total: 25,
      })

      const perPageSelect = document.getElementById('per-page') as HTMLElement
      fireEvent.click(perPageSelect)
      fireEvent.click(screen.getByLabelText('24 items'))

      await waitFor(() => {
        expect(screen.getByText('Favorite PerPage')).toBeInTheDocument()
      })

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('per_page=24'),
        expect.anything()
      )
    })

    it('does not show pagination buttons when favorite assistants fit on one page', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(6, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 1,
        total: 6,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
      })
    })

    it('Previous page button absent on first page for favorites', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(25, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    })

    it('Next page button absent on last page for favorites', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/assistants', {
        data: createAssistants(25, 'Favorite').slice(24, 25),
        page: 2,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/assistants/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 25')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    })
  })

  describe('Integration Type Filter', () => {
    beforeEach(() => {
      localStorage.clear()
    })

    it('selecting an integration_type value fires the API with that filter', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      await selectMultiSelectOptions('Integration Type', ['Jira'], { user })

      await waitFor(() => {
        const assistantsCalls = (global.fetch as any).mock.calls.filter((call: any[]) =>
          call[0].includes('v1/assistants')
        )
        const found = assistantsCalls.some((call: any[]) =>
          decodeURIComponent(call[0]).includes('"integration_type":["Jira"]')
        )
        expect(found).toBe(true)
      })
    })

    it('combining integration_type with a search term fires both filters in the same request', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'AI')

      await selectMultiSelectOptions('Integration Type', ['Jira'], { user })

      await waitFor(() => {
        const assistantsCalls = (global.fetch as any).mock.calls.filter((call: any[]) =>
          call[0].includes('v1/assistants')
        )
        const found = assistantsCalls.some((call: any[]) => {
          const decoded = decodeURIComponent(call[0])
          return (
            decoded.includes('"integration_type":["Jira"]') && decoded.includes('"search":"AI"')
          )
        })
        expect(found).toBe(true)
      })
    })
  })

  describe('MCP Config ID Filter', () => {
    beforeEach(() => {
      localStorage.clear()
      vi.clearAllMocks()
    })

    afterEach(() => {
      window.history.pushState({}, '', '/')
    })

    const MCP_INVALID_MESSAGE = 'This MCP server could not be found.'

    it('shows a distinct message when mcp_config_ids references an unknown or inaccessible MCP', async () => {
      const { mcpStore } = await import('@/store/mcp')
      vi.mocked(mcpStore.getConfig).mockRejectedValue(new Response(null, { status: 404 }))
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      window.history.pushState({}, '', '/assistants/project?mcp_config_ids=unknown-id')
      renderPage('/assistants/project?mcp_config_ids=unknown-id')

      await waitFor(() => {
        expect(screen.getByText(MCP_INVALID_MESSAGE)).toBeInTheDocument()
      })
      expect(screen.queryByText('No assistants found.')).not.toBeInTheDocument()
    })

    it('keeps the generic empty state when the MCP lookup fails transiently', async () => {
      const { mcpStore } = await import('@/store/mcp')
      vi.mocked(mcpStore.getConfig).mockRejectedValue(new Error('network'))
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      window.history.pushState({}, '', '/assistants/project?mcp_config_ids=some-id')
      renderPage('/assistants/project?mcp_config_ids=some-id')

      await waitFor(() => {
        expect(screen.getByText('No assistants found.')).toBeInTheDocument()
      })
      expect(screen.queryByText(MCP_INVALID_MESSAGE)).not.toBeInTheDocument()
    })

    it('hydrates mcp_config_ids from the URL into the assistants query', async () => {
      const { mcpStore } = await import('@/store/mcp')
      vi.mocked(mcpStore.getConfig).mockResolvedValue({ id: 'mcp-1', name: 'GitHub MCP' } as any)
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      window.history.pushState({}, '', '/assistants/project?mcp_config_ids=mcp-1')
      renderPage('/assistants/project?mcp_config_ids=mcp-1')

      await waitFor(() => {
        const call = (global.fetch as any).mock.calls.find((c: any[]) =>
          String(c[0]).includes('v1/assistants')
        )
        expect(call).toBeDefined()
        expect(decodeURIComponent(String(call[0]))).toContain('"mcp_config_ids":["mcp-1"]')
      })
    })

    it('selects mcp_config_ids and verifies it is sent in API request payload', async () => {
      const { mcpStore } = await import('@/store/mcp')
      vi.mocked(mcpStore.searchConfigs).mockResolvedValue([
        { id: 'mcp-1', name: 'MCP Server 1' } as any,
        { id: 'mcp-2', name: 'MCP Server 2' } as any,
      ])

      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      await selectMultiSelectOptions('MCP servers', ['MCP Server 1'], { user })

      await waitFor(() => {
        const assistantsCalls = (global.fetch as any).mock.calls.filter((call: any[]) =>
          call[0].includes('v1/assistants')
        )
        const found = assistantsCalls.some((call: any[]) =>
          decodeURIComponent(call[0]).includes('"mcp_config_ids":["mcp-1"]')
        )
        expect(found).toBe(true)
      })
    })

    it('combines mcp_config_ids with search in same request', async () => {
      const { mcpStore } = await import('@/store/mcp')
      vi.mocked(mcpStore.searchConfigs).mockResolvedValue([
        { id: 'mcp-1', name: 'MCP Server 1' } as any,
      ])

      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants', {
        data: [createAssistantFixture()],
        pagination: { page: 0, per_page: 12, pages: 1, total: 1 },
      })
      mockAPI('GET', 'v1/user/reactions', { items: [] })

      renderPage('/assistants')

      await waitFor(() => {
        expect(screen.getByText('Test Assistant')).toBeInTheDocument()
      })

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'Filter')

      await selectMultiSelectOptions('MCP servers', ['MCP Server 1'], { user })

      await waitFor(() => {
        const assistantsCalls = (global.fetch as any).mock.calls.filter((call: any[]) =>
          call[0].includes('v1/assistants')
        )
        const found = assistantsCalls.some((call: any[]) => {
          const decoded = decodeURIComponent(call[0])
          return (
            decoded.includes('"mcp_config_ids":["mcp-1"]') && decoded.includes('"search":"Filter"')
          )
        })
        expect(found).toBe(true)
      })
    })
  })
})
