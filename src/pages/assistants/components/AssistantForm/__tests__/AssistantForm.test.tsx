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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { UnsavedChangesProvider } from '@/hooks/useUnsavedChangesWarning'
import { appInfoStore } from '@/store/appInfo'
import { settingsStore } from '@/store/settings'

import AssistantForm, { AssistantFormRef, CODEMINION_ROW_ERROR } from '../AssistantForm'
import {
  CODEMINION_PUBLIC_HOSTS_ERROR,
  PUBLIC_HOSTS_SETUP_MAX_MESSAGE,
  PUBLIC_HOSTS_WORK_MAX_MESSAGE,
} from '../CodeMinion/publicHostGroups'

vi.hoisted(() => vi.resetModules())

const { mockToaster, mockHandleMissingIntegrationsSubmit, missingIntegrationsHook } = vi.hoisted(
  () => ({
    mockToaster: {
      error: vi.fn(),
      success: vi.fn(),
      info: vi.fn(),
    },
    mockHandleMissingIntegrationsSubmit: vi.fn(),
    // The CodeMinion submit tests run the real hook; the others keep the stand-in
    missingIntegrationsHook: { real: false },
  })
)

vi.mock('@/utils/toaster', () => ({
  __esModule: true,
  default: mockToaster,
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    getHedgeableToolkits: vi.fn().mockResolvedValue([]),
    getAssistantContext: vi.fn().mockResolvedValue([]),
    getBuiltinSubagentsCatalog: vi.fn(),
    builtinSubagentsCatalog: [],
  },
}))
vi.mock('@/store/user', () => ({
  userStore: {
    user: { userId: 'user-1' },
  },
}))

vi.mock('@/store/providers', () => ({
  providersStore: {
    indexProviders: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('@/pages/assistants/hooks/useMissingIntegrationsModal', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@/pages/assistants/hooks/useMissingIntegrationsModal')
  >()
  return {
    useMissingIntegrationsModal: (
      options: Parameters<typeof actual.useMissingIntegrationsModal>[0]
    ) =>
      missingIntegrationsHook.real
        ? // biome-ignore lint/correctness/useHookAtTopLevel: the flag is fixed for a whole test, so hook order stays stable
          actual.useMissingIntegrationsModal(options)
        : mockedMissingIntegrationsModal(),
  }
})

const mockedMissingIntegrationsModal = () => ({
  isSubmitting: false,
  missingIntegrationsState: {
    isModalVisible: false,
    missingByCredentialType: [],
    subAssistantsMissing: [],
    validationMessage: '',
    pendingAssistantValues: null,
  },
  handleSubmit: mockHandleMissingIntegrationsSubmit,
  handleSaveWithValidation: vi.fn(),
  handleSkipValidation: vi.fn(),
  handleCancelValidationModal: vi.fn(),
  openMissingIntegrations: vi.fn(),
})

// Heavy child sections are not under test here; stub them so the form can
// render without pulling in their own deep dependency trees.
vi.mock('../components/AssistantSetup', () => ({
  AssistantSetupSection: () => null,
}))
vi.mock('../components/AssistantSetup/SystemInstructionsField', () => ({ default: () => null }))
vi.mock('../components/InteractiveFeaturesAccordion', () => ({
  default: () => <div data-testid="interactive-features" />,
}))
vi.mock('../components/Toolkits/ToolsConfiguration', () => ({
  default: () => <div data-testid="tools-configuration" />,
}))
vi.mock('../components/ContextSelector', () => ({ default: () => null }))
vi.mock('../../AssistantSelector', () => ({ default: () => null }))
vi.mock('@/components/guardrails/GuardrailAssignmentPanel/GuardrailAssignmentPanel', () => ({
  default: () => null,
}))
vi.mock('@/components/SkillSelector', () => ({ default: () => null }))
vi.mock('../components/HedgingConfig', () => ({ default: () => null }))
vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useFeatureFlags')>()),
  // Skills and hedging on, so hiding them for a CodeMinion is the type's doing
  useFeatureFlag: () => [true, true],
  useRequestHedgingEnabled: () => [true, true],
}))
vi.mock('../components/RefineWithAIPromptPopup', () => ({ default: () => null }))
vi.mock('../../RefineAssistantModal/RefineAssistantModal', () => ({ default: () => null }))
vi.mock('@/pages/assistants/components/MissingIntegrationsModal', () => ({ default: () => null }))

