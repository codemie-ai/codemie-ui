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
import { FC, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import EditSvg from '@/assets/icons/edit.svg?react'
import LightningSvg from '@/assets/icons/lightning.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import InfoWarning from '@/components/InfoWarning'
import { ButtonType, InfoWarningType } from '@/constants'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import DefaultModelsSelector from '@/pages/settings/administration/projectsManagement/components/DefaultModelsSelector'
import ModelConfigurationTable, {
  ModelSelectionState,
} from '@/pages/settings/administration/projectsManagement/components/ModelConfigurationTable'
import NavigationGuardPopup, {
  useNavigationGuard,
} from '@/pages/settings/administration/projectsManagement/components/NavigationGuardPopup'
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
} from './cohortModels'

const READ_ONLY_REASON = 'Click Edit to change the allowed models'
const NOT_READY = 'Available when the cohort is ready'
const CATALOG_NOT_READY = 'Available when the model list loads'
const EMPTY_SAVE = 'Select at least one model. An empty list cannot be saved.'

interface CohortModelsSectionProps {
  cohort: Cohort
}

// A predefined cohort has no status; only a Creating or Failed cohort cannot be edited.
const isEditable = (cohort: Cohort) => cohort.status !== 'Creating' && cohort.status !== 'Failed'

const getEditTitle = (canEdit: boolean, catalogReady: boolean) => {
  if (!canEdit) return NOT_READY
  return catalogReady ? undefined : CATALOG_NOT_READY
}

const differsFromStored = (selected: ReadonlySet<string>, stored: readonly string[]) =>
  selected.size !== stored.length || stored.some((name) => !selected.has(name))

const toggled = (current: ReadonlySet<string>, name: string, checked: boolean) => {
  const next = new Set(current)
  if (checked) next.add(name)
  else next.delete(name)
  return next
}

