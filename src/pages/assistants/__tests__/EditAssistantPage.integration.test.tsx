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

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { assistantsStore } from '@/store'
import { appInfoStore } from '@/store/appInfo'
import { marketplaceManagementStore } from '@/store/marketplaceManagement'
import { renderPage, mockAPI } from '@/test-utils/integration'

describe('EditAssistantPage - Integration', () => {
  beforeEach(() => {
    mockRouterState.push.mockClear()
    mockRouterState.replace.mockClear()
    const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
    routeValue.params = { id: 'asst-123' }
    // ToolsConfiguration fetches toolkits on mount — mock to prevent null crash
    mockAPI('GET', 'v1/assistants/tools', [])
  })

  afterEach(() => {
    const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
    routeValue.params = {}
    vi.clearAllMocks()
  })

  const createAssistantFixture = (overrides = {}) => ({
    id: 'asst-123',
    name: 'Test Assistant',
    slug: 'test-assistant',
    description: 'A helpful assistant',
    type: 'codemie',
    is_global: false,
    shared: false,
    project: 'test-proj',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    system_prompt: 'You are a helpful assistant',
    llm_model_type: 'gpt-4',
    mcp_servers: [],
    system_prompt_history: [],
    guardrail_assignments: [],
    toolkits: [],
    skills: [],
    nested_assistants: [],
    context: [],
    conversation_starters: [],
    prompt_variables: [],
    is_liked: false,
    is_disliked: false,
    unique_likes_count: 0,
    unique_dislikes_count: 0,
    user_abilities: ['read', 'write'],
    ...overrides,
  })

  describe('Post-save getAssistant refresh', () => {
    const user = userEvent.setup()

    it('refreshes via assistantsStore.getAssistant (not the admin-only marketplace-management endpoint) after a successful PUT when pre-save status is APPROVED', async () => {
      const approvedFixture = createAssistantFixture({ marketplace_status: 'APPROVED' })
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/llm/models', [])

      const getAssistantSpy = vi
        .spyOn(assistantsStore, 'getAssistant')
        .mockResolvedValue(approvedFixture as any)
      const getAssistantDetailSpy = vi
        .spyOn(marketplaceManagementStore, 'getAssistantDetail')
        .mockResolvedValue(undefined as any)
      const updateAssistantSpy = vi
        .spyOn(assistantsStore, 'updateAssistant')
        .mockResolvedValue({} as any)

      renderPage('/assistants/asst-123/edit')

      await waitFor(() => {
        expect(screen.getByDisplayValue('Test Assistant')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Once for the initial load, once for the post-save refresh.
      await waitFor(() => {
        expect(getAssistantSpy).toHaveBeenCalledTimes(2)
      })
      expect(getAssistantSpy).toHaveBeenLastCalledWith('asst-123')
      // The admin/maintainer-only detail endpoint must never be called from
      // this regular-user-facing page — it 403s for a non-admin owner.
      expect(getAssistantDetailSpy).not.toHaveBeenCalled()

      getAssistantSpy.mockRestore()
      getAssistantDetailSpy.mockRestore()
      updateAssistantSpy.mockRestore()
    })

    it('calls getAssistant once more after a successful PUT when pre-save status is PENDING_REVIEW to refresh status badge', async () => {
      const pendingFixture = createAssistantFixture({ marketplace_status: 'PENDING_REVIEW' })
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/llm/models', [])

      const getAssistantSpy = vi
        .spyOn(assistantsStore, 'getAssistant')
        .mockResolvedValue(pendingFixture as any)
      const updateAssistantSpy = vi
        .spyOn(assistantsStore, 'updateAssistant')
        .mockResolvedValue({} as any)

      renderPage('/assistants/asst-123/edit')

      await waitFor(() => {
        expect(screen.getByDisplayValue('Test Assistant')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(updateAssistantSpy).toHaveBeenCalled()
      })

      // initial load + post-save refresh to update the marketplace status badge
      expect(getAssistantSpy).toHaveBeenCalledTimes(2)
      expect(getAssistantSpy).toHaveBeenLastCalledWith('asst-123')

      getAssistantSpy.mockRestore()
      updateAssistantSpy.mockRestore()
    })
  })

  describe('Header Display', () => {
    it('displays assistant name in page header', async () => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/llm/models', [])

      renderPage('/assistants/asst-123/edit')

      await waitFor(() => {
        // Verify the page loads and displays the header with title
        expect(screen.getByText('Edit Assistant')).toBeInTheDocument()
      })

      // Verify assistant name appears in the header (as subtitle below "Edit Assistant")
      // Uses waitFor because the subtitle loads after the async assistant fetch resolves
      await waitFor(() => {
        const headerSubtitle = screen.getAllByText('Test Assistant')[0]
        expect(headerSubtitle).toHaveClass('text-text-quaternary')
      })

      // Verify at least the back button exists (full form may still be loading)
      expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    })
  })

  describe('Toolkit Governance', () => {
    it('shows a blocked-by-policy badge for a saved tool no longer in the catalog', async () => {
      // Toolkit governance's catalog-reconciliation path is gated by this flag — see
      // NewAssistantPage.integration.test.tsx's "Skills" describe block for the same
      // v1/config seeding pattern used for other feature flags.
      mockAPI('GET', 'v1/config', [
        { id: 'features:toolkitManagement', settings: { enabled: true } },
      ])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          toolkits: [
            {
              toolkit: 'jira',
              label: 'Jira',
              is_external: false,
              settings_config: true,
              settings: null,
              tools: [
                {
                  name: 'jira_create_issue',
                  label: 'Create Issue',
                  settings_config: true,
                  settings: null,
                },
              ],
            },
          ],
        })
      )
      // The catalog no longer includes the jira toolkit at all — simulating a
      // since-revoked policy approval.
      mockAPI('GET', 'v1/assistants/tools', [])

      renderPage('/assistants/asst-123/edit')

      expect(await screen.findByText(/blocked by policy/i)).toBeInTheDocument()
    })
  })

  describe('Effort and Temperature on save', () => {
    const effortModel = {
      base_name: 'claude-opus-4-1',
      label: 'Claude Opus 4.1',
      default: true,
      provider: 'anthropic',
      features: { effort: ['low', 'high'], temperature: true },
    }
    const temperatureModel = {
      base_name: 'gpt-4',
      label: 'GPT-4',
      provider: 'azure_openai',
      features: { temperature: true },
    }

    beforeEach(() => {
      appInfoStore.projectLlmModels = {}
      appInfoStore.llmModels = []
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/llm_models', [effortModel, temperatureModel])
      mockAPI('PUT', 'v1/assistants/asst-123', { message: 'Updated' })
    })

    const lastPutBody = () => {
      const putCall = vi
        .mocked(global.fetch)
        .mock.calls.findLast(([, init]) => init?.method === 'PUT')
      return JSON.parse((putCall?.[1] as RequestInit).body as string)
    }

    const renderAndWaitForForm = async () => {
      renderPage('/assistants/asst-123/edit')
      await screen.findByRole('button', { name: 'Effort' })
    }

    it('keeps a saved effort in the PUT body when Effort is not touched', async () => {
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ llm_model_type: 'claude-opus-4-1', effort: 'high' })
      )
      await renderAndWaitForForm()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(lastPutBody()).toMatchObject({ effort: 'high' }))
    })

    it('keeps a saved effort when the default model is filled in where none was set', async () => {
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          llm_model_type: 'claude-opus-4-1',
          effective_llm_model_source: 'project_default',
          effort: 'high',
        })
      )
      await renderAndWaitForForm()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(lastPutBody()).toMatchObject({ llm_model_type: 'claude-opus-4-1', effort: 'high' })
      )
    })

    it('clears a saved temperature and top_p when an effort is picked', async () => {
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ llm_model_type: 'claude-opus-4-1', temperature: 0.7, top_p: 0.9 })
      )
      await renderAndWaitForForm()
      expect(await screen.findByTestId('assistant-temperature-input')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Effort' }))
      // PrimeReact dropdown options are not accessible in jsdom, so query by text.
      await userEvent.click(await screen.findByText('high'))
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(lastPutBody()).toMatchObject({ effort: 'high', temperature: null, top_p: null })
      )
    })

    it('clears a saved temperature and top_p when the model changes', async () => {
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ llm_model_type: 'claude-opus-4-1', temperature: 0.7, top_p: 0.9 })
      )
      await renderAndWaitForForm()

      await userEvent.click(screen.getByText(/Claude Opus 4\.1/))
      await userEvent.click(await screen.findByText('GPT-4'))
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(lastPutBody()).toMatchObject({
          llm_model_type: 'gpt-4',
          temperature: null,
          top_p: null,
          effort: null,
        })
      )
    })
  })

  describe('Project model list', () => {
    it('waits for the project model refresh before showing the assistant', async () => {
      let resolveModels: (value: never[]) => void = () => {}
      const spy = vi.spyOn(appInfoStore, 'getProjectLLMModels').mockReturnValue(
        new Promise((resolve) => {
          resolveModels = resolve
        })
      )
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture())
      mockAPI('GET', 'v1/llm/models', [])

      renderPage('/assistants/asst-123/edit')

      await waitFor(() => expect(spy).toHaveBeenCalledWith('test-proj'))
      expect(screen.queryByText('Test Assistant')).not.toBeInTheDocument()

      resolveModels([])
      expect((await screen.findAllByText('Test Assistant')).length).toBeGreaterThan(0)
      spy.mockRestore()
    })
  })

  describe('Skills field', () => {
    it('renders a skill name correctly even when the skill is outside the loaded catalog scope', async () => {
      const assistant = createAssistantFixture({
        skills: [
          { id: 'sk-known', name: 'epam-pptx-template' },
          { id: 'sk-hidden', name: 'codemie-speech-presentation-content' },
        ],
      })

      mockAPI('GET', 'v1/config', [{ id: 'skills', settings: { enabled: true } }])
      mockAPI('GET', 'v1/assistants/id/asst-123', assistant)
      mockAPI('GET', 'v1/llm/models', [])
      // Catalog scope omits sk-hidden — reproduces the reported defect condition.
      mockAPI('GET', 'v1/skills', [{ id: 'sk-known', name: 'epam-pptx-template' }])

      renderPage('/assistants/asst-123/edit')

      await screen.findByText(/epam-pptx-template/)
      // Scope to the Skills accordion — the unrelated LLM model select renders "null" with no models
      const skillsSection = document.querySelector<HTMLElement>(
        '[data-onboarding="assistant-skills-accordion"]'
      ) as HTMLElement
      expect(
        within(skillsSection).getByText(/codemie-speech-presentation-content/)
      ).toBeInTheDocument()
      expect(within(skillsSection).queryByText(/^null$/)).not.toBeInTheDocument()
    })
  })

  describe('Optional numeric model params', () => {
    const putBodyOf = () => {
      const call = (global.fetch as any).mock.calls.find(
        ([url, init]) => String(url).includes('v1/assistants/asst-123') && init?.method === 'PUT'
      )
      return call ? JSON.parse(call[1].body) : undefined
    }

    const putBodies = () =>
      (global.fetch as any).mock.calls
        .filter(
          ([url, init]) => String(url).includes('v1/assistants/asst-123') && init?.method === 'PUT'
        )
        .map(([, init]) => JSON.parse(init.body))

    const openEditForm = async (overrides) => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/assistants/id/asst-123', createAssistantFixture(overrides))
      mockAPI('GET', 'v1/llm/models', [])
      mockAPI('PUT', 'v1/assistants/asst-123', { id: 'asst-123', assistantId: 'asst-123' })
      renderPage('/assistants/asst-123/edit')
      return screen.findByTestId('assistant-temperature-input')
    }

    const numericInputs = () => ({
      temperature: screen.getByTestId('assistant-temperature-input'),
      topP: screen.getByPlaceholderText('0-1'),
      limit: screen.getByPlaceholderText('30000'),
    })

    it('sends temperature: null and top_p: null in the PUT body when both are cleared', async () => {
      const user = userEvent.setup()
      const temperatureInput = await openEditForm({ temperature: 0.5, top_p: 0.9 })
      expect(temperatureInput).toHaveValue('0.5')

      await user.clear(temperatureInput)
      await user.clear(screen.getByPlaceholderText('0-1'))
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodyOf()).toBeDefined())
      expect(putBodyOf()).toHaveProperty('temperature', null)
      expect(putBodyOf()).toHaveProperty('top_p', null)
    })

    it('sends the updated temperature when a value is changed', async () => {
      const user = userEvent.setup()
      const temperatureInput = await openEditForm({ temperature: 0.5 })

      // Set the value in one synchronous change event: typing, and even pasting, into this
      // validated, controlled field lost characters on slow CI runners ('0.3' arrived as '0')
      fireEvent.change(temperatureInput, { target: { value: '0.3' } })
      expect(temperatureInput).toHaveValue('0.3')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodyOf()).toBeDefined())
      expect(putBodyOf().temperature).toBe(0.3)
    })

    it('sends tools_tokens_size_limit: null in the PUT body when cleared', async () => {
      const user = userEvent.setup()
      await openEditForm({ tools_tokens_size_limit: 30000 })
      const limitInput = screen.getByPlaceholderText('30000')
      expect(limitInput).toHaveValue('30000')

      await user.clear(limitInput)
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodyOf()).toBeDefined())
      expect(putBodyOf()).toHaveProperty('tools_tokens_size_limit', null)
    })

    it('sends top_p: 0 and temperature: 0 in the PUT body', async () => {
      const user = userEvent.setup()
      const temperatureInput = await openEditForm({ temperature: 0.5, top_p: 0.9 })
      const topPInput = screen.getByPlaceholderText('0-1')

      await user.clear(temperatureInput)
      await user.type(temperatureInput, '0')
      await user.clear(topPInput)
      await user.type(topPInput, '0')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodyOf()).toBeDefined())
      expect(putBodyOf().temperature).toBe(0)
      expect(putBodyOf().top_p).toBe(0)
    })

    it('sends a typed tools_tokens_size_limit as a number', async () => {
      const user = userEvent.setup()
      await openEditForm({ tools_tokens_size_limit: undefined })

      const limitInput = screen.getByPlaceholderText('30000')
      // Set in one change event for the same reason: typed '1000' arrived as '10' on slow CI
      fireEvent.change(limitInput, { target: { value: '1000' } })
      expect(limitInput).toHaveValue('1000')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodyOf()).toBeDefined())
      expect(putBodyOf().tools_tokens_size_limit).toBe(1000)
    })

    it('persists set → clear → reload for temperature, top_p and tools_tokens_size_limit', async () => {
      const user = userEvent.setup()
      const cleared = { temperature: null, top_p: null, tools_tokens_size_limit: null }

      await openEditForm(cleared)
      let inputs = numericInputs()
      expect(inputs.temperature).toHaveValue('')
      expect(inputs.topP).toHaveValue('')
      expect(inputs.limit).toHaveValue('')

      // Set each value in one change event: typing into these validated, controlled fields lost
      // characters on slow CI runners ('1000' arrived as '10')
      fireEvent.change(inputs.temperature, { target: { value: '0.4' } })
      fireEvent.change(inputs.topP, { target: { value: '0.8' } })
      fireEvent.change(inputs.limit, { target: { value: '1000' } })
      expect(inputs.temperature).toHaveValue('0.4')
      expect(inputs.topP).toHaveValue('0.8')
      expect(inputs.limit).toHaveValue('1000')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodies()).toHaveLength(1))
      expect(putBodies()[0]).toMatchObject({
        temperature: 0.4,
        top_p: 0.8,
        tools_tokens_size_limit: 1000,
      })

      cleanup()
      await openEditForm({ temperature: 0.4, top_p: 0.8, tools_tokens_size_limit: 1000 })
      inputs = numericInputs()
      await waitFor(() => expect(inputs.temperature).toHaveValue('0.4'))
      expect(inputs.topP).toHaveValue('0.8')
      expect(inputs.limit).toHaveValue('1000')

      await user.clear(inputs.temperature)
      await user.clear(inputs.topP)
      await user.clear(inputs.limit)
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBodies()).toHaveLength(2))
      expect(putBodies()[1]).toMatchObject(cleared)

      cleanup()
      await openEditForm(cleared)
      inputs = numericInputs()
      await waitFor(() => expect(inputs.temperature).toHaveValue(''))
      expect(inputs.topP).toHaveValue('')
      expect(inputs.limit).toHaveValue('')
    })
  })
})
