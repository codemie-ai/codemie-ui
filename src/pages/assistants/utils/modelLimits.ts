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

import { appInfoStore } from '@/store/appInfo'
import { ModelOption } from '@/types/entity/configuration'

interface ModelLists {
  llmModels: readonly ModelOption[]
  projectLlmModels: Readonly<Record<string, readonly ModelOption[]>>
}

/**
 * Models to read temperature and effort limits from: the project's own first, then the list loaded
 * without a project. Routers have no limits of their own, so they are left out.
 * Components pass a store snapshot; the default store read is not reactive.
 */
export function getModelsForLimits(
  project: string | null | undefined,
  { llmModels, projectLlmModels }: ModelLists = appInfoStore
): readonly ModelOption[] {
  const projectModels = project ? projectLlmModels[project] : undefined
  if (!projectModels) return llmModels
  return [...projectModels.filter((model) => !model.isRouter), ...llmModels]
}

/** Form fields a limit rule depends on. A form without a project field sets `$modelProject`. */
export const MODEL_LIMIT_KEYS = ['llm_model_type', 'project', 'is_global', '$modelProject']

export function resolveModelLimitValues(values: unknown[]) {
  const [modelValue, project, isGlobal, modelProject] = values as [
    string | undefined,
    string | undefined,
    boolean | undefined,
    string | undefined
  ]
  return {
    modelValue,
    models: getModelsForLimits(modelProject ?? (isGlobal ? undefined : project)),
  }
}
