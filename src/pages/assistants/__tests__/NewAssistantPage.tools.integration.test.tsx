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

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import * as featureFlags from '@/utils/featureFlags'

import {
  createToolkitFixture,
  getDialog,
  prepareNewAssistantPage,
  userWithProject,
} from './NewAssistantPage.fixtures'

vi.mock('@/utils/featureFlags', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/utils/featureFlags')>()
  return { ...original, isMarketplaceManagementEnabled: vi.fn(() => false) }
})

// This suite verifies NewAssistantPage behaviour. App-level chrome has dedicated tests
// and must not turn an unrelated background-widget render failure into a cascade of
// route ErrorBoundary failures when the shared user store changes during these tests.
vi.mock('@/components/Navigation/Navigation', () => ({ default: () => null }))
vi.mock('@/components/appLevel/AutoPopupManager', () => ({ default: () => null }))
vi.mock('@/components/FloatingKataWindow', () => ({ default: () => null }))
vi.mock('@/components/HelpLauncher', () => ({ HelpPanel: () => null }))

describe('NewAssistantPage - Integration', () => {
  let user: ReturnType<typeof userEvent.setup>

  const paste = async (field: HTMLElement, text: string) => {
    await user.click(field)
    await user.paste(text)
  }

  beforeEach(() => {
    user = userEvent.setup()
    prepareNewAssistantPage()
  })

  describe('Missing Integrations Modal', () => {
    const adminUser = { ...userWithProject, is_admin: true }

    afterEach(() => {
      vi.mocked(featureFlags.isMarketplaceManagementEnabled).mockReturnValue(false)
    })

    const missingIntegrationsResponse = {
      message: 'Missing integrations found',
      assistantId: null,
      validation: {
        has_missing_integrations: true,
        missing_by_credential_type: [
          {
            credential_type: 'jira',
            missing_tools: [
              {
                toolkit: 'jira',
                tool: 'jira_create_issue',
                label: 'Create Issue',
                credential_type: 'jira',
                settings_config_level: 'tool' as const,
              },
            ],
            assistant_id: null,
            assistant_name: null,
          },
        ],
        sub_assistants_missing: [],
        message: 'Missing integrations found',
      },
    }

    const fillAndSubmitForm = async () => {
      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })
      await paste(screen.getByPlaceholderText('Name*'), 'My Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(screen.getByPlaceholderText(/system instructions/i), 'You are helpful')
      await user.click(screen.getByRole('button', { name: 'Save' }))
    }

    it('shows Missing Integrations modal when API returns has_missing_integrations', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      mockAPI('POST', 'v1/assistants', missingIntegrationsResponse)

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await fillAndSubmitForm()

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      expect(within(dialog).getAllByText(/Missing Integrations/i).length).toBeGreaterThanOrEqual(1)
      expect(
        within(dialog).getByRole('button', { name: 'Skip Validation & Save' })
      ).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Validate & Save' })).toBeInTheDocument()
    })

    it('hides Skip Validation & Save button for non-admin users when marketplace management is enabled', async () => {
      vi.mocked(featureFlags.isMarketplaceManagementEnabled).mockReturnValue(true)
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', missingIntegrationsResponse)

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await fillAndSubmitForm()

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      expect(
        within(dialog).queryByRole('button', { name: 'Skip Validation & Save' })
      ).not.toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Validate & Save' })).toBeInTheDocument()
    })

    it('closes modal without navigation when Cancel is clicked', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', missingIntegrationsResponse)

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await fillAndSubmitForm()

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      expect(mockRouterState.push).not.toHaveBeenCalled()
    })

    it('navigates to assistants list after clicking Skip Validation & Save', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      mockAPI('POST', 'v1/assistants', missingIntegrationsResponse)

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await fillAndSubmitForm()

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      // Override for the second POST call (skip validation)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      const dialog = getDialog()
      await user.click(within(dialog).getByRole('button', { name: 'Skip Validation & Save' }))

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({
          name: 'assistants',
          query: { tab: 'all' },
        })
      })
    })
  })

  describe('Tools Tab', () => {
    it('calls GET v1/assistants/tools on mount', async () => {
      mockAPI('GET', 'v1/assistants/tools', [createToolkitFixture()])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/tools'),
          expect.anything()
        )
      })
    })

    it('displays available toolkit names after tools are loaded', async () => {
      mockAPI('GET', 'v1/assistants/tools', [createToolkitFixture()])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getAllByText('Jira').length).toBeGreaterThanOrEqual(1)
      })
    })
  })

  describe('Context & Data Sources', () => {
    it('calls GET v1/assistants/context when project is selected', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/assistants/context', [
        { id: 'ctx-1', name: 'my-repo', context_type: 'code' },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/context'),
          expect.anything()
        )
      })
    })

    it('renders Datasource Context selector with correct placeholder', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/assistants/context', [])
      mockAPI('GET', 'v1/config', [{ id: 'features:datasources', settings: { enabled: true } }])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getAllByLabelText('Select Datasource Context').length).toBeGreaterThanOrEqual(
          1
        )
      })
    })

    it('renders Sub-Assistants selector and calls GET v1/assistants for options', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/assistants', {
        data: [],
        total: 0,
        page: 0,
        per_page: 12,
      })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      expect(screen.getAllByLabelText('Select Sub-Assistants').length).toBeGreaterThanOrEqual(1)

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.anything()
        )
      })
    })

    it('includes context array in POST body when assistant is saved', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'My Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(screen.getByPlaceholderText(/system instructions/i), 'You are helpful')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"context"'),
          })
        )
      })
    })
  })

  describe('Skills', () => {
    it('does not show Skills accordion when skills feature flag is disabled', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      expect(
        screen.queryByText('Add specialized knowledge and expertise to your assistant.')
      ).not.toBeInTheDocument()
    })

    it('shows Skills accordion when skills feature flag is enabled via v1/config', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'skills', settings: { enabled: true } }])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(
          screen.getByText('Add specialized knowledge and expertise to your assistant.')
        ).toBeInTheDocument()
      })
    })

    it('calls GET v1/skills when project is selected and skills flag is enabled', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/config', [{ id: 'skills', settings: { enabled: true } }])
      mockAPI('GET', 'v1/skills', [
        { id: 'skill-1', name: 'Code Reviewer', description: 'Reviews code' },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/skills'),
          expect.anything()
        )
      })
    })

    it('includes skill_ids in POST body when assistant is saved', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/config', [{ id: 'skills', settings: { enabled: true } }])
      mockAPI('GET', 'v1/skills', [])
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'My Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(screen.getByPlaceholderText(/system instructions/i), 'You are helpful')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"skill_ids"'),
          })
        )
      })
    })

    it('shows Skills selector placeholder after skills are loaded', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/config', [{ id: 'skills', settings: { enabled: true } }])
      mockAPI('GET', 'v1/skills', [
        { id: 'skill-1', name: 'Code Reviewer', description: 'Reviews code' },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Skills/ })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Skills/ }))

      await waitFor(() => {
        expect(screen.getAllByLabelText('Select skills').length).toBeGreaterThanOrEqual(1)
      })
    })
  })

  describe('Tools Configuration', () => {
    it('calls GET v1/settings/user/available on mount', async () => {
      mockAPI('GET', 'v1/settings/user/available', [])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/settings/user/available'),
          expect.anything()
        )
      })
    })

    it('renders available toolkit names after loading from v1/assistants/tools', async () => {
      mockAPI('GET', 'v1/assistants/tools', [createToolkitFixture()])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getAllByText('Jira').length).toBeGreaterThanOrEqual(1)
      })
    })

    it('includes toolkits in POST body when assistant is saved', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'My Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(screen.getByPlaceholderText(/system instructions/i), 'You are helpful')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"toolkits"'),
          })
        )
      })
    })

    it('does not render MCP Servers section when mcpConnect feature flag is disabled', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      expect(screen.queryByText('No MCP Servers Installed')).not.toBeInTheDocument()
    })

    it('renders MCP Servers section with empty state when mcpConnect flag is enabled', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('No MCP Servers Installed')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'Browse Catalog' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Manual Setup' })).toBeInTheDocument()
    })

    it('opens MCP Catalog modal and calls GET v1/mcp-configs when Browse Catalog is clicked', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])
      mockAPI('GET', 'v1/mcp-configs', {
        configs: [
          {
            id: 'mcp-1',
            name: 'GitHub MCP',
            description: 'Access GitHub repositories',
            categories: ['Development'],
            is_active: true,
            is_public: true,
            required_env_vars: [],
            config: { command: 'npx', args: [] },
            logo_url: '',
          },
        ],
        total: 1,
        page: 0,
        per_page: 20,
      })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Browse Catalog' })).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Browse Catalog' }))

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      expect(within(screen.getByRole('dialog')).getByText('Browse MCP Servers')).toBeInTheDocument()

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/mcp-configs'),
          expect.anything()
        )
      })
    })

    it('opens MCP manual setup wizard at Step 1 when Manual Setup is clicked', async () => {
      mockAPI('GET', 'v1/config', [{ id: 'mcpConnect', settings: { enabled: true } }])

      renderPage('/assistants/new')

      await waitFor(
        () => {
          expect(screen.getByRole('button', { name: 'Manual Setup' })).toBeInTheDocument()
        },
        { timeout: 5000 }
      )

      await user.click(screen.getByRole('button', { name: 'Manual Setup' }))

      await waitFor(
        () => {
          expect(screen.getByRole('dialog')).toBeInTheDocument()
        },
        { timeout: 5000 }
      )

      expect(
        within(screen.getByRole('dialog')).getByText('Step 1: Configure MCP Server')
      ).toBeInTheDocument()
    })
  })
})