const CohortModelsSection: FC<CohortModelsSectionProps> = ({ cohort }) => {
  const { catalog, catalogLoading, catalogError } = useSnapshot(cohortsStore)
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Null until the admin picks a default, so the prefill follows the ticked models.
  const [chosenDefault, setChosenDefault] = useState<string | null>(null)
  const [initialDefault, setInitialDefault] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmingClear, setConfirmingClear] = useState(false)

  useEffect(() => {
    cohortsStore.loadModelCatalog()
  }, [])

  const models = catalog
  const stored = useMemo(() => toCatalogNames(cohort.models ?? [], models), [cohort, models])
  const savedDefault = useMemo(() => toCatalogDefault(cohort, models), [cohort, models])
  const checklist = useMemo(() => getCohortChecklist(models), [models])
  const listed = useMemo(() => new Set(checklist.map((model) => model.value)), [checklist])
  const selectedListed = [...selected].filter((name) => listed.has(name))
  const checkedNames = useMemo(
    () => (editing ? selected : new Set(stored)),
    [editing, selected, stored]
  )
  const defaultCandidates = useMemo(
    () => getCohortDefaultCandidates(models, checkedNames, savedDefault),
    [models, checkedNames, savedDefault]
  )
  const defaultModel = chosenDefault ?? getDraftDefault(cohort, models, selected)
  const { isValid: defaultIsValid, error: defaultError } = getDefaultModelStatus(
    defaultCandidates,
    defaultModel
  )
  const canEdit = isEditable(cohort)
  const hasModels = !!cohort.models?.length
  // The draft starts from the stored models in catalog names, so it needs the loaded catalog.
  const catalogReady = !catalogLoading && !catalogError
  const hasUnsavedChanges =
    editing && (defaultModel !== initialDefault || differsFromStored(selected, stored))
  const navigationGuard = useNavigationGuard(hasUnsavedChanges)
  const showDefaultError = editing && !!selectedListed.length
  const saveDisabled = busy || (!!selectedListed.length && !defaultIsValid)
  const editTitle = getEditTitle(canEdit, catalogReady)

  const startEdit = () => {
    const draft = new Set(stored)
    setSelected(draft)
    setChosenDefault(null)
    setInitialDefault(getDraftDefault(cohort, models, draft))
    setActionError(null)
    setEditing(true)
  }

  const cancelEdit = () => {
    setActionError(null)
    setEditing(false)
  }

  const handleSave = async () => {
    if (!selectedListed.length) {
      setActionError(EMPTY_SAVE)
      return false
    }
    setBusy(true)
    setActionError(null)
    try {
      await cohortsStore.setCohortModels(
        cohort.id,
        toSavedModels(selectedListed, stored, models),
        defaultModel
      )
      setEditing(false)
      return true
    } catch (e) {
      setActionError(cohortErrorMessage(e, 'Failed to save'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleClear = async () => {
    setConfirmingClear(false)
    setBusy(true)
    setActionError(null)
    try {
      await cohortsStore.clearCohortModels(cohort.id)
      setEditing(false)
    } catch (e) {
      setActionError(cohortErrorMessage(e, 'Failed to clear'))
    } finally {
      setBusy(false)
    }
  }

  const handleChange = (model: CohortModelOption, checked: boolean) => {
    if (actionError === EMPTY_SAVE) setActionError(null)
    setSelected((current) => toggled(current, model.value, checked))
  }

  const allowedCount = checklist.filter((model) => checkedNames.has(model.value)).length
  const countText =
    editing || hasModels
      ? `${allowedCount} of ${checklist.length} models allowed`
      : 'No restriction'

  return (
    <>
      {catalogError && (
        <TableLoadErrorBanner
          title="Failed to load models."
          detail={catalogError}
          onRetry={() => cohortsStore.loadModelCatalog()}
        />
      )}
      <div className="flex flex-col gap-4 pt-4 pb-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-baseline gap-4">
              <h2 className="text-base font-semibold text-text-primary">Model configuration</h2>
              <span className="text-xs text-text-quaternary">{countText}</span>
            </div>
            <p className="mt-1 text-sm text-text-quaternary">
              Choose which models members of this cohort may use and set the cohort default model.
              With no models assigned the cohort has no restriction. Routers marked{' '}
              <span className="text-text-tertiary">CLI only</span> are not offered in web chat and
              cannot be the default. A router works only when the models it calls are allowed too.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {editing ? (
              <>
                <Button variant={ButtonType.SECONDARY} onClick={cancelEdit} disabled={busy}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={saveDisabled} isLoading={busy}>
                  Save
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant={ButtonType.BASE}
                  onClick={() => setConfirmingClear(true)}
                  disabled={!canEdit || !hasModels || busy}
                  title={canEdit ? undefined : NOT_READY}
                >
                  Clear
                </Button>
                <Button onClick={startEdit} disabled={!canEdit || !catalogReady} title={editTitle}>
                  {hasModels ? (
                    <>
                      <EditSvg />
                      Edit
                    </>
                  ) : (
                    <>
                      <LightningSvg />
                      Assign models
                    </>
                  )}
                </Button>
              </>
            )}
          </div>
        </div>
        {actionError && (
          <div role="alert" className="text-xs text-failed-secondary">
            {actionError}
          </div>
        )}
        {(editing || hasModels) && (
          <DefaultModelsSelector
            label="Cohort default model"
            models={defaultCandidates}
            defaultModel={editing ? defaultModel : savedDefault ?? ''}
            onDefaultChange={setChosenDefault}
            defaultModelError={showDefaultError ? defaultError : undefined}
            disabled={!editing}
          />
        )}
        <ModelConfigurationTable
          models={checklist}
          getSelectionState={(model) =>
            checkedNames.has(model.value)
              ? ModelSelectionState.Checked
              : ModelSelectionState.Unchecked
          }
          getDisabledReason={() => (editing ? undefined : READ_ONLY_REASON)}
          onSelectionChange={handleChange}
          emptyMessage="No models are available."
          alwaysShowPremiumFilter
        />
      </div>
      <NavigationGuardPopup
        guard={navigationGuard}
        message="You have unapplied changes to model settings. Apply them before leaving?"
        onDiscard={cancelEdit}
        onApply={handleSave}
        applyDisabled={saveDisabled}
      />
      <ConfirmationModal
        visible={confirmingClear}
        onCancel={() => setConfirmingClear(false)}
        header="Clear models?"
        limitWidth
        message={`Clear the models assigned to "${cohort.name}"? Its members will no longer be limited by this cohort.`}
        confirmText="Clear"
        confirmButtonType={ButtonType.DELETE}
        onConfirm={handleClear}
      >
        <InfoWarning
          type={InfoWarningType.INFO}
          message="This action cannot be undone."
          className="mt-4"
        />
      </ConfirmationModal>
    </>
  )
}

export default CohortModelsSection
