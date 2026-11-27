// Copyright 2026 EPAM Systems, Inc. ("EPAM")
// Licensed under the Apache License, Version 2.0

import { ModelOption } from '@/types/entity/configuration'
import { ModelAvailabilityMode, ProjectModelSettings } from '@/types/entity/projectModelSettings'

export type ProjectModelSetting = 'enabled' | 'disabled'

/** What happens to models added to the platform after the project was configured. */
export type NewModelsPolicy = 'enable' | 'disable'

export const getNewModelsPolicy = (mode: ModelAvailabilityMode): NewModelsPolicy =>
  mode === 'allow_list' ? 'disable' : 'enable'

/** Regular models and routers share the project allow-list; show each model ID once. */
export const getConfigurableModels = (models: readonly ModelOption[]) =>
  Array.from(new Map(models.map((model) => [model.value, model])).values())

/** Models that can be the project default: web chat starts on it, so CLI-only routers are left out. */
export const getDefaultModelCandidates = (models: readonly ModelOption[]) =>
  getConfigurableModels(models).filter((model) => !model.cliOnly)

export const getRouterModels = (models: readonly ModelOption[]) =>
  models.filter((model) => model.isRouter)

/** A model the platform currently offers: no status, or explicitly enabled. */
export const isPlatformEnabled = (model: ModelOption) => !model.status || model.status === 'enabled'

/** The checklist also lists deprecated models; platform-disabled ones are hidden. */
export const isChecklistListed = (model: ModelOption) =>
  isPlatformEnabled(model) || model.status === 'deprecated'

/** Every listed entry of the model checklist — models and routers together, once each; disabled ones are left out. */
export const getChecklistModels = (models: readonly ModelOption[]): ModelOption[] => {
  const seen = new Set<string>()
  return models.filter((model) => {
    if (!isChecklistListed(model) || seen.has(model.value)) return false
    seen.add(model.value)
    return true
  })
}

/** Routers first, then everything else; each group keeps its existing order. */
export const routersFirst = (models: readonly ModelOption[]): ModelOption[] => [
  ...models.filter((model) => model.isRouter),
  ...models.filter((model) => !model.isRouter),
]

/** Names of catalog entries the checklist hides; saves must not drop them from the stored list. */
export const getHiddenModelNames = (models: readonly ModelOption[]): string[] => [
  ...new Set(models.filter((model) => !isChecklistListed(model)).map((model) => model.value)),
]

/** True when the stored explicit list lacks a hidden model, so it must stay an explicit list. */
export const restrictsHiddenModels = (
  base: ProjectModelSettings,
  hiddenModels: readonly string[]
): boolean => base.mode === 'allow_list' && hiddenModels.some((name) => !base.models.includes(name))

/** Checklist state derived from the stored list; premium hiding is applied separately. */
export const settingsToSelection = (
  settings: ProjectModelSettings,
  models: readonly ModelOption[]
): Record<string, ProjectModelSetting> => {
  const listed = new Set(settings.models)
  return Object.fromEntries(
    models.map((model) => {
      let enabled = true
      if (settings.mode === 'allow_list') enabled = listed.has(model.value)
      if (settings.mode === 'deny_list') enabled = !listed.has(model.value)
      return [model.value, enabled ? 'enabled' : 'disabled']
    })
  )
}

/** Stores the checklist as the smallest list that reproduces it under the chosen policy. */
export const selectionToSettings = (
  base: ProjectModelSettings,
  selection: Record<string, ProjectModelSetting>,
  policy: NewModelsPolicy,
  hiddenModels: readonly string[] = []
): ProjectModelSettings => {
  const entries = Object.entries(selection)
  if (policy === 'disable') {
    return {
      ...base,
      mode: 'allow_list',
      // Hidden platform models already in a stored allow list keep their permission. Hidden names
      // are not added otherwise: the backend rejects a Disabled model that is newly added.
      models: [
        ...new Set([
          ...(base.mode === 'allow_list'
            ? base.models.filter((model) => !(model in selection))
            : []),
          ...entries.filter(([, value]) => value === 'enabled').map(([model]) => model),
        ]),
      ],
    }
  }
  const disabled = [
    ...entries.filter(([, value]) => value === 'disabled').map(([model]) => model),
    // A hidden model the project already denied stays denied if the platform re-enables it.
    ...(base.mode === 'deny_list'
      ? base.models.filter((model) => hiddenModels.includes(model))
      : []),
  ]
  return { ...base, mode: disabled.length ? 'deny_list' : 'all', models: disabled }
}

export const isModelAvailable = (
  model: ModelOption,
  selection: Record<string, ProjectModelSetting>,
  hidePremiumModels: boolean
) => selection[model.value] === 'enabled' && !(hidePremiumModels && model.isPremium)

/**
 * Mirrors the backend rule for routers: a router is offered only when auto routing is on and
 * the project restricts nothing it could route to. Router candidates are not exposed to the
 * UI, so an unrestricted project is the only state in which availability is certain.
 */
export const describeRouterAvailability = (
  autoRoutingEnabled: boolean,
  selection: Record<string, ProjectModelSetting>,
  hidePremiumModels: boolean
): string => {
  if (!autoRoutingEnabled) return 'Automatic routing is off for this project.'
  const restricted =
    hidePremiumModels || Object.values(selection).some((value) => value === 'disabled')
  return restricted
    ? 'Routers are offered only when every model they can route to is enabled in this project.'
    : 'Routers are offered in model pickers of this project.'
}

/** A member's choice for one model: follow the project, or force it on or off. */
export type ModelOverrideValue = 'project' | 'enabled' | 'disabled'

export const isModelAllowed = (
  modelId: string,
  value: ModelOverrideValue,
  projectAvailability: Record<string, boolean>
) => (value === 'project' ? !!projectAvailability[modelId] : value !== 'disabled')

export const NO_DEFAULT_CANDIDATES_ERROR =
  'Select at least one model available on the web — CLI-only routers cannot be the default'

/** The default must be one of the models currently available; the same rule for project and member screens. */
export const getDefaultModelStatus = (
  available: readonly ModelOption[],
  defaultModel: string | undefined
): { isValid: boolean; error: string | undefined } => {
  const isValid = !!defaultModel && available.some((model) => model.value === defaultModel)
  if (!available.length) return { isValid, error: NO_DEFAULT_CANDIDATES_ERROR }
  if (isValid) return { isValid, error: undefined }
  return {
    isValid,
    error: defaultModel ? 'Selected model is not available' : 'Choose a default model',
  }
}
