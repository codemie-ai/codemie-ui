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
import {
  getChecklistModels,
  getDefaultModelCandidates,
  isPlatformEnabled,
  routersFirst,
} from '@/pages/settings/administration/projectsManagement/components/projectModelConfiguration'
import { Cohort, CohortModelOption } from '@/store/cohorts'
import { ModelOption } from '@/types/entity/configuration'

export const getCohortChecklist = (catalog: readonly ModelOption[]): ModelOption[] =>
  routersFirst(getChecklistModels(catalog))

/** The backend returns deployment names; the checklist works with catalog (base) names. */
export const toCatalogNames = (
  stored: readonly string[],
  catalog: readonly ModelOption[]
): string[] =>
  stored.map((name) => catalog.find((model) => model.deploymentName === name)?.value ?? name)

/**
 * Selected models plus every stored one the checklist does not list (hidden from it, or disabled on
 * the platform and so missing from the catalog), so a save never drops an assignment the admin
 * could not untick.
 */
export const toSavedModels = (
  selected: readonly string[],
  stored: readonly string[],
  catalog: readonly ModelOption[]
): string[] => {
  const listed = new Set(getCohortChecklist(catalog).map((model) => model.value))
  return [...new Set([...selected, ...stored.filter((name) => !listed.has(name))])]
}

/** The cohort catalog clears `cliOnly` for image models, so the web check reads the backend flag. */
const isWebModel = (model: CohortModelOption) => !model.forbiddenForWeb

/** The selected models and routers that can be the cohort default, by the project page's rule. */
export const getCohortDefaultCandidates = (
  catalog: readonly CohortModelOption[],
  selected: ReadonlySet<string>,
  savedDefault?: string
): CohortModelOption[] =>
  getDefaultModelCandidates(catalog).filter(
    (model: CohortModelOption) =>
      selected.has(model.value) &&
      isWebModel(model) &&
      (isPlatformEnabled(model) || (model.status === 'deprecated' && model.value === savedDefault))
  )

/** The saved default in catalog names; undefined when none is saved. */
export const toCatalogDefault = (
  cohort: Pick<Cohort, 'default_model'>,
  catalog: readonly ModelOption[]
): string | undefined =>
  cohort.default_model ? toCatalogNames([cohort.default_model], catalog)[0] : undefined

/** The prefill: the saved default, else the platform default when ticked, else the first ticked candidate. */
export const getDraftDefault = (
  cohort: Pick<Cohort, 'default_model'>,
  catalog: readonly CohortModelOption[],
  selected: ReadonlySet<string>
): string => {
  const saved = toCatalogDefault(cohort, catalog)
  if (saved) return saved
  const candidates = getCohortDefaultCandidates(catalog, selected)
  return (candidates.find((model) => model.isDefault) ?? candidates[0])?.value ?? ''
}
