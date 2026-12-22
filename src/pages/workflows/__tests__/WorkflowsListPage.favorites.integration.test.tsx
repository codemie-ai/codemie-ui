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

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { preferencesStore } from '@/store/preferences'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import {
  createWorkflowFixture,
  createWorkflows,
  createWorkflowsResponse,
  setupUser,
  waitForWorkflowLoaded,
} from './WorkflowsListPage.fixtures'

describe('WorkflowsListPage - Integration', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockRouterState.push.mockClear()
    mockRouterState.replace.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    preferencesStore.preferences = null
  })

  describe('Favorites', () => {
    it('adds workflow to favorites when favorite button clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1', is_favorited: false })])
      )
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        navigation_expanded: true,
        sidebar_expanded: true,
        pinned_assistants: [],
        favorites: { assistants: [], skills: [], workflows: ['workflow-1'] },
      })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const favoriteButton = await waitFor(() =>
        screen.getByRole('button', { name: 'Add to favorites' })
      )
      await user.click(favoriteButton)

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
      })
    })

    it('shows confirmation popup when removing workflow from favorites', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        navigation_expanded: true,
        sidebar_expanded: true,
        pinned_assistants: [],
        favorites: { assistants: [], skills: [], workflows: ['workflow-1'] },
      })
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1' })])
      )

      await preferencesStore.fetchPreferences('test-user-id')
      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const favoriteButton = await waitFor(() =>
        screen.getByRole('button', { name: 'Remove from favorites' })
      )
      await user.click(favoriteButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByText('Remove from favorites')).toBeInTheDocument()
        expect(
          screen.getByText(/Test Workflow will be removed from your favorites/i)
        ).toBeInTheDocument()
      })
    })

    it('removes workflow from favorites when confirmed in popup', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        navigation_expanded: true,
        sidebar_expanded: true,
        pinned_assistants: [],
        favorites: { assistants: [], skills: [], workflows: ['workflow-1'] },
      })
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1' })])
      )
      mockAPI('PUT', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        navigation_expanded: true,
        sidebar_expanded: true,
        pinned_assistants: [],
        favorites: { assistants: [], skills: [], workflows: [] },
      })

      await preferencesStore.fetchPreferences('test-user-id')
      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const favoriteButton = await waitFor(() =>
        screen.getByRole('button', { name: 'Remove from favorites' })
      )
      await user.click(favoriteButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const removeButton = await screen.findByRole('button', { name: /^Remove$/i })

      await user.click(removeButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/preferences/test-user-id'),
          expect.objectContaining({ method: 'PUT' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      })
    })

    it('cancels remove from favorites when cancel clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/preferences/test-user-id', {
        user_id: 'test-user-id',
        navigation_expanded: true,
        sidebar_expanded: true,
        pinned_assistants: [],
        favorites: { assistants: [], skills: [], workflows: ['workflow-1'] },
      })
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1' })])
      )

      await preferencesStore.fetchPreferences('test-user-id')
      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const favoriteButton = await waitFor(() =>
        screen.getByRole('button', { name: 'Remove from favorites' })
      )

      await user.click(favoriteButton)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const cancelButton = screen.getByRole('button', { name: 'Cancel' })
      await user.click(cancelButton)

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeInTheDocument()
    })
  })

  describe('Favorites List Loading', () => {
    it('loads favorites list via fetchFavoriteWorkflows', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: [createWorkflowFixture({ name: 'Favorite Workflow', is_favorited: true })],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 1,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite Workflow')).toBeInTheDocument()
      })

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('v1/preferences/test-user-id/favorites/workflows'),
        expect.anything()
      )
    })

    it('applies filters in favorites scope via onApply callback', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: [createWorkflowFixture({ name: 'Favorite Workflow' })],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 1,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite Workflow')).toBeInTheDocument()
      })

      const searchInput = screen.getByPlaceholderText('Search')
      await user.type(searchInput, 'mySearch')

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: [createWorkflowFixture({ name: 'Searched Favorite' })],
        page: 0,
        per_page: 12,
        pages: 1,
        total: 1,
      })

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('search=mySearch'),
          expect.anything()
        )
      })
    })
  })

  describe('Favorites Pagination', () => {
    const mockFavoritesFeatureFlag = () =>
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])

    it('shows next page of favorite workflows when pagination button is clicked', async () => {
      const user = setupUser()
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(12, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Page 2' })).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(24, 'Favorite').slice(12),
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

      expect(mockRouterState.push).not.toHaveBeenCalled()
    })

    it('reloads favorite workflows when per-page selection changes', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(12, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: [createWorkflowFixture({ id: 'favorite-perpage', name: 'Favorite PerPage' })],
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

    it('does not show pagination buttons when favorite workflows fit on one page', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(6, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 1,
        total: 6,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
      })
    })

    it('Previous page button absent on first page for favorites', async () => {
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(12, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    })

    it('Next page button absent on last page for favorites', async () => {
      // Unlike Assistants Favorites (and the Workflows ALL/MY/MARKETPLACE scopes), the
      // Workflows Favorites tab's `currentPage` comes from local click-driven state
      // (useFavoriteWorkflows' `favoritesPage`), not from the fetched response's `page`
      // field — so the last page must be reached via a real click, not just seeded in
      // the mock response's envelope.
      const user = setupUser()
      mockFavoritesFeatureFlag()
      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(12, 'Favorite'),
        page: 0,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      renderPage('/workflows/favorites')

      await waitFor(() => {
        expect(screen.getByText('Favorite 1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Page 3' })).toBeInTheDocument()
      })

      mockAPI('GET', 'v1/preferences/test-user-id/favorites/workflows', {
        data: createWorkflows(25, 'Favorite').slice(24, 25),
        page: 2,
        per_page: 12,
        pages: 3,
        total: 25,
      })

      await user.click(screen.getByRole('button', { name: 'Page 3' }))

      await waitFor(() => {
        expect(screen.getByText('Favorite 25')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    })
  })
})
