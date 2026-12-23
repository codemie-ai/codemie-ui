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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Cohort, CohortModelOption, cohortsStore } from '@/store/cohorts'
import {
  findSelectOption,
  getSelect,
  getSelectedDropdownValue,
  openSelectDropdown,
} from '@/tests/component-interactions'
import { getCohortDefaultCandidates, toCatalogNames, toSavedModels } from '../cohortModels'
import AssignCohortModelsPopup from '../components/AssignCohortModelsPopup'

vi.mock('@/components/Popup', () => ({
  default: ({ header, children, onSubmit, submitText, submitDisabled, onHide }: any) => (
    <div>
      <h2>{header}</h2>
      {children}
      <button type="button" onClick={onHide}>
        Cancel
      </button>
      <button type="button" disabled={submitDisabled} onClick={onSubmit}>
        {submitText}
      </button>
    </div>
  ),
}))

vi.mock(
  '@/pages/settings/administration/projectsManagement/components/ModelConfigurationTable',
  () => ({
    ModelSelectionState: { Checked: 'checked', Unchecked: 'unchecked', Mixed: 'mixed' },
    default: ({ models, getSelectionState, onSelectionChange }: any) => (
      <div>
        {models.map((m: any) => (
          <label key={m.value}>
            <input
              type="checkbox"
              aria-label={m.value}
              checked={getSelectionState(m) === 'checked'}
              onChange={(e) => onSelectionChange(m, e.target.checked)}
            />
          </label>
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

const cohort: Cohort = {
  id: 'c1',
  name: 'Custom A',
  type: 'custom',
  attributes: {},
  member_count: 3,
  models: ['gpt-4', 'old-hidden'],
  default_model: 'gpt-4',
  status: 'Ready',
  failure_reason: null,
}

describe('toSavedModels', () => {
  it('keeps selected plus stored models the checklist does not list, each once', () => {
    const catalog = [model('a'), model('b'), model('hid', 'disabled')]
    // 'b' is listed and unticked, so it goes; 'off' is disabled on the platform (not in the catalog).
    expect(toSavedModels(['a', 'hid'], ['hid', 'b', 'off'], catalog)).toEqual(['a', 'hid', 'off'])
  })
})

describe('toCatalogNames', () => {
  it('maps stored deployment names to catalog names and keeps unknown names', () => {
    const catalog = [{ ...model('gpt-4'), deploymentName: 'codemie-gpt-4-2025' }, model('claude')]
    expect(toCatalogNames(['codemie-gpt-4-2025', 'claude', 'gone'], catalog)).toEqual([
      'gpt-4',
      'claude',
      'gone',
    ])
  })
})

describe('getCohortDefaultCandidates', () => {
  const catalog: CohortModelOption[] = [
    model('gpt-4'),
    model('claude'),
    { ...model('image'), supportsImageGeneration: true, forbiddenForWeb: true },
    { ...model('web-image'), supportsImageGeneration: true },
    { ...model('cli'), cliOnly: true },
    model('old', 'deprecated'),
    { ...model('sy'), isRouter: true },
    { ...model('auto'), isRouter: true },
  ]
  const names = (models: CohortModelOption[]) => models.map((m) => m.value)
  const all = new Set(catalog.map((m) => m.value))

  it('offers every selected model and router available on the web', () => {
    expect(names(getCohortDefaultCandidates(catalog, all))).toEqual([
      'gpt-4',
      'claude',
      'web-image',
      'sy',
      'auto',
    ])
  })

  it('offers a selected router whatever models it calls', () => {
    expect(names(getCohortDefaultCandidates(catalog, new Set(['gpt-4', 'sy'])))).toEqual([
      'gpt-4',
      'sy',
    ])
  })

  it('keeps a deprecated model only while it is the saved default', () => {
    expect(names(getCohortDefaultCandidates(catalog, all, 'old'))).toEqual([
      'gpt-4',
      'claude',
      'web-image',
      'old',
      'sy',
      'auto',
    ])
  })
})

describe('AssignCohortModelsPopup', () => {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  let setSpy: ReturnType<typeof vi.spyOn>
  let loadSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.catalog = [model('gpt-4'), model('claude'), model('old-hidden', 'disabled')]
    cohortsStore.catalogLoading = false
    cohortsStore.catalogError = null
    setSpy = vi.spyOn(cohortsStore, 'setCohortModels').mockResolvedValue(undefined)
    loadSpy = vi.spyOn(cohortsStore, 'loadModelCatalog').mockResolvedValue(undefined)
  })

  const renderPopup = (c: Cohort = cohort) =>
    render(<AssignCohortModelsPopup cohort={c} onClose={onClose} onSaved={onSaved} />)

  it('pre-fills the cohort models and hides platform-disabled ones', () => {
    renderPopup()
    expect(screen.getByLabelText('gpt-4')).toBeChecked()
    expect(screen.getByLabelText('claude')).not.toBeChecked()
    expect(screen.queryByLabelText('old-hidden')).not.toBeInTheDocument()
    expect(loadSpy).toHaveBeenCalled()
  })

  it('pre-fills models the backend returns by deployment name', () => {
    cohortsStore.catalog = [
      { ...model('gpt-4'), deploymentName: 'codemie-gpt-4-2025' },
      model('claude'),
    ]
    renderPopup({ ...cohort, models: ['codemie-gpt-4-2025'] })
    expect(screen.getByLabelText('gpt-4')).toBeChecked()
    expect(screen.getByLabelText('claude')).not.toBeChecked()
  })

  it('disables Save when nothing is selected', () => {
    renderPopup({ ...cohort, models: null, default_model: null })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('gpt-4'))
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('prefills the first ticked model as the default and saves it', async () => {
    renderPopup({ ...cohort, models: null, default_model: null })
    fireEvent.click(screen.getByLabelText('claude'))

    expect(screen.queryByText('Selected model is not available')).not.toBeInTheDocument()
    expect(await getSelectedDropdownValue('Cohort default model')).toBe('claude')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(setSpy).toHaveBeenCalledWith('c1', ['claude'], 'claude')
  })

  it('saves a ticked router as the default while the models it calls are not ticked', async () => {
    cohortsStore.catalog = [model('gpt-4'), model('claude'), { ...model('auto'), isRouter: true }]
    renderPopup({ ...cohort, models: null, default_model: null })
    fireEvent.click(screen.getByLabelText('auto'))
    const user = userEvent.setup()
    await openSelectDropdown(await getSelect('Cohort default model'), user)
    await user.click(await findSelectOption('auto'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(setSpy).toHaveBeenCalledWith('c1', ['auto'], 'auto')
  })

  it('says no ticked model can be the default when only a CLI-only router is ticked', () => {
    cohortsStore.catalog = [
      { ...model('gpt-4'), isDefault: true },
      { ...model('cli'), cliOnly: true, isRouter: true },
    ]
    renderPopup({ ...cohort, models: null, default_model: null })
    fireEvent.click(screen.getByLabelText('cli'))

    expect(
      screen.getByText(
        'Select at least one model available on the web — CLI-only routers cannot be the default'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('disables Save until the model catalog loads', () => {
    cohortsStore.catalogLoading = true
    renderPopup()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('keeps a hidden stored model in the PUT body and reports success', async () => {
    renderPopup()
    fireEvent.click(screen.getByLabelText('claude'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(setSpy).toHaveBeenCalledWith('c1', ['gpt-4', 'claude', 'old-hidden'], 'gpt-4')
  })

  it('shows the backend message and keeps the selection when saving fails', async () => {
    setSpy.mockRejectedValue(new Error('Model not allowed'))
    renderPopup()
    fireEvent.click(screen.getByLabelText('claude'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Model not allowed')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByLabelText('claude')).toBeChecked()
  })

  it('shows the parsed backend message from an API Response rejection', async () => {
    setSpy.mockRejectedValue({ parsedError: { message: 'Backend says no' } })
    renderPopup()
    fireEvent.click(screen.getByLabelText('claude'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Backend says no')).toBeInTheDocument()
  })

  it('shows the load banner with Retry when the catalog fails', () => {
    cohortsStore.catalogError = 'catalog down'
    renderPopup()
    expect(screen.getByRole('alert')).toHaveTextContent('catalog down')
    loadSpy.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    expect(loadSpy).toHaveBeenCalled()
  })
})
