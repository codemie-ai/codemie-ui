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

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ModelOption } from '@/types/entity/configuration'
import {
  DEFAULT_PROJECT_MODEL_SETTINGS,
  ProjectModelSettings,
} from '@/types/entity/projectModelSettings'

import ProjectModelsSection from '../ProjectModelsSection'

const { mockAppInfoStore, mockBlocker, mockSettingsStore, mockToastSuccess } = vi.hoisted(() => ({
  mockAppInfoStore: {
    llmRouters: [] as any[],
    fetchAdminLLMCatalog: vi.fn(),
    getProjectLLMModels: vi.fn(),
    invalidateProjectLLMModels: vi.fn(),
  },
  mockSettingsStore: { fetchSettings: vi.fn(), saveSettings: vi.fn(), resetSettings: vi.fn() },
  mockToastSuccess: vi.fn(),
  mockBlocker: { state: 'unblocked', reset: vi.fn(), proceed: vi.fn() },
}))

vi.mock('@/store/appInfo', () => ({ appInfoStore: mockAppInfoStore }))
vi.mock('@/store/projectModelSettings', () => ({ projectModelSettingsStore: mockSettingsStore }))
vi.mock('@/utils/toaster', () => ({ default: { success: mockToastSuccess } }))
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useBlocker: () => mockBlocker,
}))

// The table has its own tests; here each model is a toggle so the section's policy logic is visible.
vi.mock('../components/ModelConfigurationTable', () => ({
  ModelSelectionState: { Checked: 'checked', Unchecked: 'unchecked', Mixed: 'mixed' },
  default: ({ models, getSelectionState, onSelectionChange }: any) => (
    <ul>
      {models.map((model: ModelOption) => {
        const checked = getSelectionState(model) === 'checked'
        return (
          <li key={model.value}>
            <button type="button" onClick={() => onSelectionChange(model, !checked)}>
              {`${model.value}:${checked ? 'on' : 'off'}`}
            </button>
          </li>
        )
      })}
    </ul>
  ),
}))

const CATALOG: ModelOption[] = [
  { label: 'Model A', value: 'model-a', isDefault: true },
  { label: 'Model B', value: 'model-b', isDefault: false },
  { label: 'Premium', value: 'premium', isDefault: false, isPremium: true },
  { label: 'Router', value: 'router', isDefault: false, isRouter: true },
]

const STORED: ProjectModelSettings = { ...DEFAULT_PROJECT_MODEL_SETTINGS }

const renderSection = async () => {
  const rendered = render(<ProjectModelsSection projectName="team" />)
  await screen.findByText('Model configuration')
  return rendered
}

