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
import { preferencesStore } from '@/store/preferences'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { clickMenuOption, selectMultiSelectOptions } from '@/tests/component-interactions'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import {
  createWorkflowFixture,
  createWorkflowsResponse,
  setupUser,
  submitFilterViaSearch,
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

  describe('Workflow Actions', () => {
    it('navigates to workflow details when card clicked', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ id: 'workflow-1', name: 'Detail Workflow' }),
        ])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Detail Workflow')

      const workflowName = screen.getByText('Detail Workflow')
      await user.click(workflowName)

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'view-workflow',
          })
        )
      })
    })

    it('starts new chat when Start Chat button clicked', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ id: 'workflow-1', name: 'Chat Workflow' }),
        ])
      )
      mockAPI('GET', 'v1/conversations/new', {
        id: '',
        name: 'New Chat',
        history: [],
        assistant: null,
      })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Chat Workflow')

      const startChatButton = screen.getByRole('button', { name: 'Start Chat' })
      await user.click(startChatButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/conversations/new'),
          expect.anything()
        )
        expect(mockRouterState.push).toHaveBeenCalledWith({ name: 'new-chat' })
      })
    })

    it('opens execution popup when Start Execution button clicked', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({
            id: 'workflow-1',
            name: 'Execution Workflow',
            start_hint: 'Please describe your task',
          }),
        ])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Execution Workflow')

      const buttons = screen.getAllByRole('button', { name: 'Start Execution' })
      await user.click(buttons[0])

      await waitFor(() => {
        expect(screen.getByText('New Workflow Execution')).toBeInTheDocument()
      })
    })

    it('creates execution and navigates when form submitted', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({
            id: 'workflow-1',
            start_hint: 'Describe your task',
          }),
        ])
      )
      mockAPI('POST', 'v1/workflows/workflow-1/executions', {
        workflow_id: 'workflow-1',
        execution_id: 'exec-123',
      })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const startExecutionButtons = screen.getAllByRole('button', { name: 'Start Execution' })
      await user.click(startExecutionButtons[0])

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByText('New Workflow Execution')).toBeInTheDocument()
      })

      const dialog = screen.getByRole('dialog')
      const editorDiv = await waitFor(() => {
        const editor = dialog.querySelector('.workflow-execution-editor [contenteditable="true"]')
        if (!editor) throw new Error('Editor not found')
        return editor as HTMLElement
      })

      await user.click(editorDiv)
      await user.type(editorDiv, 'Run the data processing task')

      const createButton = screen.getByRole('button', { name: 'Create' })
      await user.click(createButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/workflows/workflow-1/executions'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({
          name: 'workflow-execution',
          params: { workflowId: 'workflow-1', executionId: 'exec-123' },
        })
      })
    })
  })

  describe('Context Menu', () => {
    it('navigates to details when View Details menu item clicked', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ id: 'workflow-1' })])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'View Details', user)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'view-workflow',
        params: { workflowId: 'workflow-1' },
      })
    })

    it('navigates to edit when Edit menu item clicked', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ id: 'workflow-1', user_abilities: ['write'] }),
        ])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Edit', user)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'edit-workflow',
        params: { id: 'workflow-1' },
      })
    })

    it('shows delete confirmation and deletes workflow when confirmed', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ id: 'workflow-1', user_abilities: ['delete'] }),
        ])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Delete', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      mockAPI('DELETE', 'v1/workflows/workflow-1', {})
      mockAPI('GET', 'v1/workflows', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      const deleteButton = await screen.findByRole('button', { name: /^Delete$/i })
      await user.click(deleteButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/workflows/workflow-1'),
          expect.objectContaining({ method: 'DELETE' })
        )
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })

    it('copies workflow link when Copy Link menu item clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse([createWorkflowFixture()]))

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Copy Link', user)
    })

    it('navigates to clone workflow when Clone menu item clicked', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse([createWorkflowFixture()]))

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Clone', user)

      expect(mockRouterState.push).toHaveBeenCalledWith({
        name: 'clone-workflow',
        params: { id: 'workflow-1' },
      })
    })

    it('cancels delete when Cancel clicked in confirmation modal', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ user_abilities: ['delete'] })])
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Delete', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const cancelButton = screen.getByRole('button', { name: 'Cancel' })
      await user.click(cancelButton)

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('v1/workflows/workflow-1'),
        expect.objectContaining({ method: 'DELETE' })
      )
    })
  })

  describe('Filters', () => {
    it('applies search filter with debounce and displays filtered results', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'matching')

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Matching Workflow' })])
      )

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        expect(screen.getByText('Matching Workflow')).toBeInTheDocument()
      })
      expect(screen.queryByText('Test Workflow')).not.toBeInTheDocument()

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({ name: 'matching', page: '1' }),
        })
      )
    })

    it('displays empty state when search returns no results', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const searchInput = screen.getByPlaceholderText('Search')
      await user.type(searchInput, 'nonexistent-workflow-xyz')

      mockAPI('GET', 'v1/workflows', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        expect(screen.getByText(/no workflows found/i)).toBeInTheDocument()
      })
      expect(screen.queryByText('Test Workflow')).not.toBeInTheDocument()
    })

    it('resets to page 1 when applying search filter', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', {
        data: [createWorkflowFixture()],
        pagination: { page: 1, per_page: 12, pages: 3, total: 36 },
      })

      renderPage('/workflows/all?page=2')

      await waitForWorkflowLoaded('Test Workflow')

      const searchInput = screen.getByPlaceholderText('Search')
      await user.type(searchInput, 'test')

      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith(
          expect.objectContaining({
            query: expect.objectContaining({
              page: '1',
            }),
          })
        )
      })
    })

    it('Project filter applies correctly', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
      mockAPI('GET', 'v1/user', {
        user_id: 'test-user-id',
        email: 'test@example.com',
        name: 'Test User',
        username: 'testuser',
        is_admin: false,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: ['Project A', 'Project B', 'Project C'],
        projects: [
          { name: 'Project A', display_name: 'Project A Display', is_project_admin: true },
          { name: 'Project B', display_name: 'Project B Display', is_project_admin: true },
          { name: 'Project C', display_name: 'Project C Display', is_project_admin: true },
        ],
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('PROJECT')).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Project A Workflow' })])
      )

      await selectMultiSelectOptions('Project', ['Project A Display', 'Project B Display'], {
        user,
      })

      await submitFilterViaSearch(user)

      await waitFor(() => {
        expect(screen.getByText('Project A Workflow')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByText(/Project A Display/)).toBeInTheDocument()
      })

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({
            project: ['Project A', 'Project B'],
            page: '1',
          }),
        })
      )
    })

    it('Created by filter applies correctly', async () => {
      vi.useRealTimers()
      const user = userEvent.setup()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
      mockAPI('GET', 'v1/workflows/users', [
        { username: 'testuser', name: 'Test User', email: 'test@example.com' },
        { username: 'user1', name: 'User One', email: 'user1@example.com' },
        { username: 'user2', name: 'User Two', email: 'user2@example.com' },
      ])

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('CREATED BY')).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'My Workflow' })])
      )

      const meCheckbox = screen.getByLabelText('Me')
      await waitFor(() => {
        expect(meCheckbox).toBeEnabled()
      })
      await user.click(meCheckbox)

      await submitFilterViaSearch(user)

      await waitFor(() => {
        expect(screen.getByText('My Workflow')).toBeInTheDocument()
      })

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({
            created_by: expect.any(String),
          }),
        })
      )
    })

    it('Shared filter applies correctly - With Project', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('SHARED')).toBeInTheDocument()
        expect(screen.getByText('With Project')).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Shared Workflow', shared: true })])
      )

      await user.click(screen.getByText('With Project'))

      await submitFilterViaSearch(user)

      await waitFor(() => {
        expect(screen.getByText('Shared Workflow')).toBeInTheDocument()
      })

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({
            shared: 'true',
          }),
        })
      )
    })

    it('Shared filter applies correctly - Not Shared', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('SHARED')).toBeInTheDocument()
        expect(screen.getByText('Not Shared')).toBeInTheDocument()
      })

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ name: 'Private Workflow', shared: false }),
        ])
      )

      await user.click(screen.getByText('Not Shared'))

      await submitFilterViaSearch(user)

      await waitFor(() => {
        expect(screen.getByText('Private Workflow')).toBeInTheDocument()
      })

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({
            shared: 'false',
          }),
        })
      )
    })

    it('Multiple filters apply together', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('Test Workflow')).toBeInTheDocument()
        expect(screen.getByText('SHARED')).toBeInTheDocument()
        expect(screen.getByText('With Project')).toBeInTheDocument()
      })

      await user.click(screen.getByText('With Project'))

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'test')

      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        const { calls } = mockRouterState.push.mock
        const lastCall = calls[calls.length - 1]
        if (lastCall?.[0]) {
          const query = lastCall[0].query || {}
          expect(query.name).toBe('test')
          expect(query.shared).toBe('true')
        }
      })
    })

    it('Clear all button resets all filters', async () => {
      const user = setupUser()
      const storageKey = 'test-user-id_filters_workflows.all'
      localStorage.setItem(storageKey, JSON.stringify({ name: 'test-query' }))
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const searchInput = screen.getByPlaceholderText('Search')
      expect(searchInput).toHaveValue('test-query')

      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      const clearButton = screen.getByRole('button', { name: /clear all/i })
      await user.click(clearButton)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100)
      })

      await waitFor(() => {
        expect(screen.getByPlaceholderText('Search')).toHaveValue('')
        const lastPush = mockRouterState.push.mock.calls.at(-1)?.[0]
        expect(lastPush?.query?.name).toBeUndefined()
      })
      localStorage.removeItem(storageKey)
    })
  })

  describe('Publish to Marketplace', () => {
    it('opens publish modal and shows form after validation', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ is_global: false, user_abilities: ['write'] }),
        ])
      )
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/publish/validate', {
        inline_credentials: [],
      })
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'AI Tools', description: 'AI-related tools' },
      ])

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Publish to Marketplace', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(
          screen.queryByText('Validating your workflow configuration...')
        ).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
      })
    })

    it('shows error when publishing without selecting category', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ is_global: false, user_abilities: ['write'] }),
        ])
      )
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/publish/validate', {
        inline_credentials: [],
      })
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'AI Tools', description: 'AI-related tools' },
      ])

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Publish to Marketplace', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
      })

      const publishButton = screen.getByRole('button', { name: 'Publish' })
      await user.click(publishButton)

      await waitFor(() => {
        expect(screen.getByText('Please select at least one category')).toBeInTheDocument()
      })

      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('shows inline credentials warning when validation returns credentials', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ is_global: false, user_abilities: ['write'] }),
        ])
      )
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/publish/validate', {
        inline_credentials: [{ key: 'API_KEY', value: 'secret' }],
      })
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'AI Tools', description: 'AI-related tools' },
      ])

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Publish to Marketplace', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
      })

      expect(
        screen.getByText('This workflow contains inline credentials that will be used by users.')
      ).toBeInTheDocument()
    })

    it('publishes workflow to marketplace when form submitted', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ is_global: false, user_abilities: ['write'] }),
        ])
      )
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/publish/validate', {
        inline_credentials: [],
      })
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'AI Tools', description: 'AI-related tools' },
      ])
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/publish', {})
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Publish to Marketplace', user)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
      })

      await selectMultiSelectOptions('Select up to 3 categories', ['AI Tools'], {
        user,
        closeAfter: false,
      })

      const publishButton = await waitFor(() => screen.getByRole('button', { name: 'Publish' }))
      await user.click(publishButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/workflows/workflow-1/marketplace/publish'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })

    it('closes modal when validation fails', async () => {
      const user = setupUser()
      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([
          createWorkflowFixture({ is_global: false, user_abilities: ['write'] }),
        ])
      )

      mockAPI(
        'POST',
        'v1/workflows/workflow-1/marketplace/publish/validate',
        { message: 'Invalid workflow config', details: 'Missing required field' },
        400
      )

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      await clickMenuOption(/^More options( |$)/, 'Publish to Marketplace', user)

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })
  })

  describe('Remove from Marketplace', () => {
    it('opens confirmation and unpublishes workflow', async () => {
      const user = setupUser()
      const globalWorkflow = createWorkflowFixture({
        id: 'workflow-1',
        name: 'Global Workflow',
        is_global: true,
        user_abilities: ['read', 'write', 'delete'],
      })
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse([globalWorkflow]))
      mockAPI('POST', 'v1/workflows/workflow-1/marketplace/unpublish', {})

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Global Workflow')

      // Mock the refresh call that happens after unpublish
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      const moreButton = await waitFor(() =>
        screen.getByRole('button', { name: /^More options( |$)/ })
      )
      await user.click(moreButton)

      await waitFor(() => {
        const menuItems = screen.queryAllByRole('menuitem')
        expect(menuItems.length).toBeGreaterThan(0)
      })

      const menuItems = screen.getAllByRole('menuitem')
      const removeItem = menuItems.find((item) =>
        item.textContent?.includes('Remove from Marketplace')
      )

      if (!removeItem) {
        throw new Error(`Menu items found: ${menuItems.map((i) => i.textContent).join(', ')}`)
      }

      await user.click(removeItem)

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.getByText('Remove from Marketplace?')).toBeInTheDocument()
      })

      const unpublishButton = await screen.findByRole('button', { name: 'Unpublish' })
      await user.click(unpublishButton)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/workflows/workflow-1/marketplace/unpublish'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })
  })

  describe('Project filter display name', () => {
    beforeEach(() => {
      projectDisplayNamesStore.cache = {}
      localStorage.clear()
    })

    it('shows project display name in filter chip after refresh with persisted non-roster project', async () => {
      // Filter key: `test-user-id_filters_workflows.all`
      localStorage.setItem(
        'test-user-id_filters_workflows.all',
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

      mockAPI('GET', 'v1/workflows', {
        data: [],
        pagination: { page: 0, per_page: 12, pages: 0, total: 0 },
      })

      mockAPI('GET', 'v1/projects/non-roster-proj', {
        name: 'non-roster-proj',
        display_name: 'Non Roster Project',
      })

      renderPage('/workflows/all')

      await waitFor(() => {
        expect(screen.getByText('non-roster-proj (Non Roster Project)')).toBeInTheDocument()
      })
    })
  })

  describe('MCP filter', () => {
    beforeEach(() => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
    })

    afterEach(() => {
      ;(mockRouterState as any).query = {}
      vi.stubGlobal('location', { ...window.location, search: '' })
      localStorage.clear()
    })

    const getLastWorkflowsRequestUrl = () => {
      const calls = (global.fetch as any).mock.calls as [string, unknown][]
      const workflowsCall = [...calls].reverse().find(([url]) => url.includes('v1/workflows?'))
      if (!workflowsCall) throw new Error('No v1/workflows request captured')
      return workflowsCall[0]
    }

    const getFiltersFromUrl = (url: string) => {
      const match = /filters=([^&]*)/.exec(url)
      if (!match) throw new Error(`No filters= in URL: ${url}`)
      return JSON.parse(decodeURIComponent(match[1]))
    }

    // getFilters()/getFiltersFromUrl() read window.location.search directly, which the memory
    // router used by renderPage() never touches — so the badge-arrival path has to be simulated
    // by stubbing location.search itself (mockRouterState.query is a different, unrelated mock).
    const stubUrlQuery = (query: Record<string, string | string[]>) => {
      const params = new URLSearchParams()
      Object.entries(query).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          value.forEach((v) => params.append(key, v))
        } else {
          params.append(key, value)
        }
      })
      vi.stubGlobal('location', { ...window.location, search: `?${params.toString()}` })
    }

    it('includes mcp_config_ids inside the filters= blob when present in the URL', async () => {
      stubUrlQuery({ mcp_config_ids: 'mcp-1' })
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const url = getLastWorkflowsRequestUrl()
      const filters = getFiltersFromUrl(url)
      expect(filters.mcp_config_ids).toEqual(['mcp-1'])
    })

    it('carries mcp_config_ids alongside a later name-search fetch', async () => {
      const user = setupUser()
      stubUrlQuery({ mcp_config_ids: 'mcp-1' })
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const searchInput = screen.getByPlaceholderText('Search')
      await user.clear(searchInput)
      await user.type(searchInput, 'matching')

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'Matching Workflow' })])
      )

      await vi.advanceTimersByTimeAsync(1100)

      await waitFor(() => {
        expect(screen.getByText('Matching Workflow')).toBeInTheDocument()
      })

      const url = getLastWorkflowsRequestUrl()
      const filters = getFiltersFromUrl(url)
      expect(filters.mcp_config_ids).toEqual(['mcp-1'])
      expect(filters.name).toBe('matching')
    })

    it('applies a newly selected MCP server from the dropdown to the next request', async () => {
      const user = setupUser()
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
      mockAPI('GET', 'v1/mcp-configs', {
        configs: [{ id: 'mcp-1', name: 'GitHub MCP' }],
        page: 0,
        per_page: 20,
        total: 1,
      })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      mockAPI(
        'GET',
        'v1/workflows',
        createWorkflowsResponse([createWorkflowFixture({ name: 'MCP Filtered Workflow' })])
      )

      await selectMultiSelectOptions('MCP Servers', ['GitHub MCP'], { user })
      await submitFilterViaSearch(user)

      await waitFor(() => {
        expect(screen.getByText('MCP Filtered Workflow')).toBeInTheDocument()
      })

      expect(mockRouterState.push).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.objectContaining({ mcp_config_ids: ['mcp-1'] }),
        })
      )
    })

    it('picks up mcp_config_ids from the URL on a fresh navigation to a different badge target', async () => {
      stubUrlQuery({ mcp_config_ids: 'mcp-2' })
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())
      mockAPI('GET', 'v1/mcp-configs', { configs: [], page: 0, per_page: 20, total: 0 })

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const url = getLastWorkflowsRequestUrl()
      expect(getFiltersFromUrl(url).mcp_config_ids).toEqual(['mcp-2'])
    })

    it('treats a duplicated mcp_config_ids query param (string[]) as multiple selected values', async () => {
      stubUrlQuery({ mcp_config_ids: ['mcp-1', 'mcp-2'] })
      mockAPI('GET', 'v1/workflows', createWorkflowsResponse())

      renderPage('/workflows/all')

      await waitForWorkflowLoaded('Test Workflow')

      const url = getLastWorkflowsRequestUrl()
      const filters = getFiltersFromUrl(url)
      expect(filters.mcp_config_ids).toEqual(['mcp-1', 'mcp-2'])
    })
  })
})
