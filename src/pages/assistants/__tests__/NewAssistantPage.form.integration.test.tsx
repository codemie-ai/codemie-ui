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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import toaster from '@/utils/toaster'

import {
  createAssistantFixture,
  getDialog,
  prepareNewAssistantPage,
  suppressUnhandledRejection,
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

  describe('Page Initialization', () => {
    it('loads Create Assistant page with correct title and action buttons', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
      // Page header "Generate with AI" button (not in popup)
      await waitFor(() => {
        const genButtons = screen.getAllByRole('button', { name: /Generate with AI/i })
        expect(genButtons.length).toBeGreaterThanOrEqual(1)
      })
    })

    it('suppresses AI popup when localStorage has false', async () => {
      localStorage.setItem('codemie-new-asst-ai-popup', 'false')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('pre-populates form fields from URL query params', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/new',
        name: 'new-assistant',
        params: {},
        query: { name: 'My Bot', description: 'A helpful bot', systemPrompt: 'You are helpful' },
        hash: '',
      }

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByDisplayValue('My Bot')).toBeInTheDocument()
      })
    })

    it('loads Clone Assistant page with correct title', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/assistants/id/assistant-1', createAssistantFixture())

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })
    })

    it('hides "Generate with AI" button in clone mode', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/assistants/id/assistant-1', createAssistantFixture())

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })

      expect(screen.queryByRole('button', { name: /Generate with AI/i })).not.toBeInTheDocument()
    })

    it('loads Create from Template page with correct title', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/from-template/helpful-bot',
        name: 'new-assistant-from-template',
        params: { slug: 'helpful-bot' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/helpful-bot',
        createAssistantFixture({ slug: 'helpful-bot' })
      )

      renderPage('/assistants/from-template/helpful-bot')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant from Template')).toBeInTheDocument()
      })
    })

    it('pre-populates clone form with original assistant description', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/id/assistant-1',
        createAssistantFixture({ description: 'Original description' })
      )

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByDisplayValue('Original description')).toBeInTheDocument()
      })
    })
  })

  describe('Form Validation', () => {
    it('shows validation errors when submitting empty form', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(screen.getByText('Name is required')).toBeInTheDocument()
      })
      expect(screen.getByText('Description is required')).toBeInTheDocument()
      expect(screen.getByText('System instructions are required')).toBeInTheDocument()
    })

    it('does not call POST v1/assistants when form validation fails', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(screen.getByText('Name is required')).toBeInTheDocument()
      })

      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('v1/assistants'),
        expect.objectContaining({ method: 'POST' })
      )
    })

    it('successfully creates assistant and navigates to assistants list', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-assistant-id', assistantId: 'new-assistant-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      // Wait for ProjectSelector to auto-select test-project
      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'My New Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(
        screen.getByPlaceholderText(/system instructions/i),
        'You are a helpful assistant'
      )

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({
          name: 'assistants',
          query: { tab: 'all' },
        })
      })
    })

    it('sends source_assistant_id in the POST body when submitting a cloned assistant', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/assistants/id/assistant-1', createAssistantFixture())
      mockAPI('POST', 'v1/assistants', { id: 'cloned-id', assistantId: 'cloned-id' })

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })

      // Wait for project auto-selection
      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      // Clone mode blanks the name field (see buildTemplate in NewAssistantPage.tsx) — fill it in.
      await paste(screen.getByPlaceholderText('Name*'), 'Cloned Assistant')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"source_assistant_id":"assistant-1"'),
          })
        )
      })
    })

    it('shows error toast when create assistant API call fails', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI(
        'POST',
        'v1/assistants',
        { error: 'Failed to create', message: 'Failed to create', assistantId: null },
        422
      )

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'My Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'A useful assistant')
      await paste(screen.getByPlaceholderText(/system instructions/i), 'You are helpful')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(toaster.error).toHaveBeenCalled()
      })

      expect(mockRouterState.push).not.toHaveBeenCalled()
    })
  })

  describe('AI Generation Popup', () => {
    it('auto-shows AI popup on first visit (no localStorage key)', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      expect(within(dialog).getByText(/Generate Assistant with AI/i)).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Create Manualy' })).toBeInTheDocument()
      expect(
        within(dialog).getByRole('checkbox', { name: /Do not show this popup/i })
      ).toBeInTheDocument()
    })

    it('closes popup when "Create Manualy" is clicked', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      await user.click(within(getDialog()).getByRole('button', { name: 'Create Manualy' }))

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
    })

    it('saves "do not show" preference when checkbox is checked before dismissing', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      await user.click(within(dialog).getByRole('checkbox', { name: /Do not show this popup/i }))
      await user.click(within(dialog).getByRole('button', { name: 'Create Manualy' }))

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      expect(localStorage.getItem('codemie-new-asst-ai-popup')).toBe('false')
    })

    it('opens popup manually via "Generate with AI" page button when suppressed', async () => {
      localStorage.setItem('codemie-new-asst-ai-popup', 'false')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      // Get the page header "Generate with AI" button (first one, not inside a dialog)
      const genButtons = screen.getAllByRole('button', { name: /Generate with AI/i })
      await user.click(genButtons[0])

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      expect(within(dialog).getByText(/Generate Assistant with AI/i)).toBeInTheDocument()
      // In manual mode: shows "Cancel" not "Create Manualy"
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
      // No "Do not show" checkbox in manual mode
      expect(
        within(dialog).queryByRole('checkbox', { name: /Do not show this popup/i })
      ).not.toBeInTheDocument()
    })

    it('generates assistant with AI and populates form name field', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')
      mockAPI('POST', 'v1/assistants/generate', {
        name: 'Smart Bot',
        description: 'I help with tasks',
        system_prompt: 'You are a smart assistant',
        conversation_starters: ['How can you help?'],
        toolkits: [],
        categories: ['productivity'],
      })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      await paste(
        within(dialog).getByRole('textbox', { name: /What should your assistant do/i }),
        'A project management assistant'
      )

      await user.click(within(dialog).getByRole('button', { name: 'Generate with AI' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/generate'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByDisplayValue('Smart Bot')).toBeInTheDocument()
      })
    })

    it('keeps popup open when AI generation fails', async () => {
      // handleGenerateClick uses try/finally (no catch); suppress the resulting
      // unhandled rejection so Vitest does not treat it as a test failure.
      const restore = suppressUnhandledRejection()
      try {
        localStorage.removeItem('codemie-new-asst-ai-popup')
        mockAPI('POST', 'v1/assistants/generate', { error: 'AI generation failed' }, 500)

        renderPage('/assistants/new')

        await waitFor(() => expect(screen.getByText('Create Assistant')).toBeInTheDocument())
        await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())

        const dialog = getDialog()
        await paste(
          within(dialog).getByRole('textbox', { name: /What should your assistant do/i }),
          'Test prompt'
        )

        await user.click(within(dialog).getByRole('button', { name: 'Generate with AI' }))

        await waitFor(() =>
          expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('v1/assistants/generate'),
            expect.anything()
          )
        )

        // Popup stays open after error (generate failed)
        await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
      } finally {
        restore()
      }
    })

    it('sends include_tools: false when Include Tools switch is toggled off', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')
      mockAPI('POST', 'v1/assistants/generate', {
        name: 'Bot',
        description: 'A bot',
        system_prompt: 'You are a bot',
        conversation_starters: [],
        toolkits: [],
        categories: [],
      })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()

      // Toggle "Include tools" switch off
      const includeToolsSwitch = within(dialog).getByRole('switch', { name: /Include tools/i })
      await user.click(includeToolsSwitch)

      await paste(
        within(dialog).getByRole('textbox', { name: /What should your assistant do/i }),
        'Test'
      )

      await user.click(within(dialog).getByRole('button', { name: 'Generate with AI' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/generate'),
          expect.objectContaining({
            body: expect.stringContaining('"include_tools":false'),
          })
        )
      })
    })

    it('does not call generate API when prompt is empty and Generate button clicked', async () => {
      localStorage.removeItem('codemie-new-asst-ai-popup')

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      const generateBtn = within(dialog).getByRole('button', { name: 'Generate with AI' })
      await user.click(generateBtn)

      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('v1/assistants/generate'),
        expect.anything()
      )
    })
  })

  describe('Clone Assistant', () => {
    it('loads cloned assistant data with empty name and fetches via GET', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/id/assistant-1',
        createAssistantFixture({
          description: 'Original description',
          system_prompt: 'Original system prompt',
        })
      )

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/id/assistant-1'),
          expect.anything()
        )
      })

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })

      // Description is preserved from the original
      await waitFor(() => {
        expect(screen.getByDisplayValue('Original description')).toBeInTheDocument()
      })

      // Name is reset to empty by buildTemplate
      const nameInput = screen.getByPlaceholderText('Name*')
      expect(nameInput).toHaveValue('')
    })

    it('navigates to assistants list after cloning and saving', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI(
        'GET',
        'v1/assistants/id/assistant-1',
        createAssistantFixture({
          description: 'Original description',
          system_prompt: 'Original system prompt',
        })
      )
      mockAPI('POST', 'v1/assistants', { id: 'cloned-id', assistantId: 'cloned-id' })

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(screen.getByText('Clone Assistant')).toBeInTheDocument()
      })

      // Wait for project auto-selection
      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      const nameInput = screen.getByPlaceholderText('Name*')
      await paste(nameInput, 'Cloned Assistant')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(mockRouterState.push).toHaveBeenCalledWith({
          name: 'assistants',
          query: { tab: 'all' },
        })
      })
    })
  })

  describe('Create from Template', () => {
    it('fetches template via GET v1/assistants/prebuilt/:slug', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/from-template/helpful-bot',
        name: 'new-assistant-from-template',
        params: { slug: 'helpful-bot' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/helpful-bot',
        createAssistantFixture({ slug: 'helpful-bot' })
      )

      renderPage('/assistants/from-template/helpful-bot')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/prebuilt/helpful-bot'),
          expect.anything()
        )
      })
    })

    it('loads template data and shows correct page title', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/from-template/helpful-bot',
        name: 'new-assistant-from-template',
        params: { slug: 'helpful-bot' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/prebuilt/helpful-bot',
        createAssistantFixture({
          description: 'Template description',
          system_prompt: 'Template system prompt',
          slug: 'helpful-bot',
        })
      )

      renderPage('/assistants/from-template/helpful-bot')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant from Template')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByDisplayValue('Template description')).toBeInTheDocument()
      })
    })
  })

  describe('System Instructions', () => {
    it('generates system instructions with AI and saves them with the assistant', async () => {
      mockAPI('POST', 'v1/assistants/prompt/generate', {
        system_prompt: 'You are a helpful Jira project management assistant.',
      })
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-assistant-id', assistantId: 'new-assistant-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await paste(await screen.findByPlaceholderText('Name*'), 'Jira Assistant')
      await paste(await screen.findByPlaceholderText(/description/i), 'A Jira management assistant')

      // [0] = page header button, [1] = system instructions toolbar button
      const genButtons = await screen.findAllByRole('button', { name: /Generate with AI/i })
      await user.click(genButtons[1])

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })

      const dialog = getDialog()
      await paste(
        within(dialog).getByLabelText(/Provide a description of your assistant's goals/i),
        'A Jira project management assistant'
      )
      await user.click(within(dialog).getByRole('button', { name: 'Generate with AI' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/prompt/generate'),
          expect.objectContaining({ method: 'POST' })
        )
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByPlaceholderText('System Instructions*')).toHaveValue(
          'You are a helpful Jira project management assistant.'
        )
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining(
              '"system_prompt":"You are a helpful Jira project management assistant."'
            ),
          })
        )
      })
    })

    it('inserts a prompt variable into system instructions and saves it with the assistant', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-assistant-id', assistantId: 'new-assistant-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await paste(await screen.findByPlaceholderText('Name*'), 'Variable Assistant')
      await paste(
        await screen.findByPlaceholderText(/description/i),
        'An assistant using variables'
      )

      await user.click(screen.getByRole('button', { name: 'Current User' }))

      await waitFor(() => {
        expect(screen.getByPlaceholderText('System Instructions*')).toHaveDisplayValue(
          /\{\{current_user\}\}/
        )
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('{{current_user}}'),
          })
        )
      })
    })
  })

  describe('Image Generation', () => {
    it('enables image generation toggle and includes it in POST body on save', async () => {
      mockAPI('GET', 'v1/llm_models/image_generation', [])
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-assistant-id', assistantId: 'new-assistant-id' })

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      await paste(screen.getByPlaceholderText('Name*'), 'Image Gen Assistant')
      await paste(screen.getByPlaceholderText(/description/i), 'Generates images')
      await paste(
        screen.getByPlaceholderText(/system instructions/i),
        'You generate images on request'
      )

      await user.click(screen.getByRole('switch', { name: 'Enable image generation' }))

      await waitFor(() => {
        expect(screen.getByText('Image generation model:')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"enable_image_generation":true'),
          })
        )
      })
    })
  })

  describe('CodeMinion', () => {
    const CODEMINION_FLAG_ON = [{ id: 'features:codeminions', settings: { enabled: true } }]

    const postBody = () => {
      const call = vi
        .mocked(globalThis.fetch)
        .mock.calls.findLast(([, init]) => init?.method === 'POST')
      return call ? JSON.parse((call[1] as RequestInit).body as string) : undefined
    }

    beforeEach(() => {
      appInfoStore.projectLlmModels = {}
      appInfoStore.llmModels = []
    })

    it('codeminion route POSTs codeminion without type and opens no Generate popup', async () => {
      // The popup would open on a plain new assistant: prove the CodeMinion route keeps it shut
      localStorage.setItem('codemie-new-asst-ai-popup', 'true')
      mockRouterState.currentRoute.value = {
        path: '/assistants/codeminion/new',
        name: 'new-codeminion',
        params: {},
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/config', CODEMINION_FLAG_ON)
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-sonnet',
          label: 'Claude Sonnet',
          default: true,
          provider: 'anthropic',
        },
      ])
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      renderPage('/assistants/codeminion/new')

      expect(await screen.findByText('Create CodeMinion')).toBeInTheDocument()
      await screen.findByRole('group', { name: 'Repositories' })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // The page header's Generate with AI button (the form keeps its own instructions helper)
      expect(
        document.querySelector('[data-onboarding="assistant-generate-ai-btn"]')
      ).not.toBeInTheDocument()

      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })
      await paste(screen.getByPlaceholderText('Name*'), 'My Minion')
      await paste(screen.getByPlaceholderText(/description/i), 'Codes for me')
      // A new CodeMinion starts with no repository rows
      expect(screen.queryByLabelText('Repository 1 URL')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Add repository' }))
      await paste(
        screen.getByLabelText('Repository 1 URL'),
        'https://gitlab.example.com/grp/app.git'
      )

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(postBody()).toBeDefined())
      expect(postBody().codeminion).toMatchObject({
        agent: 'claude-code',
        repositories: [{ url: 'https://gitlab.example.com/grp/app.git' }],
        // Setup uses the agent's integrations unless the author picks separate ones
        setup_integrations: null,
      })
      expect(postBody()).not.toHaveProperty('type')
      expect(postBody().tool_permissions).toMatchObject({ tool_call_policy: 'approve_for_me' })
    })

    it('codeminion route POSTs the conversation starters and drops blank rows', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/codeminion/new',
        name: 'new-codeminion',
        params: {},
        query: {},
        hash: '',
      }
      mockAPI('GET', 'v1/config', CODEMINION_FLAG_ON)
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-sonnet',
          label: 'Claude Sonnet',
          default: true,
          provider: 'anthropic',
        },
      ])
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

      renderPage('/assistants/codeminion/new')

      await screen.findByRole('group', { name: 'Repositories' })
      await waitFor(() => {
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })
      await user.type(screen.getByPlaceholderText('Name*'), 'My Minion')
      await user.type(screen.getByPlaceholderText(/description/i), 'Codes for me')
      await user.click(screen.getByRole('button', { name: 'Add repository' }))
      await user.type(
        screen.getByLabelText('Repository 1 URL'),
        'https://gitlab.example.com/grp/app.git'
      )
      await user.type(
        screen.getByRole('textbox', { name: 'Conversation starter 1' }),
        'Fix the build'
      )
      // A blank second row must not reach the payload
      await user.click(screen.getByRole('button', { name: 'Add conversation starter' }))

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(postBody()).toBeDefined())
      expect(postBody().conversation_starters).toEqual(['Fix the build'])
    })

    it('clone of a codeminion is refused', async () => {
      mockRouterState.currentRoute.value = {
        path: '/assistants/assistant-1/clone',
        name: 'clone-assistant',
        params: { id: 'assistant-1' },
        query: {},
        hash: '',
      }
      mockAPI(
        'GET',
        'v1/assistants/id/assistant-1',
        createAssistantFixture({
          type: 'codeminion',
          codeminion: {
            agent: 'claude-code',
            repositories: [{ url: 'https://gitlab.example.com/grp/app.git' }],
            integrations: [],
            setup_integrations: null,
            setup_script: null,
          },
        })
      )

      renderPage('/assistants/assistant-1/clone')

      await waitFor(() => {
        expect(toaster.error).toHaveBeenCalledWith('This assistant cannot be cloned')
      })
      expect(mockRouterState.replace).toHaveBeenCalledWith({
        name: 'assistants',
        query: { tab: 'all' },
      })
      expect(screen.queryByRole('group', { name: 'Repositories' })).not.toBeInTheDocument()
    })
  })
})
