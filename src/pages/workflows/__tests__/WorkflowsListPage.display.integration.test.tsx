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

import { mockRouterState, replace } from '@/hooks/__mocks__/useVueRouter'
import { INITIAL_WORKFLOWS_FILTERS } from '@/pages/workflows/constants'
import { preferencesStore } from '@/store/preferences'
import { workflowsStore } from '@/store/workflows'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import {
  createWorkflowFixture,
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

  describe('Initial Page Load', () => {
    it('loads and displays workflows on ALL tab', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('1 WORKFLOW')).toBeInTheDocument()
      })
    })

    it('loads and displays workflows on MY tab with filter_by_user=true', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/my')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('filter_by_user=true'),
          expect.anything()
        )
      })
    })

    it('loads and displays marketplace workflows on MARKETPLACE tab', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({
            id: 'marketplace-1',
            is_global: true,
            name: 'Marketplace Workflow',
          }),
        ])
      )

      renderPage('/workflows/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Marketplace Workflow')).toBeInTheDocument()
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('scope=marketplace'),
          expect.anything()
        )
      })
    })

    it('shows empty state when no workflows found', async () => {
      mockAPI('GET', 'v1/workflows', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText(/no workflows found/i)).toBeInTheDocument()
      })
    })

    it('displays pluralized count correctly - singular', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse([createWorkflowFixture()]))

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('1 WORKFLOW')).toBeInTheDocument()
      })
    })

    it('displays pluralized count correctly - plural', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ id: '1' }),
          createWorkflowFixture({ id: '2' }),
        ])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('2 WORKFLOWS')).toBeInTheDocument()
      })
    })
  })

  describe('Create Workflow Button', () => {
    it('navigates to new workflow page when Create Workflow clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const createButton = screen.getByRole('button', { name: /create workflow/i })
      await user.click(createButton)

      expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-workflow' })
    })
  })

  describe('Workflow Display', () => {
    it('displays workflow name', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Display Test Workflow' })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Display Test Workflow')).toBeInTheDocument()
      })
    })

    it('displays workflow description when present', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ description: 'This is a test description' }),
        ])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('This is a test description')).toBeInTheDocument()
      })
    })

    it('does not display description section when null', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ description: undefined })])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      expect(screen.queryByText(/test description/i)).not.toBeInTheDocument()
    })

    it('shows marketplace usage count for global workflows', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ is_global: true, unique_users_count: 5 })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('5 uses')).toBeInTheDocument()
      })
      expect(screen.getByLabelText('5 uses')).toBeInTheDocument()
    })

    it('does not show marketplace usage for private workflows', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ is_global: false })])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      expect(screen.queryByText(/^\d+ uses?$/)).not.toBeInTheDocument()
      expect(screen.queryByRole('status', { name: /\suses?$/i })).not.toBeInTheDocument()
    })

    it('shows Shared with Project text when workflow is shared', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ shared: true })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Shared with Project')).toBeInTheDocument()
      })
    })

    it('shows Not shared text when workflow is not shared', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ shared: false })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Not shared')).toBeInTheDocument()
      })
    })

    it('displays author name when present', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({
            created_by: {
              name: 'Jane Smith',
              username: 'jane.smith',
              user_id: 'user-2',
              id: 'user-2',
            },
          }),
        ])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('by Jane Smith')).toBeInTheDocument()
      })
    })

    it('displays "by System" when author is null', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ created_by: undefined })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('by System')).toBeInTheDocument()
      })
    })

    it('shows singular "1 use" for one use', async () => {
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ is_global: true, unique_users_count: 1 })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('1 use')).toBeInTheDocument()
      })
      expect(screen.getByLabelText('1 use')).toBeInTheDocument()
    })
  })

  describe('Pagination', () => {
    it('navigates to page 2 when page button clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture({ id: '1', name: 'Workflow 1' })],
        pagination: { page: 0, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Workflow 1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Page 2' })).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: '13', name: 'Page 2 Workflow' })])
      )

      await user.click(screen.getByRole('button', { name: 'Page 2' }))

      await waitFor(() => {
        expect(screen.getByText('Page 2 Workflow')).toBeInTheDocument()
      })
      expect(screen.queryByText('Workflow 1')).not.toBeInTheDocument()

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({ page: '2', perPage: '12' }),
        })
      )
    })

    it('Previous page button navigates correctly', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture({ name: 'Page 2 Workflow' })],
        pagination: { page: 1, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all?page=2')

      await waitFor(() => {
        expect(screen.getByText('Page 2 Workflow')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Previous page' })).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Page 1 Workflow' })])
      )

      await user.click(screen.getByRole('button', { name: 'Previous page' }))

      await waitFor(() => {
        expect(screen.getByText('Page 1 Workflow')).toBeInTheDocument()
      })
      expect(screen.queryByText('Page 2 Workflow')).not.toBeInTheDocument()

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({ page: '1' }),
        })
      )
    })

    it('Next page button navigates correctly', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture({ name: 'Page 1 Workflow' })],
        pagination: { page: 0, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Page 1 Workflow')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Page 2 Workflow' })])
      )

      await user.click(screen.getByRole('button', { name: 'Next page' }))

      await waitFor(() => {
        expect(screen.getByText('Page 2 Workflow')).toBeInTheDocument()
      })
      expect(screen.queryByText('Page 1 Workflow')).not.toBeInTheDocument()

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({ page: '2' }),
        })
      )
    })

    it('Previous page button absent on first page', async () => {
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture()],
        pagination: { page: 0, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument()
    })

    it('Next page button absent on last page', async () => {
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture()],
        pagination: { page: 2, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all?page=3')

      await waitForWorkflowLoaded('Test Workflow')

      expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    })
  })

  describe('Feature Flags', () => {
    it('displays all navigation tabs when favorites disabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: false } }])
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('My Workflows')).toBeInTheDocument()
        expect(screen.getByText('All Workflows')).toBeInTheDocument()
        expect(screen.getByText('Marketplace')).toBeInTheDocument()
        expect(screen.getByText('Templates')).toBeInTheDocument()
        expect(screen.queryByText('Favorites')).not.toBeInTheDocument()
      })
    })

    it('shows Favorites tab when feature flag enabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Favorites')).toBeInTheDocument()
      })
    })

    it('shows FavoriteButton when favorites feature enabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ is_favorited: false })])
      )

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      })
    })

    it('fills the favorite button when preferences arrive after the list, without refetching it', async () => {
      const countWorkflowListCalls = () =>
        (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
          ([url, init]) => String(url).includes('v1/workflows') && (init?.method ?? 'GET') === 'GET'
        ).length
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: true } }])
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1' })])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')
      expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeInTheDocument()
      const listCallsBefore = countWorkflowListCalls()

      act(() => {
        preferencesStore.preferences = {
          user_id: 'test-user-id',
          pinned_assistants: [],
          favorites: { assistants: [], skills: [], workflows: ['workflow-1'] },
        }
      })

      expect(
        await screen.findByRole('button', { name: 'Remove from favorites' })
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
      expect(countWorkflowListCalls()).toBe(listCallsBefore)
    })

    it('does NOT show FavoriteButton when favorites disabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'features:favorites', settings: { enabled: false } }])
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse([createWorkflowFixture()]))

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Add to favorites' })).not.toBeInTheDocument()
        expect(
          screen.queryByRole('button', { name: 'Remove from favorites' })
        ).not.toBeInTheDocument()
      })
    })
  })

  describe('Templates', () => {
    beforeEach(() => {
      ;(mockRouterState as any).path = '/workflows/templates'
    })

    afterEach(() => {
      ;(mockRouterState as any).path = '/'
    })

    it('loads and displays templates list', async () => {
      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-1',
          slug: 'data-pipeline',
          name: 'Data Pipeline',
          description: 'A data pipeline template',
        },
      ])

      renderPage('/workflows/templates')

      await waitFor(() => {
        expect(screen.getByText('Data Pipeline')).toBeInTheDocument()
        expect(screen.getByText('1 TEMPLATE')).toBeInTheDocument()
      })
    })

    it('navigates to template detail when template card clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-1',
          slug: 'data-pipeline',
          name: 'Data Pipeline',
          description: 'A data pipeline template',
        },
      ])

      renderPage('/workflows/templates')

      await waitFor(() => {
        expect(screen.getByText('Data Pipeline')).toBeInTheDocument()
      })

      const templateCard = screen.getByText('Data Pipeline')
      await user.click(templateCard)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'view-workflow-template',
        params: { slug: 'data-pipeline' },
      })
    })

    it('navigates to create workflow from template when Create Workflow button clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-1',
          slug: 'data-pipeline',
          name: 'Data Pipeline',
          description: 'A data pipeline template',
        },
      ])

      renderPage('/workflows/templates')

      await waitFor(() => {
        expect(screen.getByText('Data Pipeline')).toBeInTheDocument()
      })

      const createButtons = screen.getAllByRole('button', { name: /create workflow/i })
      const templateCreateButton = createButtons.find((btn) =>
        btn.closest('article')?.textContent?.includes('Data Pipeline')
      )

      if (templateCreateButton) {
        await user.click(templateCreateButton)

        expect(mockRouterState.push).toHaveBeenCalledWith({
          name: 'new-workflow-from-template',
          params: { slug: 'data-pipeline' },
        })
      }
    })

    it('shows empty state when no templates found', async () => {
      mockAPI('GET', 'v1/workflows/prebuilt', [])

      renderPage('/workflows/templates')

      await waitFor(() => {
        expect(screen.getByText(/no templates found/i)).toBeInTheDocument()
      })
    })

    afterEach(() => {
      workflowsStore.workflowsFilters = { ...INITIAL_WORKFLOWS_FILTERS }
      workflowsStore.workflowTemplates = []
      workflowsStore.workflowsTemplatesLoaded = false
      workflowsStore.workflowsTemplatesLoading = true
      localStorage.clear()
      replace.mockReset()
      ;(mockRouterState as any).query = {}
    })

    it('restores persisted search filter when returning via bare-path navigation', async () => {
      // Simulate what setFilters() writes: `${userId}_filters_${entityKey}`
      localStorage.setItem(
        'test-user-id_filters_workflows.templates',
        JSON.stringify({ name: 'Example' })
      )

      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-ex',
          slug: 'example-pipeline',
          name: 'Example Pipeline',
          description: 'An example template',
        },
      ])

      // Spy before render to capture the mount-time call
      const indexSpy = vi.spyOn(workflowsStore, 'indexWorkflowTemplates')

      renderPage('/workflows/templates')

      await waitFor(() => {
        expect(screen.getByText('Example Pipeline')).toBeInTheDocument()
      })

      expect(indexSpy).toHaveBeenCalledWith(0, 12, 'Example')

      indexSpy.mockRestore()
    })

    it('resets to full list after Clear All when returning via bare-path navigation', async () => {
      // Wire replace and push so they update mockRouterState.query,
      // making the URL change visible to WorkflowTemplates.useEffect on re-render.
      replace.mockImplementation(({ query }: any) => {
        ;(mockRouterState as any).query = query ?? {}
      })
      ;(mockRouterState as any).push = vi.fn(({ query }: any) => {
        ;(mockRouterState as any).query = query ?? {}
      })

      // Seed localStorage: what setFilters() would have written after a previous search
      localStorage.setItem(
        'test-user-id_filters_workflows.templates',
        JSON.stringify({ name: 'Example' })
      )

      // Filtered API response for the initial render
      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-ex',
          slug: 'example-pipeline',
          name: 'Example Pipeline',
          description: 'An example template',
        },
      ])

      renderPage('/workflows/templates')

      // Wait for filtered list to appear
      await waitFor(() => {
        expect(screen.getByText('Example Pipeline')).toBeInTheDocument()
      })

      // RED gate: restore effect must have called updateUrlWithFilters({ name: 'Example' })
      // which calls standalone replace({ query: { name: 'Example' } }).
      // Before fix: replace not called with name → this assertion fails.
      expect(replace).toHaveBeenCalledWith({ query: { name: 'Example' } })

      // Overwrite API mock with full list
      mockAPI('GET', 'v1/workflows/prebuilt', [
        {
          id: 'tmpl-dp',
          slug: 'data-pipeline',
          name: 'Data Pipeline',
          description: 'A data template',
        },
        {
          id: 'tmpl-ex',
          slug: 'example-pipeline',
          name: 'Example Pipeline',
          description: 'An example template',
        },
      ])

      // Click "Clear All" — clears local React state in Filters.tsx
      await userEvent.click(screen.getByText('Clear all'))

      // Advance 1100ms to fire the 1s debounce → handleApply({}) →
      // router.push({ page: '1' }) + replace({ query: {} }) → mockRouterState.query = {}
      await act(async () => {
        vi.advanceTimersByTime(1100)
      })

      // Force a Valtio-driven re-render of WorkflowTemplates by mutating subscribed state.
      // WorkflowTemplates uses useSnapshot(workflowsStore), so mutating workflowTemplates
      // triggers a re-render where route.query?.name is now undefined (changed from 'Example').
      // WorkflowTemplates.useEffect dep changes → indexWorkflowTemplates(0, 12, '') fires.
      await act(async () => {
        workflowsStore.workflowTemplates = []
      })

      // Full list must now be visible
      await waitFor(() => {
        expect(screen.getByText('Data Pipeline')).toBeInTheDocument()
      })
    })
  })

  describe('Scope-Specific Behavior', () => {
    it('renders per-page selector when pagination exists', async () => {
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture()],
        pagination: { page: 0, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('Show:')).toBeInTheDocument()
      })

      const perPageSelect = document.getElementById('per-page')
      expect(perPageSelect).toBeTruthy()
    })

    it('MY scope applies filter_by_user parameter', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/my')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('filter_by_user=true'),
          expect.anything()
        )
      })

      expect(screen.getByPlaceholderText('Search')).toHaveValue('')
    })

    it('hides Created By filter on MY scope', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/my')

      await waitForWorkflowLoaded('Test Workflow')

      expect(screen.queryByText('CREATED BY')).not.toBeInTheDocument()
    })

    it('shows only Categories and Created By filters on MARKETPLACE scope', async () => {
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'AI Tools', description: 'AI-related tools' },
      ])
      mockAPI('GET', 'v1/users/workflows-users', [])

      renderPage('/workflows/marketplace')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('CATEGORIES')).toBeInTheDocument()
        expect(screen.getByText('CREATED BY')).toBeInTheDocument()
        expect(screen.queryByText('PROJECT')).not.toBeInTheDocument()
        expect(screen.queryByText('SHARED')).not.toBeInTheDocument()
      })
    })
  })
})