// Satisfies the form's required-field schema (project/name/description/system_prompt)
// via defaultValues, since the fields that collect them are mocked out above.
const validAssistant = {
  project: 'project-1',
  name: 'Test Assistant',
  description: 'Test description',
  system_prompt: 'You are a helpful assistant',
} as React.ComponentProps<typeof AssistantForm>['assistant']

const renderForm = (props: Partial<React.ComponentProps<typeof AssistantForm>> = {}) => {
  const onSubmit = props.onSubmit ?? vi.fn()
  const showNewIntegrationPopup = props.showNewIntegrationPopup ?? vi.fn()
  return render(
    <UnsavedChangesProvider>
      <AssistantForm
        assistant={validAssistant}
        onSubmit={onSubmit}
        showNewIntegrationPopup={showNewIntegrationPopup}
        {...props}
      />
    </UnsavedChangesProvider>
  )
}

describe('AssistantForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the form', () => {
    const { container } = renderForm()
    expect(container.querySelector('form')).toBeInTheDocument()
  })

  it('shows the backend rejection message inline and still toasts it on submit failure', async () => {
    mockHandleMissingIntegrationsSubmit.mockResolvedValue({
      success: false,
      error: 'Personal integrations cannot be used in a shared assistant.',
    })

    const { container } = renderForm()
    const form = container.querySelector('form') as HTMLFormElement

    fireEvent.submit(form)

    await waitFor(() => {
      expect(
        screen.getByText('Personal integrations cannot be used in a shared assistant.')
      ).toBeInTheDocument()
    })

    expect(mockToaster.error).toHaveBeenCalledWith(
      'Personal integrations cannot be used in a shared assistant.'
    )
  })

  it('toasts the formatted error and shows the plain-text message inline', async () => {
    mockHandleMissingIntegrationsSubmit.mockResolvedValue({
      success: false,
      error: 'Failed to update assistant<br> Category is required',
      message: 'Failed to update assistant. Category is required',
    })

    const { container } = renderForm()
    fireEvent.submit(container.querySelector('form') as HTMLFormElement)

    expect(
      await screen.findByText('Failed to update assistant. Category is required')
    ).toBeInTheDocument()
    expect(mockToaster.error).toHaveBeenCalledWith(
      'Failed to update assistant<br> Category is required'
    )
  })

  it('does not show an inline error before any submit attempt', () => {
    renderForm()
    expect(
      screen.queryByText('Personal integrations cannot be used in a shared assistant.')
    ).not.toBeInTheDocument()
  })
})

