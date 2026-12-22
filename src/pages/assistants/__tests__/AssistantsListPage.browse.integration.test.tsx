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

import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { preferencesStore } from '@/store/preferences'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { selectMultiSelectOptions } from '@/tests/component-interactions'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import {
  createAssistantFixture,
  createAssistants,
  liveRegionTexts,
} from './AssistantsListPage.fixtures'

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

  afterEach(() => {
    vi.useRealTimers()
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
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants', {
        data: createAssistants(3, 'Template'),
        pagination: { page: 0, per_page: 12, pages: 1, total: 3 },
      })

      renderPage('/assistants/templates')

      await waitFor(() => {
        expect(screen.getByText('Template 1')).toBeInTheDocument()
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100)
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

  describe('Filters and Pagination', () => {
    it('applies filters and reloads assistants list', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const fakeTimerUser = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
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
      await fakeTimerUser.clear(searchInput)
      await fakeTimerUser.type(searchInput, 'AI')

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

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100)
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
