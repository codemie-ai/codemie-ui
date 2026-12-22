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
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MARKETPLACE_STATUS } from '@/constants/assistants'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { preferencesStore } from '@/store/preferences'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import {
  createAssistantFixture,
  createAssistants,
  ownedOverrides,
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
})
