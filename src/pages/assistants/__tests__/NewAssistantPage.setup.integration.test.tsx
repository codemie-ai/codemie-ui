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

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

import { prepareNewAssistantPage, userWithProject } from './NewAssistantPage.fixtures'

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

  describe('Assistant Setup', () => {
    it('shows Shared with project switch and sends shared:true when toggled on', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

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

      await user.click(screen.getByRole('switch', { name: 'Shared with project' }))

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"shared":true'),
          })
        )
      })
    })

    it('auto-generates slug from assistant name', async () => {
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await paste(await screen.findByPlaceholderText('Name*'), 'My Jira Bot')

      await waitFor(() => {
        expect(screen.getByPlaceholderText('Unique human-readable identifier')).toHaveValue(
          'my-jira-bot'
        )
      })
    })

    it('adds a conversation starter and includes it in POST body', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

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

      await user.click(screen.getByRole('button', { name: 'Add conversation starter' }))
      await paste(
        screen.getByRole('textbox', { name: 'Conversation starter 2' }),
        'How can you help?'
      )

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('How can you help?'),
          })
        )
      })
    })

    it('fetches categories from GET v1/assistants/categories on mount', async () => {
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'Productivity', description: '' },
        { id: 'cat-2', name: 'Development', description: '' },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants/categories'),
          expect.anything()
        )
      })
    })

    it('renders categories MultiSelect placeholder after categories load', async () => {
      mockAPI('GET', 'v1/assistants/categories', [
        { id: 'cat-1', name: 'Productivity', description: '' },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getAllByLabelText('Categories').length).toBeGreaterThanOrEqual(1)
      })
    })

    it('shows validation error for invalid logo URL on blur', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
        expect(screen.getByText('test-project')).toBeInTheDocument()
      })

      const logoInput = await screen.findByPlaceholderText('https://example.com/logo.jpg')
      await paste(logoInput, 'not-a-valid-url')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(screen.getByText('Please enter a valid URL')).toBeInTheDocument()
      })
    })

    it('includes temperature and top_p in POST body from Extra Configuration', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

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

      await user.type(screen.getByTestId('assistant-temperature-input'), '0.7')
      await user.type(screen.getByPlaceholderText('0-1'), '0.9')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('v1/assistants'),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"temperature":0.7'),
          })
        )
      })
    })

    it('omits temperature, top_p and tools_tokens_size_limit from POST body when left empty on create', async () => {
      mockAPI('GET', 'v1/user', userWithProject)
      mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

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

      // On create there is no stored value to clear, so empty fields must be omitted
      // (not sent as null) and the backend/model default applies.
      await waitFor(() => {
        const postCall = vi
          .mocked(global.fetch)
          .mock.calls.find(
            ([url, init]) =>
              typeof url === 'string' &&
              url.includes('v1/assistants') &&
              (init as RequestInit)?.method === 'POST'
          )
        expect(postCall).toBeDefined()

        const body = JSON.parse((postCall![1] as RequestInit).body as string)
        expect(body).not.toHaveProperty('temperature')
        expect(body).not.toHaveProperty('top_p')
        expect(body).not.toHaveProperty('tools_tokens_size_limit')
      })
    })

    it('shows validation errors for temperature out of range', async () => {
      // Pin the llm_models response so the expected message ("between 0 and 2") is
      // independent of test ordering. Without a stub, appInfoStore.llmModels can
      // hold Claude entries from a prior test's mock, silently flipping the max to 1.
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'gpt-4o-2024-08-06',
          label: 'GPT-4o 2024-08-06',
          default: true,
          provider: 'azure_openai',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '5')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(screen.getByText('Temperature must be between 0 and 2')).toBeInTheDocument()
      })
    })

    it('rejects temperature 1.5 for a Claude Sonnet model on Bedrock', async () => {
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-3-5-sonnet',
          label: 'Bedrock Claude 3.5 Sonnet',
          default: true,
          provider: 'aws_bedrock',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '1.5')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(
          screen.getByText('Temperature must be between 0 and 1 for Claude models')
        ).toBeInTheDocument()
      })
    })

    it('rejects temperature 1.5 for a Claude Sonnet model on Vertex', async () => {
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-sonnet-v2-vertex',
          label: 'Vertex Claude Sonnet v2',
          default: true,
          provider: 'google_vertexai',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '1.5')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(
          screen.getByText('Temperature must be between 0 and 1 for Claude models')
        ).toBeInTheDocument()
      })
    })

    it('rejects temperature 1.5 for a Claude Sonnet model on Vertex (vertex_ai-anthropic_models)', async () => {
      // EPMCDME-13882 reopened: Vertex Claude is served under the
      // `vertex_ai-anthropic_models` provider, not `google_vertexai`.
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-sonnet-4',
          label: 'Vertex Claude Sonnet 4',
          default: true,
          provider: 'vertex_ai-anthropic_models',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '1.5')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(
          screen.getByText('Temperature must be between 0 and 1 for Claude models')
        ).toBeInTheDocument()
      })
    })

    it('accepts temperature 1.5 for a non-Claude model (regression)', async () => {
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'gpt-4o-2024-08-06',
          label: 'GPT-4o 2024-08-06',
          default: true,
          provider: 'azure_openai',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '1.5')
      await user.click(screen.getByPlaceholderText('Name*'))

      // Give the schema a chance to run; no error message should appear for a valid value.
      await waitFor(() => {
        expect(screen.queryByText(/Temperature must be between/)).not.toBeInTheDocument()
      })
    })

    it('accepts temperature boundary value 1.0 for a Claude Sonnet model', async () => {
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-3-5-sonnet',
          label: 'Bedrock Claude 3.5 Sonnet',
          default: true,
          provider: 'aws_bedrock',
        },
      ])

      renderPage('/assistants/new')

      await waitFor(() => {
        expect(screen.getByText('Create Assistant')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Extra configuration/i })).toBeInTheDocument()
      })
      await user.click(screen.getByRole('button', { name: /Extra configuration/i }))

      await waitFor(() => {
        expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
      })
      await user.type(screen.getByTestId('assistant-temperature-input'), '1')
      await user.click(screen.getByPlaceholderText('Name*'))

      await waitFor(() => {
        expect(screen.queryByText(/Temperature must be between/)).not.toBeInTheDocument()
      })
    })

    describe('Effort and Temperature capability gating', () => {
      // useProjectLLMModels only refetches a project's models when that project's cache
      // entry is unset, so every test here must reset the shared store cache first:
      // otherwise a test can silently receive a prior test's mocked model list instead of
      // its own `mockAPI` fixture.
      beforeEach(() => {
        appInfoStore.projectLlmModels = {}
        appInfoStore.llmModels = []
      })

      it('includes effort in POST body for an effort-capable model', async () => {
        mockAPI('GET', 'v1/user', userWithProject)
        mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })
        mockAPI('GET', 'v1/llm_models', [
          {
            base_name: 'claude-opus-4-1',
            label: 'Claude Opus 4.1',
            default: true,
            provider: 'anthropic',
            features: { effort: ['low', 'high'], temperature: true },
          },
        ])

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

        const effortSelect = screen.getByRole('button', { name: 'Effort' })
        await user.click(effortSelect)
        // PrimeReact's Dropdown panel never reports a non-"display:none" computed style in
        // jsdom (it always takes the "hidden measurement" branch when positioning the overlay,
        // since jsdom has no layout and `offsetParent` is always null), so getByRole excludes
        // its options as inaccessible. getByText has no such visibility filter.
        await user.click(await screen.findByText('high'))

        await user.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('v1/assistants'),
            expect.objectContaining({
              method: 'POST',
              body: expect.stringContaining('"effort":"high"'),
            })
          )
        })
      })

      it('omits effort from POST body for a model without effort levels', async () => {
        mockAPI('GET', 'v1/user', userWithProject)
        mockAPI('POST', 'v1/assistants', { id: 'new-id', assistantId: 'new-id' })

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
          expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('v1/assistants'),
            expect.objectContaining({
              method: 'POST',
              body: expect.not.stringContaining('"effort"'),
            })
          )
        })
      })

      it('shows the effort warning only for a warning-level selection', async () => {
        mockAPI('GET', 'v1/user', userWithProject)
        mockAPI('GET', 'v1/llm_models', [
          {
            base_name: 'claude-opus-4-1',
            label: 'Claude Opus 4.1',
            default: true,
            provider: 'anthropic',
            features: { effort: ['low', 'xhigh'], temperature: true },
          },
        ])

        renderPage('/assistants/new')

        await waitFor(() => {
          expect(screen.getByText('Create Assistant')).toBeInTheDocument()
        })
        await waitFor(() => {
          expect(screen.getByRole('button', { name: 'Effort' })).toBeInTheDocument()
        })

        const warningText =
          'Higher effort increases model thinking and may significantly increase token usage.'

        await user.click(screen.getByRole('button', { name: 'Effort' }))
        await user.click(await screen.findByText('xhigh'))

        await waitFor(() => {
          expect(screen.getByText(warningText)).toBeInTheDocument()
        })

        await user.click(screen.getByRole('button', { name: 'Effort' }))
        await user.click(await screen.findByText('low'))

        await waitFor(() => {
          expect(screen.queryByText(warningText)).not.toBeInTheDocument()
        })
      })

      it('shows fields by the selected model capabilities and resets effort on model change, with no stale warning', async () => {
        mockAPI('GET', 'v1/user', userWithProject)
        mockAPI('GET', 'v1/llm_models', [
          {
            base_name: 'claude-model-a',
            label: 'Claude Model A',
            default: true,
            provider: 'anthropic',
            features: { effort: ['low', 'xhigh'], temperature: true },
          },
          {
            base_name: 'notemp-model-b',
            label: 'No Temp Model B',
            provider: 'azure_openai',
            features: { temperature: false, effort: ['low', 'xhigh'] },
          },
          {
            base_name: 'noeffort-model-c',
            label: 'No Effort Model C',
            provider: 'azure_openai',
            features: { temperature: true },
          },
        ])

        renderPage('/assistants/new')

        await waitFor(() => {
          expect(screen.getByText('Create Assistant')).toBeInTheDocument()
        })
        // Model A (the default) supports Effort: Effort replaces Temperature/Top P.
        await waitFor(() => {
          expect(screen.getByRole('button', { name: 'Effort' })).toBeInTheDocument()
        })
        expect(screen.queryByTestId('assistant-temperature-input')).not.toBeInTheDocument()
        expect(screen.queryByPlaceholderText('0-1')).not.toBeInTheDocument()

        const warningText =
          'Higher effort increases model thinking and may significantly increase token usage.'

        // Select the warning effort level while on Model A.
        await user.click(screen.getByRole('button', { name: 'Effort' }))
        await user.click(await screen.findByText('xhigh'))
        await waitFor(() => {
          expect(screen.getByText(warningText)).toBeInTheDocument()
        })

        // The combobox input PrimeReact renders for accessibility is visually hidden with
        // `pointer-events: none`; the actual clickable trigger is its `.p-multiselect` wrapper.
        const llmSelect = screen
          .getByRole('combobox', { name: 'LLM model' })
          .closest('.p-multiselect') as HTMLElement

        // Switch to Model B (temperatureSupported: false): the form resets, so the selected
        // effort and its warning are gone; Effort stays and Temperature/Top P stay hidden.
        await user.click(llmSelect)
        await user.click(await screen.findByText('No Temp Model B'))

        await waitFor(() => {
          expect(screen.queryByText(warningText)).not.toBeInTheDocument()
        })
        expect(screen.getByRole('button', { name: 'Effort' })).toBeInTheDocument()
        expect(screen.queryByTestId('assistant-temperature-input')).not.toBeInTheDocument()
        expect(screen.queryByPlaceholderText('0-1')).not.toBeInTheDocument()

        // Switch to Model C (no effortLevels): Effort hides and Temperature/Top P appear.
        await user.click(llmSelect)
        await user.click(await screen.findByText('No Effort Model C'))

        await waitFor(() => {
          expect(screen.getByTestId('assistant-temperature-input')).toBeInTheDocument()
        })
        expect(screen.getByPlaceholderText('0-1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Effort' })).not.toBeInTheDocument()
      })
    })
  })
})
