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
import { FC, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Popup from '@/components/Popup'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import DefaultModelsSelector from '@/pages/settings/administration/projectsManagement/components/DefaultModelsSelector'
import ModelConfigurationTable, {
  ModelSelectionState,
} from '@/pages/settings/administration/projectsManagement/components/ModelConfigurationTable'
import { getDefaultModelStatus } from '@/pages/settings/administration/projectsManagement/components/projectModelConfiguration'
import { Cohort, CohortModelOption, cohortsStore } from '@/store/cohorts'

import { cohortErrorMessage } from '@/utils/cohortErrorMessage'
import {
  getCohortChecklist,
  getCohortDefaultCandidates,
  getDraftDefault,
  toCatalogDefault,
  toCatalogNames,
  toSavedModels,
} from '../cohortModels'

interface Props {
  cohort: Cohort
  onClose: () => void
  onSaved: () => void
}

const AssignCohortModelsPopup: FC<Props> = ({ cohort, onClose, onSaved }) => {
  const { catalog, catalogLoading, catalogError } = useSnapshot(cohortsStore)
  const models = catalog
  const stored = useMemo(() => toCatalogNames(cohort.models ?? [], models), [cohort.models, models])
  const savedDefault = useMemo(() => toCatalogDefault(cohort, models), [cohort, models])
  const [selected, setSelected] = useState<Set<string>>(() => new Set(stored))
  // Null until the admin picks a default, so the prefill follows the ticked models.
  const [chosenDefault, setChosenDefault] = useState<string | null>(null)
  const defaultModel = chosenDefault ?? getDraftDefault(cohort, models, selected)
  // The catalog may arrive after opening: pre-fill again until the admin changes something.
  const touchedRef = useRef(false)
  useEffect(() => {
    if (!touchedRef.current) setSelected(new Set(stored))
  }, [stored])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    cohortsStore.loadModelCatalog()
  }, [])

  const checklist = useMemo(() => getCohortChecklist(models), [models])
  const listed = useMemo(() => new Set(checklist.map((model) => model.value)), [checklist])
  const selectedListed = [...selected].filter((name) => listed.has(name))
  const defaultCandidates = useMemo(
    () => getCohortDefaultCandidates(models, selected, savedDefault),
    [models, selected, savedDefault]
  )
  const { isValid: defaultIsValid, error: defaultError } = getDefaultModelStatus(
    defaultCandidates,
    defaultModel
  )

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await cohortsStore.setCohortModels(
        cohort.id,
        toSavedModels(selectedListed, stored, models),
        defaultModel
      )
      onSaved()
    } catch (error) {
      setSaveError(cohortErrorMessage(error, 'Failed to save'))
    } finally {
      setSaving(false)
    }
  }

  const handleDefaultChange = (model: string) => {
    touchedRef.current = true
    setChosenDefault(model)
  }

  const handleChange = (model: CohortModelOption, checked: boolean) => {
    touchedRef.current = true
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(model.value)
      else next.delete(model.value)
      return next
    })
  }

  return (
    <Popup
      visible
      isFullWidth
      header={`Assign models — ${cohort.name}`}
      onHide={onClose}
      onSubmit={handleSave}
      submitText="Save"
      // Saving needs the loaded catalog to keep the stored models it does not list.
      submitDisabled={!selectedListed.length || catalogLoading || !!catalogError || !defaultIsValid}
      busy={saving}
      bodyClassName="max-h-[calc(90vh-200px)] overflow-y-auto"
    >
      {catalogError && (
        <TableLoadErrorBanner
          title="Failed to load models."
          detail={catalogError}
          onRetry={() => cohortsStore.loadModelCatalog()}
        />
      )}
      {saveError && (
        <div role="alert" className="mb-3 text-xs text-failed-secondary">
          {saveError}
        </div>
      )}
      <div className="mb-4">
        <DefaultModelsSelector
          label="Cohort default model"
          models={defaultCandidates}
          defaultModel={defaultModel}
          onDefaultChange={handleDefaultChange}
          defaultModelError={selectedListed.length ? defaultError : undefined}
        />
      </div>
      <ModelConfigurationTable
        models={checklist}
        getSelectionState={(model) =>
          selected.has(model.value) ? ModelSelectionState.Checked : ModelSelectionState.Unchecked
        }
        onSelectionChange={handleChange}
        emptyMessage="No models are available."
        alwaysShowPremiumFilter
      />
    </Popup>
  )
}

export default AssignCohortModelsPopup
