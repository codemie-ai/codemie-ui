// Copyright 2026 EPAM Systems, Inc. ("EPAM")
// Licensed under the Apache License, Version 2.0

import { FC, useCallback, useEffect, useMemo, useState } from 'react'
import { useBlocker } from 'react-router'

import Button from '@/components/Button'
import Popup from '@/components/Popup'
import Spinner from '@/components/Spinner'
import { ButtonType } from '@/constants'
import { appInfoStore } from '@/store/appInfo'
import { projectModelSettingsStore } from '@/store/projectModelSettings'
import { ModelOption } from '@/types/entity/configuration'
import {
  DEFAULT_PROJECT_MODEL_SETTINGS,
  ProjectModelSettings,
} from '@/types/entity/projectModelSettings'
import toaster from '@/utils/toaster'

import DefaultModelsSelector from './components/DefaultModelsSelector'
import ModelConfigurationTable, { ModelSelectionState } from './components/ModelConfigurationTable'
import ModelSettingsActions from './components/ModelSettingsActions'
import {
  getChecklistModels,
  getDefaultModelCandidates,
  getDefaultModelStatus,
  getHiddenModelNames,
  isModelAvailable,
  isPlatformEnabled,
  ProjectModelSetting,
  restrictsHiddenModels,
  routersFirst,
  selectionToSettings,
  settingsToSelection,
} from './components/projectModelConfiguration'
import { useProjectModelCatalog } from './hooks/useProjectModelCatalog'

interface Props {
  projectName: string
}

interface DraftState {
  selection: Record<string, ProjectModelSetting>
  defaultModel: string
}

const toDraft = (
  settings: ProjectModelSettings,
  models: readonly ModelOption[],
  globalDefault: string
): DraftState => ({
  selection: settingsToSelection(settings, models),
  defaultModel: settings.default_model ?? globalDefault,
})

const isSameDraft = (a: DraftState, b: DraftState) =>
  a.defaultModel === b.defaultModel &&
  Object.keys({ ...a.selection, ...b.selection }).every(
    (model) => a.selection[model] === b.selection[model]
  )

