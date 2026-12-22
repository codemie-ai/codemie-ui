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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { preferencesStore } from '@/store/preferences'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import { createAssistantFixture, createAssistants } from './AssistantsListPage.fixtures'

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
        data: createAssistants(12, 'Favorite'),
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
        data: createAssistants(24, 'Favorite').slice(12),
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
        data: createAssistants(12, 'Favorite'),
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
        data: createAssistants(12, 'Favorite'),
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
})
