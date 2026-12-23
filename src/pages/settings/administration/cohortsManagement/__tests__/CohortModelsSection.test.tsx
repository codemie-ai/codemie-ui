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
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { COHORTS_MANAGEMENT_MODELS, COHORTS_PATH } from '@/constants/routes'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Cohort, CohortModelOption, cohortsStore } from '@/store/cohorts'
import {
  findSelectOption,
  getSelect,
  getSelectedDropdownValue,
  openSelectDropdown,
} from '@/tests/component-interactions'
import api from '@/utils/api'

import CohortDetailsPage from '../CohortDetailsPage'
import { toSavedModels } from '../cohortModels'
import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

vi.unmock('valtio')

vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))
vi.mock(
  '@/pages/settings/administration/projectsManagement/components/ModelConfigurationTable',
  () => ({
    ModelSelectionState: { Checked: 'checked', Unchecked: 'unchecked', Mixed: 'mixed' },
    default: ({ models, getSelectionState, onSelectionChange, getDisabledReason }: any) => (
      <div>
        {models.map((m: any) => (
          <input
            key={m.value}
            type="checkbox"
            aria-label={m.value}
            disabled={!!getDisabledReason?.(m)}
            checked={getSelectionState(m) === 'checked'}
            onChange={(e) => onSelectionChange(m, e.target.checked)}
          />
        ))}
      </div>
    ),
  })
)

const model = (value: string, status?: CohortModelOption['status']): CohortModelOption => ({
  value,
  label: value,
  isDefault: false,
  status,
})

const cohort = (overrides: Partial<Cohort> = {}): Cohort => ({
  id: 'c1',
  name: 'Custom A',
  type: 'custom',
  attributes: {},
  member_count: 3,
  models: ['gpt-4', 'old-hidden'],
  default_model: 'gpt-4',
  status: 'Ready',
  failure_reason: null,
  ...overrides,
})

const DEFAULT_SELECT = 'Cohort default model'

const defaultOptions = async () => {
  await openSelectDropdown(await getSelect(DEFAULT_SELECT))
  return Array.from(document.querySelectorAll('.p-dropdown-panel .p-dropdown-item')).map(
    (item) => item.textContent
  )
}

// The panel's closing transition never ends in jsdom, so the choice is made without waiting for it.
const chooseDefault = async (name: string) => {
  const user = userEvent.setup()
  if (!document.querySelector('.p-dropdown-panel')) {
    await openSelectDropdown(await getSelect(DEFAULT_SELECT), user)
  }
  await user.click(await findSelectOption(name))
}

const MODELS_PATH = `${COHORTS_PATH}/c1/models`

const renderPage = () => {
  const router = createMemoryRouter(
    [
      { path: MODELS_PATH, element: <CohortDetailsPage /> },
      { path: COHORTS_PATH, element: <div>Cohorts list</div> },
    ],
    { initialEntries: [MODELS_PATH] }
  )
  onTestFinished(() => router.dispose())
  render(<RouterProvider router={router} />)
  return router
}

const leavePage = async (router: ReturnType<typeof renderPage>) => {
  await act(async () => {
    await router.navigate(COHORTS_PATH)
  })
}

const unsavedChangesDialog = async () => {
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
  return dialog
}

const editAndTickClaude = async () => {
  const router = renderPage()
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.click(screen.getByLabelText('claude'))
  return router
}