describe('AssistantForm - CodeMinion mode', () => {
  const codeminionConfig = {
    agent: 'claude-code' as const,
    repositories: [{ url: 'https://gitlab.example.com/grp/app.git', branch: 'main' }],
    integrations: ['setting-1'],
    setup_integrations: null,
    setup_script: null,
  }

  const codeminionAssistant = (overrides: Record<string, unknown> = {}) =>
    ({
      id: 'cm-1',
      type: 'codeminion',
      project: 'project-1',
      name: 'Minion',
      description: 'Codes',
      system_prompt: '',
      llm_model_type: 'claude-sonnet',
      codeminion: codeminionConfig,
      ...overrides,
    } as unknown as React.ComponentProps<typeof AssistantForm>['assistant'])

  const submit = (container: HTMLElement) =>
    fireEvent.submit(container.querySelector('form') as HTMLFormElement)

  beforeEach(() => {
    vi.clearAllMocks()
    missingIntegrationsHook.real = true
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
    ] as typeof appInfoStore.configs
    vi.spyOn(settingsStore, 'indexSettings').mockResolvedValue({})
  })

  afterEach(() => {
    missingIntegrationsHook.real = false
  })

  it('codeminion renders CodeMinionSection and no Tools/Context/Skills/Image/Attachments/Hedging sections', () => {
    renderForm({ assistant: codeminionAssistant() })

    expect(screen.getByRole('group', { name: 'Repositories' })).toBeInTheDocument()
    expect(screen.getByText('Outgoing requests:')).toBeInTheDocument()

    expect(screen.queryByTestId('tools-configuration')).not.toBeInTheDocument()
    expect(screen.queryByTestId('interactive-features')).not.toBeInTheDocument()
    expect(screen.queryByText('Context & Data Sources')).not.toBeInTheDocument()
    expect(screen.queryByText('Context')).not.toBeInTheDocument()
    expect(screen.queryByText('Skills')).not.toBeInTheDocument()
    expect(screen.queryByText('Image generation')).not.toBeInTheDocument()
    expect(screen.queryByText('File attachments')).not.toBeInTheDocument()
    expect(screen.queryByText('Request Hedging')).not.toBeInTheDocument()
  })

  it('a bedrock_agentcore_runtime assistant keeps Tools, Skills, Image generation and File attachments', () => {
    renderForm({
      assistant: { ...validAssistant, type: 'bedrock_agentcore_runtime' } as React.ComponentProps<
        typeof AssistantForm
      >['assistant'],
    })

    expect(screen.getByTestId('tools-configuration')).toBeInTheDocument()
    expect(screen.getByText('Skills')).toBeInTheDocument()
    expect(screen.getByText('Image generation')).toBeInTheDocument()
    expect(screen.getByText('File attachments')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Repositories' })).not.toBeInTheDocument()
  })

  it('saves a loaded repository whose branch and name are null', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({
      assistant: codeminionAssistant({
        codeminion: {
          ...codeminionConfig,
          repositories: [{ url: 'https://host/app.git', branch: null, name: null }],
        },
      }),
      onSubmit,
    })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].codeminion.repositories).toEqual([
      { url: 'https://host/app.git' },
    ])
  })

  it.each([
    ['a 500 naming instructions', 500, 'instructions: the value is too long'],
    ['a 422 that only mentions the word', 422, 'Read the instructions and try again'],
  ])('toasts %s instead of showing it under the field', async (_c, status, message) => {
    const onSubmit = vi.fn().mockResolvedValue({ error: message, message, status })
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    submit(container)

    await waitFor(() => expect(mockToaster.error).toHaveBeenCalledWith(message))
    expect(screen.getByText(message)).toBeInTheDocument()
  })

  it('does not toast a 422 naming the instructions field', async () => {
    const message = 'Failed to update assistant. instructions: the value is too long'
    const onSubmit = vi.fn().mockResolvedValue({ error: message, message, status: 422 })
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(mockToaster.error).not.toHaveBeenCalled()
  })

  it.each([
    ['bracketed', 'codeminion.plugins[1].marketplace is not allowed'],
    ['dotted', 'codeminion.repositories.0.url is not allowed'],
  ])('shows a 422 naming a %s row position as the generic row message', async (_c, message) => {
    const onSubmit = vi.fn().mockResolvedValue({ error: message, message, status: 422 })
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    submit(container)

    expect(await screen.findByText(CODEMINION_ROW_ERROR)).toBeInTheDocument()
    expect(mockToaster.error).not.toHaveBeenCalled()
  })

  it('shows a 422 naming public_hosts as the public host groups message', async () => {
    const message = 'codeminion.public_hosts.setup: unknown group'
    const onSubmit = vi.fn().mockResolvedValue({ error: message, message, status: 422 })
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    submit(container)

    expect(await screen.findByText(CODEMINION_PUBLIC_HOSTS_ERROR)).toBeInTheDocument()
    expect(mockToaster.error).not.toHaveBeenCalled()
  })

  it.each([
    ['setup', PUBLIC_HOSTS_SETUP_MAX_MESSAGE],
    ['work', PUBLIC_HOSTS_WORK_MAX_MESSAGE],
  ])('blocks save for more than 20 %s groups and shows the limit message', async (phase, msg) => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    const group_ids = Array.from({ length: 21 }, (_, i) => `group-${i}`)
    const public_hosts = { setup: [], work: [], [phase]: group_ids }
    renderForm({
      assistant: codeminionAssistant({ codeminion: { ...codeminionConfig, public_hosts } }),
      onSubmit,
      ref,
    })

    await act(async () => {
      await Promise.resolve(ref.current?.submit())
    })

    expect(await screen.findByText(msg)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sends a repository name typed into the form', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    fireEvent.change(screen.getByLabelText('Repository 1 name'), { target: { value: 'app' } })
    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].codeminion.repositories).toEqual([
      { url: 'https://gitlab.example.com/grp/app.git', branch: 'main', name: 'app' },
    ])
  })

  it('an assistant keeps its sections and shows no CodeMinion section', () => {
    renderForm()

    expect(screen.getByTestId('tools-configuration')).toBeInTheDocument()
    expect(screen.getByText('Skills')).toBeInTheDocument()
    expect(screen.getByText('Request Hedging')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Repositories' })).not.toBeInTheDocument()
  })

  it('codeminion submit payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const onSuccess = vi.fn()
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit, onSuccess })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const [values] = onSubmit.mock.calls[0]
    expect(values).toMatchObject({
      llm_model_type: 'claude-sonnet',
      system_prompt: '',
      // Guarded is the default and is sent explicitly
      tool_permissions: { tool_call_policy: 'approve_for_me' },
      codeminion: codeminionConfig,
    })
    // No toolkits, so no missing-integrations modal: the save completes directly
    expect(onSuccess).toHaveBeenCalled()
  })

  it('keeps a loaded approve_for_me policy as loaded', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({
      assistant: codeminionAssistant({
        tool_permissions: { tool_call_policy: 'approve_for_me', allow_override: false },
      }),
      onSubmit,
    })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].tool_permissions.tool_call_policy).toBe('approve_for_me')
  })

  it('keeps a stored null setup list as null on an untouched save', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({ assistant: codeminionAssistant(), onSubmit })

    // Stored null: the switch for separate setup integrations is off
    expect(screen.getByRole('switch', { name: 'Separate setup integrations' })).not.toBeChecked()
    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].codeminion.setup_integrations).toBeNull()
  })

  it('saves a CodeMinion with no repositories', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({
      assistant: codeminionAssistant({ codeminion: { ...codeminionConfig, repositories: [] } }),
      onSubmit,
    })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].codeminion.repositories).toEqual([])
    expect(screen.queryByText(/at least one repository/i)).not.toBeInTheDocument()
  })

  it('a new CodeMinion sends the Guarded policy', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const { container } = renderForm({
      assistant: codeminionAssistant({ id: undefined, codeminion: undefined }),
      onSubmit,
    })

    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].tool_permissions).toEqual({
      tool_call_policy: 'approve_for_me',
      allow_override: false,
    })
    expect(onSubmit.mock.calls[0][0].codeminion.repositories).toEqual([])
    expect(onSubmit.mock.calls[0][0].codeminion.integrations).toEqual([])
    // A new CodeMinion's setup uses the agent's integrations
    expect(onSubmit.mock.calls[0][0].codeminion.setup_integrations).toBeNull()
  })

  const plugin = (marketplace: string, name: string) => ({ marketplace, plugin: name })

  it.each([
    [
      'a marketplace without a path',
      plugin('https://git.example.com', 'one'),
      'Plugin 1: the marketplace must be an https URL with a path, without a user name',
    ],
    [
      'a plain-http marketplace',
      plugin('http://git.example.com/grp/skills.git', 'one'),
      'Plugin 1: the marketplace must be an https URL with a path, without a user name',
    ],
    [
      'an upper-case plugin name',
      plugin('https://git.example.com/grp/skills.git', 'Bad Name'),
      'Plugin 1: the plugin name must use lower-case letters, digits, ".", "_" or "-", at most 64 characters',
    ],
  ])('blocks submit for a plugin with %s and names the row and field', async (_c, row, message) => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    renderForm({
      assistant: codeminionAssistant({ codeminion: { ...codeminionConfig, plugins: [row] } }),
      onSubmit,
      ref,
    })

    await act(async () => {
      await Promise.resolve(ref.current?.submit())
    })

    expect(onSubmit).not.toHaveBeenCalled()
    expect(await screen.findByText(message)).toBeInTheDocument()
    // The message names the row and the field, never the value
    expect(message).not.toContain(row.marketplace)
  })

  const goodMarketplace = 'https://git.example.com/grp/skills.git'
  const formWithPlugins = (plugins: { marketplace: string; plugin: string }[]) => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    const view = renderForm({
      assistant: codeminionAssistant({ codeminion: { ...codeminionConfig, plugins } }),
      onSubmit,
      ref,
    })
    return { onSubmit, ref, ...view }
  }

  it('blocks submit for a saved row with only the marketplace filled', async () => {
    const { onSubmit, container } = formWithPlugins([plugin(goodMarketplace, 'one')])

    fireEvent.change(screen.getByLabelText('Plugin 1 name'), { target: { value: '' } })
    submit(container)

    expect(await screen.findByText('Plugin 1: plugin is required')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('blocks submit for a saved row with both fields cleared', async () => {
    const { onSubmit, container } = formWithPlugins([plugin(goodMarketplace, 'one')])

    fireEvent.change(screen.getByLabelText('Plugin 1 marketplace'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Plugin 1 name'), { target: { value: '' } })
    submit(container)

    expect(await screen.findByText('Plugin 1: marketplace is required')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('drops a new plugin row with both fields blank and saves', async () => {
    const { onSubmit, container } = formWithPlugins([plugin(goodMarketplace, 'one')])

    fireEvent.click(screen.getByRole('button', { name: 'Add plugin' }))
    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].codeminion.plugins).toEqual([plugin(goodMarketplace, 'one')])
  })

  it('deletes a saved plugin row removed with Remove', async () => {
    const { onSubmit, container } = formWithPlugins([
      plugin(goodMarketplace, 'one'),
      plugin(goodMarketplace, 'two'),
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Remove plugin 1' }))
    submit(container)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0].codeminion.plugins).toEqual([plugin(goodMarketplace, 'two')])
  })

  const repos = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ url: `https://git.example.com/r${i}.git` }))
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `setting-${i}`)

  it.each([
    ['no model', { llm_model_type: '' }],
    ['21 repositories', { codeminion: { ...codeminionConfig, repositories: repos(21) } }],
    ['21 integrations', { codeminion: { ...codeminionConfig, integrations: ids(21) } }],
    [
      'a URL that is not http(s)',
      { codeminion: { ...codeminionConfig, repositories: [{ url: 'git@host:grp/app.git' }] } },
    ],
    [
      'a URL with user info',
      {
        codeminion: {
          ...codeminionConfig,
          repositories: [{ url: 'https://user:token@host/grp/app.git' }],
        },
      },
    ],
    [
      'a branch starting with -',
      {
        codeminion: {
          ...codeminionConfig,
          repositories: [{ url: 'https://host/app.git', branch: '-x' }],
        },
      },
    ],
    [
      'a name starting with -',
      {
        codeminion: {
          ...codeminionConfig,
          repositories: [{ url: 'https://host/app.git', name: '--upload-pack=x' }],
        },
      },
    ],
  ])('blocks submit for %s', async (_case, overrides) => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    renderForm({ assistant: codeminionAssistant(overrides), onSubmit, ref })

    // Resolves once validation has run, whether or not it reached onSubmit
    await act(async () => {
      await Promise.resolve(ref.current?.submit())
    })

    expect(onSubmit).not.toHaveBeenCalled()
  })

  describe('integrations from another project', () => {
    const stored = (id: string, project: string) =>
      ({ id, alias: id, project_name: project, is_global: false, credential_type: 'Git' } as never)
    const withSettings = () => {
      settingsStore.settings = {
        git: [stored('mine', 'project-1'), stored('foreign', 'other-project')],
      }
    }
    const saveWith = async (codeminion: Record<string, unknown>) => {
      const onSubmit = vi.fn().mockResolvedValue({})
      const ref = createRef<AssistantFormRef>()
      renderForm({
        assistant: codeminionAssistant({ codeminion: { ...codeminionConfig, ...codeminion } }),
        onSubmit,
        ref,
      })
      const save = async () => {
        await act(async () => {
          await Promise.resolve(ref.current?.submit())
        })
      }
      return { onSubmit, save }
    }

    it.each([
      ['agent', { integrations: ['mine', 'foreign'] }, 'agent integration 2'],
      ['setup', { setup_integrations: ['foreign'] }, 'setup integration 1'],
    ])('blocks save for an id in the %s list, with a message on its row', async (_n, cm, row) => {
      withSettings()
      const { onSubmit, save } = await saveWith(cm)
      expect(await screen.findByText(/belongs to another project/i)).toBeInTheDocument()

      await save()
      expect(onSubmit).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('button', { name: `Remove ${row}` }))
      await save()
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    })

    it('does not block save for an unknown id', async () => {
      withSettings()
      const { onSubmit, save } = await saveWith({ integrations: ['gone'] })
      expect(await screen.findByText(/no longer available/i)).toBeInTheDocument()
      await save()
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    })

    it('does not block save before the settings are loaded', async () => {
      withSettings()
      vi.spyOn(settingsStore, 'indexSettings').mockReturnValue(new Promise(() => {}))
      const { onSubmit, save } = await saveWith({ integrations: ['foreign'] })
      await save()
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    })
  })

  it('hides Refine with AI in Configure & Test', () => {
    renderForm({ assistant: codeminionAssistant(), isChatConfig: true, isEditing: true })

    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Refine' })).not.toBeInTheDocument()
  })
})