const ProjectModelsSection: FC<Props> = ({ projectName }) => {
  const [catalog, setCatalog] = useState<ModelOption[]>([])
  const [savedSettings, setSavedSettings] = useState<ProjectModelSettings | null>(null)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [initialDraft, setInitialDraft] = useState<DraftState | null>(null)
  const [saving, setSaving] = useState(false)
  const [resetRequested, setResetRequested] = useState(false)
  const [navigationDialogVisible, setNavigationDialogVisible] = useState(false)

  // CLI-only routers can be allowed, but web chat starts on the default, so it must be a web model.
  const defaultModelCandidates = useMemo(() => getDefaultModelCandidates(catalog), [catalog])
  const checklistModels = useMemo(() => routersFirst(getChecklistModels(catalog)), [catalog])
  const hiddenModels = useMemo(() => getHiddenModelNames(catalog), [catalog])
  const globalDefaultModel = useMemo(
    () =>
      defaultModelCandidates.find((model) => isPlatformEnabled(model) && model.isDefault)?.value ??
      defaultModelCandidates.find(isPlatformEnabled)?.value ??
      '',
    [defaultModelCandidates]
  )

  const loadProjectModels = useCallback(async () => {
    appInfoStore.invalidateProjectLLMModels(projectName)
  }, [projectName])

  // Web models plus CLI-only routers: a project's selection also decides what CodeMie CLI and the
  // apps it connects (e.g. Claude Desktop) offer. This screen edits the selection, so the premium
  // setting is not applied to it.
  const { data: projectCatalog, error: catalogError } = useProjectModelCatalog(projectName, {
    includeRouters: true,
    hidePremium: false,
  })
  const loadError = !!catalogError

  useEffect(() => {
    appInfoStore.getProjectLLMModels(projectName)
  }, [projectName])

  useEffect(() => {
    if (catalogError) console.error('Failed to load project model settings:', catalogError)
  }, [catalogError])

  useEffect(() => {
    if (!projectCatalog) return
    const { catalog: platformCatalog, settings } = projectCatalog
    const configurable = getDefaultModelCandidates(platformCatalog).filter(isPlatformEnabled)
    const globalDefault =
      configurable.find((model) => model.isDefault)?.value ?? configurable[0]?.value ?? ''
    // Built from the checklist rows, like every later draft, so disabled models share one key set.
    const nextDraft = toDraft(settings, getChecklistModels(platformCatalog), globalDefault)
    setCatalog(platformCatalog)
    setSavedSettings(settings)
    setDraft(nextDraft)
    setInitialDraft(nextDraft)
    setResetRequested(false)
  }, [projectCatalog])

  const hasHiddenConfiguredModels =
    !!draft &&
    !!savedSettings &&
    ((savedSettings.mode === 'allow_list' &&
      savedSettings.models.some((model) => !(model in draft.selection))) ||
      restrictsHiddenModels(savedSettings, hiddenModels))
  const hasChanges =
    !!draft &&
    !!initialDraft &&
    (!isSameDraft(draft, initialDraft) || (resetRequested && hasHiddenConfiguredModels))
  const defaultsDraft = useMemo(
    () => toDraft(DEFAULT_PROJECT_MODEL_SETTINGS, checklistModels, globalDefaultModel),
    [globalDefaultModel, checklistModels]
  )
  const isAtDefaults =
    !!draft && isSameDraft(draft, defaultsDraft) && (!hasHiddenConfiguredModels || resetRequested)
  const availableModels = draft
    ? defaultModelCandidates.filter(
        (model) =>
          isModelAvailable(model, draft.selection, false) &&
          (isPlatformEnabled(model) ||
            (model.status === 'deprecated' && model.value === savedSettings?.default_model))
      )
    : []
  const checklistAvailableCount = draft
    ? checklistModels.filter((model) => isModelAvailable(model, draft.selection, false)).length
    : 0
  const { isValid: defaultIsValid, error } = getDefaultModelStatus(
    availableModels,
    draft?.defaultModel
  )
  const defaultModelError = draft ? error : undefined

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasChanges &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search ||
        currentLocation.hash !== nextLocation.hash)
  )

  useEffect(() => {
    if (blocker.state === 'blocked') setNavigationDialogVisible(true)
  }, [blocker.state])

  useEffect(() => {
    if (!hasChanges) return () => undefined

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasChanges])

  const updateDraft = (patch: Partial<DraftState>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current))

  const setModelEnabled = (model: ModelOption, enabled: boolean) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            selection: { ...current.selection, [model.value]: enabled ? 'enabled' : 'disabled' },
          }
        : current
    )

  const resetToDefaults = () => {
    setDraft(defaultsDraft)
    setResetRequested(true)
  }

  const applySaved = (saved: ProjectModelSettings) => {
    const savedDraft = toDraft(saved, checklistModels, globalDefaultModel)
    setSavedSettings(saved)
    setResetRequested(false)
    setDraft(savedDraft)
    setInitialDraft(savedDraft)
  }

  const persistDraft = async (targetDraft: DraftState) => {
    if (!savedSettings) return false

    const storesHiddenModels =
      savedSettings.mode === 'allow_list' &&
      hiddenModels.some((name) => savedSettings.models.includes(name))
    const allEnabled =
      Object.values(targetDraft.selection).every((value) => value === 'enabled') &&
      !restrictsHiddenModels(savedSettings, hiddenModels) &&
      !storesHiddenModels

    setSaving(true)
    try {
      const saved = await projectModelSettingsStore.saveSettings(projectName, {
        ...selectionToSettings(
          savedSettings,
          targetDraft.selection,
          allEnabled ? 'enable' : 'disable',
          hiddenModels
        ),
        default_model: targetDraft.defaultModel,
      })
      applySaved(saved)
      await loadProjectModels()
      toaster.success('Model settings updated')
      return true
    } finally {
      setSaving(false)
    }
  }

  const persistReset = async () => {
    setSaving(true)
    try {
      const saved = await projectModelSettingsStore.resetSettings(projectName)
      applySaved(saved)
      await loadProjectModels()
      toaster.success('Model settings updated')
      return true
    } finally {
      setSaving(false)
    }
  }

  const saveChanges = async () => {
    if (!draft || !hasChanges || !defaultIsValid) return false

    // Only an explicit reset may remove permissions for currently hidden platform models.
    if (isSameDraft(draft, defaultsDraft) && (!hasHiddenConfiguredModels || resetRequested)) {
      return persistReset()
    }
    return persistDraft(draft)
  }

  const cancelNavigation = () => {
    setNavigationDialogVisible(false)
    blocker.reset?.()
  }

  const discardChangesAndNavigate = () => {
    setDraft(initialDraft)
    setResetRequested(false)
    setNavigationDialogVisible(false)
    blocker.proceed?.()
  }

  const applyChangesAndNavigate = async () => {
    if (await saveChanges()) {
      setNavigationDialogVisible(false)
      blocker.proceed?.()
    }
  }

  if (loadError) {
    return (
      <p className="pt-6 text-sm text-text-error" role="alert">
        Unable to load project model settings.
      </p>
    )
  }

  if (!draft) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 pt-5 pb-8">
      <section>
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-baseline gap-4">
              <h2 className="text-base font-semibold text-text-primary">Model configuration</h2>
              <span className="text-xs text-text-quaternary">
                {checklistAvailableCount} of {checklistModels.length} models available
              </span>
            </div>
            <p className="mt-1 text-sm text-text-quaternary">
              Choose which models are available in this project and set the default model. The
              selection applies to chats, assistants and workflows of the project, and to CodeMie
              CLI. Routers marked <span className="text-text-tertiary">CLI only</span> are not
              offered in web chat and cannot be the default.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ModelSettingsActions
              resetLabel="Reset to global settings"
              onReset={resetToDefaults}
              resetDisabled={isAtDefaults}
              onApply={saveChanges}
              applyDisabled={!hasChanges}
              defaultIsValid={defaultIsValid}
              busy={saving}
            />
          </div>
        </div>
      </section>

      <DefaultModelsSelector
        models={availableModels}
        defaultModel={draft.defaultModel}
        onDefaultChange={(defaultModel) => updateDraft({ defaultModel })}
        defaultModelError={defaultModelError}
      />

      <ModelConfigurationTable
        models={checklistModels}
        getSelectionState={(model) =>
          isModelAvailable(model, draft.selection, false)
            ? ModelSelectionState.Checked
            : ModelSelectionState.Unchecked
        }
        getDisabledReason={() => undefined}
        onSelectionChange={setModelEnabled}
      />

      <Popup
        visible={navigationDialogVisible}
        header="Unsaved changes"
        onHide={cancelNavigation}
        limitWidth
        hideClose
        footerContent={
          <div className="flex justify-end gap-2">
            <Button variant={ButtonType.BASE} onClick={cancelNavigation}>
              Cancel
            </Button>
            <Button variant={ButtonType.SECONDARY} onClick={discardChangesAndNavigate}>
              Discard changes
            </Button>
            <Button
              variant={ButtonType.PRIMARY}
              onClick={applyChangesAndNavigate}
              disabled={!defaultIsValid || saving}
            >
              Apply changes
            </Button>
          </div>
        }
      >
        <p className="mb-2 text-sm text-text-quaternary">
          You have unapplied changes to model settings. Apply them before leaving?
        </p>
      </Popup>
    </div>
  )
}

export default ProjectModelsSection