describe('CohortDetailsPage, Models tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
    vi.mocked(useVueRouter).mockReturnValue({
      ...mockRouterState,
      name: COHORTS_MANAGEMENT_MODELS,
      params: { cohortId: 'c1' },
    } as never)
    cohortsStore.catalog = [model('gpt-4'), model('claude'), model('old-hidden', 'disabled')]
    cohortsStore.catalogLoading = false
    cohortsStore.catalogError = null
    vi.spyOn(cohortsStore, 'loadModelCatalog').mockResolvedValue(undefined)
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort())
    // The store actions run for real (they update the open cohort); only the HTTP calls are faked.
    vi.spyOn(api, 'put').mockImplementation(async (_url, body) => Response.json(body))
    vi.spyOn(api, 'delete').mockResolvedValue(new Response())
    vi.spyOn(cohortsStore, 'setCohortModels')
    vi.spyOn(cohortsStore, 'clearCohortModels')
  })

  it('shows the assigned models, read-only until Edit', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Model configuration' })
    ).toBeInTheDocument()
    expect(screen.getByText('1 of 2 models allowed')).toBeInTheDocument()
    expect(
      screen.getByText(/Choose which models members of this cohort may use/)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/are not offered in web chat and cannot be the default/)
    ).toBeInTheDocument()
    expect(screen.getByLabelText('gpt-4')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByLabelText('claude')).toBeEnabled()
    expect(screen.getByLabelText('gpt-4')).toBeChecked()
  })

  it('shows the saved default in a selector that is disabled until Edit', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Edit' })

    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('gpt-4')
    expect(await getSelect(DEFAULT_SELECT)).toHaveClass('p-disabled')

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await getSelect(DEFAULT_SELECT)).not.toHaveClass('p-disabled')
    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('gpt-4')
  })

  it('shows no default selector for a cohort with no models until models are assigned', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ models: null, default_model: null })
    )
    renderPage()
    const assign = await screen.findByRole('button', { name: 'Assign models' })
    expect(screen.queryByText(DEFAULT_SELECT)).not.toBeInTheDocument()

    fireEvent.click(assign)
    expect(await getSelect(DEFAULT_SELECT)).not.toHaveClass('p-disabled')
  })

  it('checks models the backend returns by deployment name', async () => {
    cohortsStore.catalog = [
      { ...model('gpt-4'), deploymentName: 'codemie-gpt-4-2025' },
      model('claude'),
    ]
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ models: ['codemie-gpt-4-2025'] })
    )
    renderPage()

    expect(await screen.findByText('1 of 2 models allowed')).toBeInTheDocument()
    expect(screen.getByLabelText('gpt-4')).toBeChecked()
  })

  it('shows No restriction and Assign models when the cohort has no models', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ models: null }))
    renderPage()

    expect(await screen.findByText('No restriction')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Assign models' })).toBeEnabled()
  })

  it('lets a predefined cohort, which has no status, be edited', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ type: 'predefined', status: null })
    )
    renderPage()

    expect(await screen.findByRole('button', { name: 'Edit' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()
  })

  it('keeps Edit off until the model catalog loads, so the draft starts from catalog names', async () => {
    cohortsStore.catalogLoading = true
    renderPage()

    const edit = await screen.findByRole('button', { name: 'Edit' })
    expect(edit).toBeDisabled()
    expect(edit).toHaveAttribute('title', 'Available when the model list loads')
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()

    act(() => {
      cohortsStore.catalogLoading = false
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled())
  })

  it('keeps Edit off when the model catalog failed to load', async () => {
    cohortsStore.catalogError = 'catalog down'
    renderPage()
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeDisabled()
  })

  it('treats an empty models list as No restriction', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ models: [] }))
    renderPage()

    expect(await screen.findByText('No restriction')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
  })

  it('reloads the cohort when a watched cohort settles', async () => {
    const getCohort = vi
      .spyOn(cohortsStore, 'getCohort')
      .mockResolvedValue(cohort({ status: 'Creating' }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeDisabled()

    const onSettled = vi.mocked(useCohortStatusWatch).mock.calls.at(-1)![0]
    expect(onSettled).toEqual(expect.any(Function))
    getCohort.mockResolvedValue(cohort())
    await act(async () => {
      onSettled!()
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled())
  })

  it('lists routers first and offers every ticked model and router available on the web as the default', async () => {
    cohortsStore.catalog = [
      model('gpt-4'),
      model('claude'),
      { ...model('image'), supportsImageGeneration: true, forbiddenForWeb: true },
      { ...model('cli'), cliOnly: true },
      { ...model('sy'), isRouter: true },
    ]
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ models: ['gpt-4', 'image', 'cli', 'sy'] })
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))

    expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-label', 'sy')
    expect(await defaultOptions()).toEqual(['gpt-4', 'sy'])
  })

  it('offers a ticked web router from the loaded catalog as the default', async () => {
    vi.mocked(cohortsStore.loadModelCatalog).mockRestore()
    vi.spyOn(api, 'get').mockImplementation(async () =>
      Response.json([
        { base_name: 'gpt-4', label: 'GPT-4' },
        { base_name: 'claude', label: 'Claude' },
        { base_name: 'auto', label: 'Auto', is_router: true, router_type: 'litellm_auto' },
      ])
    )
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ models: ['gpt-4', 'auto'] }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))

    expect(await defaultOptions()).toEqual(['GPT-4', 'Auto'])
  })

  it('saves the chosen default with the models', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByLabelText('claude'))
    await chooseDefault('claude')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(cohortsStore.setCohortModels).toHaveBeenCalledWith(
      'c1',
      ['gpt-4', 'claude', 'old-hidden'],
      'claude'
    )
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('claude')
    expect(await getSelect(DEFAULT_SELECT)).toHaveClass('p-disabled')
  })

  it('prefills the first ticked model when none is saved, and the platform default once it is ticked', async () => {
    cohortsStore.catalog = [model('gpt-4'), { ...model('claude'), isDefault: true }]
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ models: ['gpt-4'], default_model: null })
    )
    renderPage()
    const edit = await screen.findByRole('button', { name: 'Edit' })
    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('Select a model')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(edit)

    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('gpt-4')
    expect(screen.queryByText('Selected model is not available')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    fireEvent.click(screen.getByLabelText('claude'))
    expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('claude')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(cohortsStore.setCohortModels).toHaveBeenCalledWith('c1', ['gpt-4', 'claude'], 'claude')
  })

  describe('leaving with unsaved changes', () => {
    it('leaves without asking while nothing differs from the saved models', async () => {
      const router = renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
      fireEvent.click(screen.getByLabelText('claude'))
      fireEvent.click(screen.getByLabelText('claude'))
      await leavePage(router)

      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
    })

    it('asks before leaving after only the default changed', async () => {
      vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ models: ['gpt-4', 'claude'] }))
      const router = renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
      await chooseDefault('claude')
      await leavePage(router)

      await unsavedChangesDialog()
    })

    it('offers Cancel, Discard changes and Apply changes, and Cancel stays on the tab', async () => {
      const router = await editAndTickClaude()
      await leavePage(router)

      const dialog = await unsavedChangesDialog()
      expect(
        within(dialog)
          .getAllByRole('button')
          .map((button) => button.textContent)
      ).toEqual(['Cancel', 'Discard changes', 'Apply changes'])
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

      expect(router.state.location.pathname).toBe(MODELS_PATH)
      expect(screen.getByLabelText('claude')).toBeChecked()
      expect(screen.queryByText('Cohorts list')).not.toBeInTheDocument()
    })

    it('leaves without saving on Discard changes', async () => {
      const router = await editAndTickClaude()
      await leavePage(router)
      fireEvent.click(
        within(await unsavedChangesDialog()).getByRole('button', { name: 'Discard changes' })
      )

      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
      expect(cohortsStore.setCohortModels).not.toHaveBeenCalled()
    })

    it('saves and then leaves on Apply changes', async () => {
      const router = await editAndTickClaude()
      await leavePage(router)
      await act(async () => {
        fireEvent.click(
          within(await unsavedChangesDialog()).getByRole('button', { name: 'Apply changes' })
        )
      })

      expect(cohortsStore.setCohortModels).toHaveBeenCalledWith(
        'c1',
        ['gpt-4', 'claude', 'old-hidden'],
        'gpt-4'
      )
      expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
    })

    it('stays on the tab with the backend message when Apply changes fails', async () => {
      vi.spyOn(cohortsStore, 'setCohortModels').mockRejectedValueOnce({
        parsedError: { message: 'Model not allowed' },
      })
      const router = await editAndTickClaude()
      await leavePage(router)
      await act(async () => {
        fireEvent.click(
          within(await unsavedChangesDialog()).getByRole('button', { name: 'Apply changes' })
        )
      })

      expect(await screen.findByText('Model not allowed')).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(MODELS_PATH)
      expect(screen.queryByText('Cohorts list')).not.toBeInTheDocument()
    })

    it('stays on the tab with the Save validation when Apply changes has no model to save', async () => {
      const router = renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
      fireEvent.click(screen.getByLabelText('gpt-4'))
      await leavePage(router)
      await act(async () => {
        fireEvent.click(
          within(await unsavedChangesDialog()).getByRole('button', { name: 'Apply changes' })
        )
      })

      expect(
        screen.getByText('Select at least one model. An empty list cannot be saved.')
      ).toBeInTheDocument()
      expect(cohortsStore.setCohortModels).not.toHaveBeenCalled()
      expect(router.state.location.pathname).toBe(MODELS_PATH)
    })
  })

  describe('default for a cohort with no models', () => {
    beforeEach(() => {
      cohortsStore.catalog = [
        { ...model('gpt-4'), isDefault: true },
        model('claude'),
        { ...model('cli'), cliOnly: true, isRouter: true },
      ]
      vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
        cohort({ models: null, default_model: null })
      )
    })

    it('prefills the one ticked web model while the platform default is not ticked', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Assign models' }))
      fireEvent.click(screen.getByLabelText('claude'))

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
      expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('claude')
      expect(await defaultOptions()).toEqual(['claude'])
    })

    it('keeps the default the admin picked when more models are ticked', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Assign models' }))
      fireEvent.click(screen.getByLabelText('claude'))
      fireEvent.click(screen.getByLabelText('gpt-4'))
      expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('gpt-4')
      await chooseDefault('claude')
      const gpt4 = screen.getByRole('checkbox', { name: 'gpt-4' })
      fireEvent.click(gpt4)
      fireEvent.click(gpt4)

      expect(await getSelectedDropdownValue(DEFAULT_SELECT)).toBe('claude')
    })

    it('says no ticked model can be the default when only a CLI-only router is ticked', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Assign models' }))
      fireEvent.click(screen.getByLabelText('cli'))

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Select at least one model available on the web — CLI-only routers cannot be the default'
      )
    })
  })

  it('shows the default error as soon as Edit opens saved models that cannot hold the default', async () => {
    cohortsStore.catalog = [
      { ...model('gpt-4'), cliOnly: true },
      { ...model('claude'), cliOnly: true },
    ]
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ models: ['gpt-4', 'claude'] }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Select at least one model available on the web — CLI-only routers cannot be the default'
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('blocks Save with no model selected', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByLabelText('gpt-4'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Select at least one model. An empty list cannot be saved.'
    )
    expect(cohortsStore.setCohortModels).not.toHaveBeenCalled()
  })

  it('saves selected models plus hidden stored ones', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByLabelText('claude'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(cohortsStore.setCohortModels).toHaveBeenCalledWith(
      'c1',
      toSavedModels(['gpt-4', 'claude'], ['gpt-4', 'old-hidden'], cohortsStore.catalog),
      'gpt-4'
    )
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('2 of 2 models allowed')).toBeInTheDocument()
  })

  it('keeps the models until the admin confirms Clear', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Clear' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(/Clear the models assigned to "Custom A"\?/)
    ).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(cohortsStore.clearCohortModels).not.toHaveBeenCalled()
    expect(screen.getByText('1 of 2 models allowed')).toBeInTheDocument()
  })

  it('clears the models after the confirmation and shows No restriction', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Clear' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }))

    await waitFor(() => expect(cohortsStore.clearCohortModels).toHaveBeenCalledWith('c1'))
    expect(await screen.findByText('No restriction')).toBeInTheDocument()
  })

  it('keeps the previous models and shows the backend message on save failure', async () => {
    vi.spyOn(cohortsStore, 'setCohortModels').mockRejectedValueOnce({
      parsedError: { message: 'Model not allowed' },
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByLabelText('claude'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(await screen.findByText('Model not allowed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('1 of 2 models allowed')).toBeInTheDocument()
  })

  it('is read-only for a cohort that is not Ready', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort({ status: 'Creating' }))
    renderPage()

    const edit = await screen.findByRole('button', { name: 'Edit' })
    expect(edit).toBeDisabled()
    expect(edit).toHaveAttribute('title', 'Available when the cohort is ready')
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
  })
})
