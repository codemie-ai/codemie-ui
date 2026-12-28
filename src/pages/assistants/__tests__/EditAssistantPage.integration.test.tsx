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
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'
import { marketplaceManagementStore } from '@/store/marketplaceManagement'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { EffortLevel } from '@/types/entity/assistant'

describe('EditAssistantPage - Integration', () => {
  beforeEach(() => {
    mockRouterState.push.mockClear()
    mockRouterState.replace.mockClear()
    const routeValue = mockRouterState.currentRoute.value as { params: Record<string, string> }
    routeValue.params = { id: 'asst-123' }
    // Pre-mark the assistants page as visited so AutoPopupManager does not render the
    // "Guided Tour Available" first-time page popup: its dialog grabs focus on show and,
    // when that lands mid-`user.type`, the remaining keystrokes miss the target input.
    // Key format: {userId}_{VISITED_PAGES_KEY}
    localStorage.setItem('test-user-id_onboarding-visited-pages', JSON.stringify(['assistants']))
    // ToolsConfiguration fetches toolkits on mount — mock to prevent null crash
    mockAPI('GET', 'v1/assistants/tools', [])
    mockAPI('GET', 'v1/codeminions/public-host-groups', [])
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
      return JSON.parse((putCall![1] as RequestInit).body as string)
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

    it('offers the effort levels of a model only the project list contains', async () => {
      mockAPI('GET', 'v1/llm_models', [effortModel], { project_id: 'test-proj' })
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ llm_model_type: 'claude-opus-4-1' })
      )
      await renderAndWaitForForm()

      await userEvent.click(screen.getByRole('button', { name: 'Effort' }))

      expect(await screen.findByText('low')).toBeInTheDocument()
      expect(screen.getByText('high')).toBeInTheDocument()
    })

    it('limits a global assistant by the list without a project', async () => {
      const projectModels = [
        {
          value: 'claude-opus-4-1',
          label: 'Claude Opus 4.1',
          isDefault: true,
          effortLevels: [EffortLevel.LOW, EffortLevel.HIGH],
        },
      ]
      appInfoStore.projectLlmModels = { 'test-proj': projectModels }
      const spy = vi.spyOn(appInfoStore, 'getProjectLLMModels').mockResolvedValue(projectModels)
      onTestFinished(() => spy.mockRestore())
      mockAPI('GET', 'v1/llm_models', [{ ...effortModel, features: { effort: ['medium'] } }])
      await appInfoStore.getLLMModels()
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({
          is_global: true,
          llm_model_type: 'claude-opus-4-1',
          effort: 'high',
        })
      )
      await renderAndWaitForForm()
      expect(await screen.findByText('Effort is not supported for this model')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Effort' }))

      expect(await screen.findByText('medium')).toBeInTheDocument()
      expect(screen.queryByText('low')).not.toBeInTheDocument()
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

  describe('Models of a global assistant', () => {
    it('offers the models and routers of the list without a project and keeps a saved one', async () => {
      const projectModels = [{ value: 'project-only', label: 'Project Only', isDefault: true }]
      appInfoStore.projectLlmModels = { 'test-proj': projectModels }
      const spy = vi.spyOn(appInfoStore, 'getProjectLLMModels').mockResolvedValue(projectModels)
      onTestFinished(() => spy.mockRestore())
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/llm_models', [
        { base_name: 'shared-default', label: 'Shared Default', default: true },
        { base_name: 'shared-saved', label: 'Shared Saved' },
        { base_name: 'shared-router', label: 'Shared Router', is_router: true },
      ])
      mockAPI(
        'GET',
        'v1/assistants/id/asst-123',
        createAssistantFixture({ is_global: true, llm_model_type: 'shared-saved' })
      )
      mockAPI('PUT', 'v1/assistants/asst-123', { message: 'Updated' })

      renderPage('/assistants/asst-123/edit')
      await userEvent.click(await screen.findByText('Shared Saved'))

      expect(await screen.findByText('Shared Router')).toBeInTheDocument()
      expect(screen.queryByText(/Project Only/)).not.toBeInTheDocument()
      expect(screen.queryByText(/was reset to default/)).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        const put = vi
          .mocked(globalThis.fetch)
          .mock.calls.findLast(([, init]) => init?.method === 'PUT')
        expect(JSON.parse(put![1]!.body as string)).toMatchObject({
          llm_model_type: 'shared-saved',
        })
      })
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
  describe('CodeMinion edit', () => {
    // Setting ids the editor's settings do not contain: the form must keep and send them
    const loadedCodeminion = {
      agent: 'claude-code',
      repositories: [
        { url: 'https://gitlab.example.com/grp/app.git', branch: 'main', name: 'app', depth: 1 },
      ],
      integrations: ['setting-of-the-author', 'setting-deleted'],
      setup_integrations: ['setting-for-setup'],
      setup_script: 'npm ci',
      future_option: { keep: true },
    }

    const codeminionFixture = (codeminion: object = loadedCodeminion) =>
      createAssistantFixture({
        type: 'codeminion',
        system_prompt: '',
        llm_model_type: 'claude-sonnet',
        tool_permissions: { tool_call_policy: 'approve_for_me', allow_override: false },
        codeminion,
      })

    const putBody = () => {
      const call = vi
        .mocked(globalThis.fetch)
        .mock.calls.findLast(([, init]) => init?.method === 'PUT')
      return call ? JSON.parse((call[1] as RequestInit).body as string) : undefined
    }

    beforeEach(() => {
      // Model lists cached by earlier tests would reset the stored model to their default
      appInfoStore.projectLlmModels = {}
      appInfoStore.llmModels = []
      // The CodeMinions flag is on: a flag-off CodeMinion has no edit form
      appInfoStore.configs = [
        { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
      ] as typeof appInfoStore.configs
      appInfoStore.isConfigFetched = true
    })

    afterEach(() => {
      appInfoStore.configs = []
      appInfoStore.isConfigFetched = false
    })

    const openCodeminion = async (codeminion?: object) => {
      mockAPI('GET', 'v1/config', [])
      mockAPI('GET', 'v1/llm_models', [
        {
          base_name: 'claude-sonnet',
          label: 'Claude Sonnet',
          default: true,
          provider: 'anthropic',
        },
      ])
      mockAPI('GET', 'v1/assistants/id/asst-123', codeminionFixture(codeminion))
      renderPage('/assistants/asst-123/edit')
      await screen.findByRole('group', { name: 'Repositories' })
    }

    it('codeminion edit reopens saved starters and PUTs the edited list without blanks', async () => {
      mockAPI('PUT', 'v1/assistants/asst-123', { message: 'Updated' })
      await openCodeminion()
      mockAPI('GET', 'v1/assistants/id/asst-123', {
        ...codeminionFixture(),
        conversation_starters: ['Fix the build'],
      })
      cleanup()
      renderPage('/assistants/asst-123/edit')
      await screen.findByRole('group', { name: 'Repositories' })

      expect(screen.getByRole('textbox', { name: 'Conversation starter 1' })).toHaveValue(
        'Fix the build'
      )

      await userEvent.click(screen.getByRole('button', { name: 'Add conversation starter' }))
      await userEvent.click(screen.getByRole('button', { name: 'Add conversation starter' }))
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Conversation starter 2' }),
        'Add tests'
      )
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBody()).toBeDefined())
      expect(putBody().conversation_starters).toEqual(['Fix the build', 'Add tests'])
    })

    it('codeminion edit shows no Refine with AI button in the header', async () => {
      await openCodeminion()

      // The instructions are empty, so the only Refine with AI button would be the header's
      expect(screen.queryByRole('button', { name: /Refine with AI/i })).not.toBeInTheDocument()
    })

    it('unchanged codeminion edit PUTs loaded codeminion', async () => {
      mockAPI('PUT', 'v1/assistants/asst-123', { message: 'Updated' })
      await openCodeminion()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBody()).toBeDefined())
      expect(putBody().codeminion).toEqual(loadedCodeminion)
      expect(putBody().tool_permissions).toMatchObject({ tool_call_policy: 'approve_for_me' })
      expect(putBody()).toMatchObject({ llm_model_type: 'claude-sonnet', system_prompt: '' })
      expect(putBody()).not.toHaveProperty('type')
    })

    it('an untouched stored null setup list is saved as null', async () => {
      mockAPI('PUT', 'v1/assistants/asst-123', { message: 'Updated' })
      const stored = { ...loadedCodeminion, setup_integrations: null }
      await openCodeminion(stored)

      // Shown as the switch for separate setup integrations off, with no setup list
      expect(screen.getByRole('switch', { name: 'Separate setup integrations' })).not.toBeChecked()
      expect(
        screen.queryByRole('group', { name: 'Integrations for setup' })
      ).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBody()).toBeDefined())
      expect(putBody().codeminion).toEqual(stored)
    })

    const refuseSave = (details: string) =>
      mockAPI(
        'PUT',
        'v1/assistants/asst-123',
        { error: { message: 'Failed to update assistant', details } },
        422
      )
    const instructionsField = () =>
      document.querySelector(
        '[data-onboarding="assistant-system-instructions-field"]'
      ) as HTMLElement

    it('shows a 422 naming instructions under the field and clears it on edit', async () => {
      refuseSave('instructions: the value is too long')
      await openCodeminion()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      expect(
        await within(instructionsField()).findByText(
          'Failed to update assistant. instructions: the value is too long'
        )
      ).toBeInTheDocument()

      await userEvent.type(within(instructionsField()).getByRole('textbox'), 'Be brief.')

      await waitFor(() =>
        expect(
          within(instructionsField()).queryByText(/instructions: the value is too long/)
        ).not.toBeInTheDocument()
      )
    })

    it('shows a 422 naming a plugin position as one generic form message', async () => {
      refuseSave('codeminion.plugins[1].marketplace is not allowed')
      await openCodeminion()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      expect(
        await screen.findByText(
          'The server refused a plugin or repository row. Check the Claude Code plugins and repositories, then save again.'
        )
      ).toBeInTheDocument()
      // Positions shift once blank rows are dropped, so no row is named
      expect(screen.queryByText(/plugins\[1\]/)).not.toBeInTheDocument()
    })

    it('keeps unresolvable setting ids on save and shows a 422 as a save error', async () => {
      mockAPI(
        'PUT',
        'v1/assistants/asst-123',
        {
          error: {
            message: 'Failed to update assistant',
            details: 'Setting setting-deleted is not available',
          },
        },
        422
      )
      await openCodeminion()
      const agentIntegrations = screen.getByRole('group', { name: 'Integrations for the agent' })
      expect(within(agentIntegrations).getByText('setting-deleted')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(putBody()).toBeDefined())
      expect(putBody().codeminion.integrations).toEqual([
        'setting-of-the-author',
        'setting-deleted',
      ])
      expect(putBody().codeminion.setup_integrations).toEqual(['setting-for-setup'])
      expect(
        await screen.findByText(
          'Failed to update assistant. Setting setting-deleted is not available'
        )
      ).toBeInTheDocument()
      // Nothing was removed from the form to make the save pass
      expect(within(agentIntegrations).getByText('setting-of-the-author')).toBeInTheDocument()
      expect(within(agentIntegrations).getByText('setting-deleted')).toBeInTheDocument()
    })
  })
})
