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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import type { ExtendedWorkflowExecution, Workflow } from '@/types/entity/workflow'

describe('WorkflowDetailsPage - Resume Banner (Integration)', () => {
  const createWorkflowFixture = (overrides: Partial<Workflow> = {}): Workflow => ({
    id: 'wf-123',
    slug: 'my-workflow',
    name: 'My Workflow',
    yaml_config: 'nodes:\n  - id: start\n    type: START',
    yaml_config_history: [],
    update_date: '2026-01-01T00:00:00Z',
    user_abilities: ['read', 'write', 'delete'],
    ...overrides,
  })

  const createExecutionFixture = (
    overrides: Partial<ExtendedWorkflowExecution> = {}
  ): ExtendedWorkflowExecution => ({
    id: null,
    date: '2026-01-15T10:00:00Z',
    update_date: '2026-01-15T10:05:00Z',
    workflow_id: 'wf-123',
    execution_id: 'exec-1',
    conversation_id: '',
    overall_status: 'Succeeded',
    output: null,
    name: null,
    prompt: 'Starting prompt text',
    file_name: null,
    file_names: null,
    created_by: { name: 'Jane Doe', username: 'jane.doe', email: '@', id: 'test-user-id' },
    tokens_usage: { money_spent: 0.0012, input_tokens: 1500, output_tokens: 200 },
    index: 1,
    ...overrides,
  })

  const createExecutionsResponse = (executions: ExtendedWorkflowExecution[]) => ({
    data: executions,
    pagination: { page: 0, pages: 1, total: executions.length },
  })

  const mockExecutionAPIs = (execution: ExtendedWorkflowExecution) => {
    mockAPI('GET', 'v1/workflows/id/wf-123', createWorkflowFixture())
    mockAPI('GET', 'v1/workflows/wf-123/executions', createExecutionsResponse([execution]))
    mockAPI('GET', 'v1/workflows/wf-123/executions/exec-1', execution)
    mockAPI('GET', 'v1/workflows/wf-123/executions/exec-1/states', {
      data: [],
      pagination: { page: 0, pages: 0, total: 0 },
    })
  }

  // Counts fetches against the execution-detail endpoint only (excludes /states, which is
  // separately polled by useExecutionStates/useWorkflowData for non-final statuses).
  const executionFetchCount = (): number =>
    (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([input]) => {
      const url = String(input instanceof Request ? input.url : input)
      return url.includes('wf-123/executions/exec-1') && !url.includes('/states')
    }).length

  beforeEach(() => {
    ;(mockRouterState as any).params = { workflowId: 'wf-123', executionId: 'exec-1' }
  })

  afterEach(() => {
    ;(mockRouterState as any).params = {}
  })

  const waitForPageLoaded = async () => {
    await waitFor(() => expect(screen.getByText('My Workflow')).toBeInTheDocument())
  }

  it('shows the MCP banner with a Resume button and fetches the execution once', async () => {
    const execution = createExecutionFixture({
      overall_status: 'AUTHENTICATION_REQUIRED',
      output: JSON.stringify({
        error: 'authentication_required',
        resumable: true,
        servers: [{ auth_config_id: 'cfg-1', mcp_config_id: 'm1', mcp_server_name: 's1' }],
      }),
    })
    mockExecutionAPIs(execution)

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(await screen.findByText(/waiting for MCP sign-in/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /resume/i })).toBeEnabled()
    expect(executionFetchCount()).toBe(1)
  })

  describe('sign-in status check when the user returns to the tab', () => {
    const mcpStop = () =>
      createExecutionFixture({
        overall_status: 'AUTHENTICATION_REQUIRED',
        output: JSON.stringify({
          error: 'authentication_required',
          resumable: true,
          servers: [{ auth_config_id: 'cfg-1', mcp_config_id: 'm1', mcp_server_name: 's1' }],
        }),
      })

    const mockStatus = (status: string) =>
      mockAPI(
        'GET',
        'v1/mcp-auth/status',
        { auth_config_id: 'cfg-1', status },
        { mcp_config_id: 'm1' }
      )

    const statusFetchCount = () =>
      (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([input]) =>
        String(input instanceof Request ? input.url : input).includes('mcp-auth/status')
      ).length

    it('switches the banner text when a stopped server is authenticated, and does not resume', async () => {
      mockExecutionAPIs(mcpStop())
      mockStatus('authenticated')
      renderPage('/workflows/wf-123/workflow-executions/exec-1')
      await waitForPageLoaded()
      expect(await screen.findByText(/waiting for MCP sign-in/i)).toBeInTheDocument()

      act(() => {
        globalThis.dispatchEvent(new Event('focus'))
      })

      expect(await screen.findByText('Signed in. Resume the run.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /resume/i })).toBeEnabled()
      expect(executionFetchCount()).toBe(1)
    })

    it('keeps the text when the server is not authenticated', async () => {
      mockExecutionAPIs(mcpStop())
      mockStatus('authentication_required')
      renderPage('/workflows/wf-123/workflow-executions/exec-1')
      await waitForPageLoaded()
      await screen.findByText(/waiting for MCP sign-in/i)

      act(() => {
        globalThis.dispatchEvent(new Event('focus'))
      })

      await waitFor(() => expect(statusFetchCount()).toBeGreaterThan(0))
      expect(screen.getByText(/waiting for MCP sign-in/i)).toBeInTheDocument()
      expect(screen.queryByText('Signed in. Resume the run.')).not.toBeInTheDocument()
    })
  })

  it('shows the user-token banner with a Resume button for a user_token_required stop', async () => {
    const execution = createExecutionFixture({
      overall_status: 'AUTHENTICATION_REQUIRED',
      output: JSON.stringify({ error: 'authentication_required', cause: 'user_token_required' }),
    })
    mockExecutionAPIs(execution)

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(await screen.findByText(/waiting for you to sign in/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument()
  })

  it('shows no banner and no Resume button for a non-resumable stop', async () => {
    const execution = createExecutionFixture({
      overall_status: 'AUTHENTICATION_REQUIRED',
      output: JSON.stringify({
        error: 'authentication_required',
        resumable: false,
        servers: [{ auth_config_id: 'cfg-1', mcp_config_id: 'm1', mcp_server_name: 's1' }],
      }),
    })
    mockExecutionAPIs(execution)

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(screen.queryByTestId('workflow-resume-banner')).not.toBeInTheDocument()
    expect(screen.queryByText(/waiting for MCP sign-in/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument()
  })

  it('shows no banner for an MCP stop from an old payload without the resumable key', async () => {
    mockExecutionAPIs(
      createExecutionFixture({
        overall_status: 'AUTHENTICATION_REQUIRED',
        output: JSON.stringify({
          error: 'authentication_required',
          servers: [{ auth_config_id: 'cfg-1', mcp_config_id: 'm1', mcp_server_name: 's1' }],
        }),
      })
    )

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(screen.queryByTestId('workflow-resume-banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument()
  })

  it('shows no banner to a user who does not own the run', async () => {
    mockExecutionAPIs(
      createExecutionFixture({
        overall_status: 'AUTHENTICATION_REQUIRED',
        created_by: { name: 'Other', username: 'other', email: '@', id: 'someone-else' },
        output: JSON.stringify({
          error: 'authentication_required',
          resumable: true,
          servers: [{ auth_config_id: 'cfg-1', mcp_config_id: 'm1', mcp_server_name: 's1' }],
        }),
      })
    )

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(screen.queryByTestId('workflow-resume-banner')).not.toBeInTheDocument()
  })

  it('shows no banner for a finished execution', async () => {
    mockExecutionAPIs(createExecutionFixture({ overall_status: 'Succeeded' }))

    renderPage('/workflows/wf-123/workflow-executions/exec-1')
    await waitForPageLoaded()

    expect(screen.queryByTestId('workflow-resume-banner')).not.toBeInTheDocument()
  })
})