describe('ProjectModelsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBlocker.state = 'unblocked'
    mockAppInfoStore.llmRouters = []
    mockAppInfoStore.fetchAdminLLMCatalog.mockImplementation(async () => ({
      models: CATALOG,
      routers: mockAppInfoStore.llmRouters,
    }))
    mockAppInfoStore.getProjectLLMModels.mockResolvedValue(CATALOG)
    mockSettingsStore.fetchSettings.mockResolvedValue(STORED)
    mockSettingsStore.saveSettings.mockImplementation((_project, settings) =>
      Promise.resolve(settings)
    )
  })

  afterEach(cleanup)

  it('counts regular models and routers available to the project', async () => {
    await renderSection()

    expect(screen.getByText('4 of 4 models available')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'router:on' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  })

  const tableOrder = () =>
    screen.getAllByRole('button', { name: /^[\w-]+:(on|off)$/ }).map((b) => b.textContent ?? '')

  it('lists routers first in the table, keeping the order within each group', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: CATALOG,
      routers: [
        { value: 'router-2', label: 'Router 2' },
        { value: 'cli-router', label: 'CLI Router', cliOnly: true, tiers: {} },
      ],
    })
    await renderSection()

    const order = tableOrder()
    expect(order).toEqual([
      'router:on',
      'router-2:on',
      'cli-router:on',
      'model-a:on',
      'model-b:on',
      'premium:on',
    ])
  })

  it('keeps the original table order when there are no routers', async () => {
    const models = CATALOG.filter((m) => !m.isRouter)
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({ models, routers: [] })
    await renderSection()

    expect(tableOrder()).toEqual(['model-a:on', 'model-b:on', 'premium:on'])
  })

  it('shows an overlapping router and model once, among the non-routers', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: [...CATALOG, { label: 'Shared', value: 'shared', isDefault: false }],
      routers: [
        { value: 'real-router', label: 'Real Router' },
        { value: 'shared', label: 'Shared router' },
      ],
    })
    await renderSection()

    const order = tableOrder()
    expect(order.filter((entry) => entry.startsWith('shared:'))).toHaveLength(1)
    expect(order.indexOf('shared:on')).toBeGreaterThan(order.indexOf('real-router:on'))
    expect(order.indexOf('shared:on')).toBeGreaterThan(order.indexOf('model-a:on'))
  })

  it('keeps the default model dropdown order and fallback default unchanged', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: CATALOG,
      routers: [{ value: 'cli-router', label: 'CLI Router', cliOnly: true, tiers: {} }],
    })
    const { container } = await renderSection()

    fireEvent.click(container.querySelector('#project-default-model')!)
    const options = within(await screen.findByRole('listbox')).getAllByRole('option')
    expect(options.map((o) => o.textContent?.replace(/(Premium)+/, 'Premium'))).toEqual([
      'Model A',
      'Model B',
      'Premium',
      'Router',
    ])
  })

  it('keeps the fallback default on the first model when no model is flagged as default', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: [
        { label: 'Model A', value: 'model-a', isDefault: false },
        { label: 'Model B', value: 'model-b', isDefault: false },
      ],
      routers: [{ value: 'router', label: 'Router' }],
    })
    mockSettingsStore.fetchSettings.mockResolvedValue({
      ...DEFAULT_PROJECT_MODEL_SETTINGS,
      default_model: 'model-b',
    })
    const { container } = await renderSection()

    expect(tableOrder()[0]).toBe('router:on')
    expect(container.querySelector('#project-default-model')).toHaveTextContent('Model B')

    fireEvent.click(screen.getByRole('button', { name: 'Reset to global settings' }))

    expect(container.querySelector('#project-default-model')).toHaveTextContent('Model A')
  })

  it('offers an overlapping router once in the table and project default dropdown and saves all models with it as default', async () => {
    mockAppInfoStore.llmRouters = [{ value: 'router', label: 'Router' }]
    const { container } = await renderSection()

    expect(screen.getAllByRole('button', { name: 'router:on' })).toHaveLength(1)
    expect(screen.getByText('4 of 4 models available')).toBeInTheDocument()

    fireEvent.click(container.querySelector('#project-default-model')!)
    expect(
      await within(await screen.findByRole('listbox')).findAllByRole('option', { name: 'Router' })
    ).toHaveLength(1)
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Router' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

    await waitFor(() =>
      expect(mockSettingsStore.saveSettings).toHaveBeenCalledWith(
        'team',
        expect.objectContaining({
          mode: 'all',
          default_model: 'router',
          models: [],
        })
      )
    )
  })

  it('lists CLI-only routers in the table but not as default candidates', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: CATALOG,
      routers: [{ value: 'cli-router', label: 'CLI Router', cliOnly: true, tiers: {} }],
    })
    const { container } = await renderSection()

    expect(screen.getByRole('button', { name: 'cli-router:on' })).toBeInTheDocument()
    expect(screen.getByText('5 of 5 models available')).toBeInTheDocument()

    fireEvent.click(container.querySelector('#project-default-model')!)
    const listbox = await screen.findByRole('listbox')
    expect(within(listbox).getByRole('option', { name: 'Model A' })).toBeInTheDocument()
    expect(within(listbox).queryByRole('option', { name: 'CLI Router' })).not.toBeInTheDocument()
  })

  it('asks for a web model when only CLI-only routers stay selected', async () => {
    mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({
      models: [{ label: 'Model A', value: 'model-a', isDefault: true }],
      routers: [{ value: 'cli-router', label: 'CLI Router', cliOnly: true, tiers: {} }],
    })
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'model-a:on' }))

    expect(
      await screen.findByText(
        'Select at least one model available on the web — CLI-only routers cannot be the default'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  })

  it('saves all models with the chosen default when every model stays ticked', async () => {
    const { container } = await renderSection()

    fireEvent.click(container.querySelector('#project-default-model')!)
    fireEvent.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: 'Model B' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

    await waitFor(() =>
      expect(mockSettingsStore.saveSettings).toHaveBeenCalledWith(
        'team',
        expect.objectContaining({ mode: 'all', models: [], default_model: 'model-b' })
      )
    )
    expect(mockSettingsStore.resetSettings).not.toHaveBeenCalled()
  })

  it('removes a disabled router from the saved allow list', async () => {
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'router:on' }))
    expect(screen.getByText('3 of 4 models available')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

    await waitFor(() =>
      expect(mockSettingsStore.saveSettings).toHaveBeenCalledWith(
        'team',
        expect.objectContaining({ mode: 'allow_list', models: ['model-a', 'model-b', 'premium'] })
      )
    )
  })

  it('saves a disabled model as an explicit allow list and keeps member overrides', async () => {
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'model-b:on' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

    await waitFor(() => expect(mockSettingsStore.saveSettings).toHaveBeenCalled())
    const [project, saved] = mockSettingsStore.saveSettings.mock.calls[0]
    expect(project).toBe('team')
    expect(saved).toMatchObject({
      mode: 'allow_list',
      models: ['model-a', 'premium', 'router'],
      default_model: 'model-a',
    })
    expect(mockAppInfoStore.invalidateProjectLLMModels).toHaveBeenCalledWith('team')
    expect(mockToastSuccess).toHaveBeenCalledWith('Model settings updated')
  })

  it('clears the allow list through the reset endpoint when applying global defaults', async () => {
    mockSettingsStore.fetchSettings.mockResolvedValue({
      ...DEFAULT_PROJECT_MODEL_SETTINGS,
      mode: 'allow_list',
      models: ['model-a', 'model-b', 'router'],
    })
    mockSettingsStore.resetSettings.mockResolvedValue(DEFAULT_PROJECT_MODEL_SETTINGS)
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'Reset to global settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

    await waitFor(() => expect(mockSettingsStore.resetSettings).toHaveBeenCalledWith('team'))
    expect(mockSettingsStore.saveSettings).not.toHaveBeenCalled()
    expect(mockToastSuccess).toHaveBeenCalledWith('Model settings updated')
  })

  it('blocks saving when no model would be left', async () => {
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'model-a:on' }))
    fireEvent.click(screen.getByRole('button', { name: 'model-b:on' }))
    fireEvent.click(screen.getByRole('button', { name: 'premium:on' }))
    fireEvent.click(screen.getByRole('button', { name: 'router:on' }))

    expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  })

  it('asks for another default when the default model is disabled', async () => {
    await renderSection()

    fireEvent.click(screen.getByRole('button', { name: 'model-a:on' }))

    expect(screen.getByText('Selected model is not available')).toBeInTheDocument()
  })

  describe('platform-disabled models', () => {
    const DISABLED: ModelOption[] = [
      ...CATALOG,
      { label: 'Old', value: 'old', isDefault: false, status: 'deprecated' },
      { label: 'Off', value: 'off', isDefault: false, status: 'disabled' },
    ]
    const withCatalog = (models: ModelOption[], routers: any[] = []) =>
      mockAppInfoStore.fetchAdminLLMCatalog.mockResolvedValue({ models, routers })

    it('hides disabled models and routers, lists deprecated ones and counts only listed', async () => {
      withCatalog(DISABLED, [
        { value: 'off-router', label: 'Off router', status: 'disabled', tiers: {} },
      ])
      await renderSection()

      expect(screen.queryByRole('button', { name: /^off:/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^off-router:/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'old:on' })).toBeInTheDocument()
      expect(screen.getByText('5 of 5 models available')).toBeInTheDocument()
    })

    it('keeps reset disabled for a project on global settings while a model is disabled', async () => {
      withCatalog(DISABLED)
      await renderSection()

      expect(screen.getByRole('button', { name: 'Reset to global settings' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
    })

    it('lists a re-enabled model again', async () => {
      withCatalog(DISABLED.map((m) => (m.value === 'off' ? { ...m, status: 'enabled' } : m)))
      await renderSection()

      expect(screen.getByRole('button', { name: 'off:on' })).toBeInTheDocument()
    })

    it('keeps a hidden name of a stored explicit list when saving', async () => {
      withCatalog(DISABLED)
      mockSettingsStore.fetchSettings.mockResolvedValue({
        ...STORED,
        mode: 'allow_list',
        models: ['model-a', 'model-b', 'premium', 'router', 'old', 'off'],
      })
      await renderSection()
      fireEvent.click(screen.getByRole('button', { name: 'model-b:on' }))
      fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

      await waitFor(() => expect(mockSettingsStore.saveSettings).toHaveBeenCalled())
      expect(mockSettingsStore.saveSettings.mock.calls[0][1].models).toContain('off')
    })

    it('leaves the hidden model out when unticking from all models', async () => {
      withCatalog(DISABLED)
      await renderSection()
      fireEvent.click(screen.getByRole('button', { name: 'model-b:on' }))
      fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

      await waitFor(() => expect(mockSettingsStore.saveSettings).toHaveBeenCalled())
      const saved = mockSettingsStore.saveSettings.mock.calls[0][1]
      expect(saved.mode).toBe('allow_list')
      expect(saved.models).not.toContain('off')
      expect(saved.models).not.toContain('model-b')
    })

    it('keeps the hidden name and the explicit list when only the default changes and every visible model is ticked', async () => {
      withCatalog(DISABLED)
      mockSettingsStore.fetchSettings.mockResolvedValue({
        ...STORED,
        mode: 'allow_list',
        models: ['model-a', 'model-b', 'premium', 'router', 'old', 'off'],
      })
      const { container } = await renderSection()
      fireEvent.click(container.querySelector('#project-default-model')!)
      fireEvent.click(
        within(await screen.findByRole('listbox')).getByRole('option', { name: 'Model B' })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

      await waitFor(() => expect(mockSettingsStore.saveSettings).toHaveBeenCalled())
      const saved = mockSettingsStore.saveSettings.mock.calls[0][1]
      expect(saved.mode).toBe('allow_list')
      expect(saved.models).toContain('off')
      expect(saved.default_model).toBe('model-b')
    })

    it('stays an explicit list when only the default changes and a hidden model is not stored', async () => {
      withCatalog(DISABLED)
      mockSettingsStore.fetchSettings.mockResolvedValue({
        ...STORED,
        mode: 'allow_list',
        models: ['model-a', 'model-b', 'premium', 'router', 'old'],
      })
      const { container } = await renderSection()
      fireEvent.click(container.querySelector('#project-default-model')!)
      fireEvent.click(
        within(await screen.findByRole('listbox')).getByRole('option', { name: 'Model B' })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }))

      await waitFor(() => expect(mockSettingsStore.saveSettings).toHaveBeenCalled())
      expect(mockSettingsStore.saveSettings.mock.calls[0][1].mode).toBe('allow_list')
      expect(mockSettingsStore.resetSettings).not.toHaveBeenCalled()
    })

    it('blocks apply while the saved default is disabled', async () => {
      withCatalog(DISABLED)
      mockSettingsStore.fetchSettings.mockResolvedValue({ ...STORED, default_model: 'off' })
      await renderSection()

      expect(screen.getByText('Selected model is not available')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
    })
  })

  describe('leaving with unapplied changes', () => {
    const blockNavigationAfterChange = async () => {
      await renderSection()
      mockBlocker.state = 'blocked'
      fireEvent.click(screen.getByRole('button', { name: 'model-b:on' }))
      return screen.findByRole('dialog')
    }

    it('offers Cancel, Discard changes and Apply changes, and Cancel stays', async () => {
      const dialog = await blockNavigationAfterChange()

      expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
      expect(
        within(dialog)
          .getAllByRole('button')
          .map((button) => button.textContent)
      ).toEqual(['Cancel', 'Discard changes', 'Apply changes'])
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(mockBlocker.reset).toHaveBeenCalledTimes(1)
      expect(mockBlocker.proceed).not.toHaveBeenCalled()
    })

    it('discards the draft and continues on Discard changes', async () => {
      const dialog = await blockNavigationAfterChange()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Discard changes' }))

      expect(mockBlocker.proceed).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'model-b:on' })).toBeInTheDocument()
      expect(mockSettingsStore.saveSettings).not.toHaveBeenCalled()
    })

    it('saves and then continues on Apply changes', async () => {
      const dialog = await blockNavigationAfterChange()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Apply changes' }))

      await waitFor(() => expect(mockBlocker.proceed).toHaveBeenCalledTimes(1))
      expect(mockSettingsStore.saveSettings).toHaveBeenCalledWith(
        'team',
        expect.objectContaining({ mode: 'allow_list', default_model: 'model-a' })
      )
    })
  })

  it('shows an inline error when the settings cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockSettingsStore.fetchSettings.mockRejectedValue(new Error('403'))

    render(<ProjectModelsSection projectName="team" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to load project model settings.'
    )
  })
})
