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

import * as Yup from 'yup'

import { VALIDATION_CONSTRAINTS, VALIDATION_MESSAGES } from '@/constants/validation'
import { appInfoStore } from '@/store/appInfo'
import { ModelOption } from '@/types/entity/configuration'

import { MODEL_LIMIT_KEYS, resolveModelLimitValues } from './modelLimits'

// Extend this table to add per-provider or per-model constraints.
// First matching rule wins; models that match none fall back to `default`.
interface TemperatureRule {
  providers: Set<string>
  nameMatch: RegExp
  max: number
  message: string
}

const TEMPERATURE_RULES: TemperatureRule[] = [
  {
    // Anthropic caps Claude temperature at 1.0. Claude is served under three
    // provider strings (backend LLMProvider enum): `aws_bedrock` (Bedrock),
    // and on Vertex both `google_vertexai` and the canonical
    // `vertex_ai-anthropic_models` (LLMProvider.VERTEX_AI_ANTHROPIC). DIAL/Azure
    // Claude (`azure_openai`) is not provider-capped and keeps the standard 0-2.
    providers: new Set(['aws_bedrock', 'google_vertexai', 'vertex_ai-anthropic_models']),
    nameMatch: /claude/i,
    max: VALIDATION_CONSTRAINTS.TEMPERATURE_MAX_CLAUDE,
    message: VALIDATION_MESSAGES.TEMPERATURE_MAX_CLAUDE,
  },
]

const DEFAULT_RULE = {
  max: VALIDATION_CONSTRAINTS.TEMPERATURE_MAX_STANDARD,
  message: VALIDATION_MESSAGES.TEMPERATURE_MAX_STANDARD,
}

function matchRule(provider: string | undefined, value: string): TemperatureRule | undefined {
  return TEMPERATURE_RULES.find(
    (r) => provider !== undefined && r.providers.has(provider) && r.nameMatch.test(value)
  )
}

// True when the model matches any capped-provider rule. Exported for external checks
// (e.g. tests) that want the predicate independently of `getTemperatureMax`.
export function isClaudeOnAnthropicProvider(model: ModelOption | undefined): boolean {
  if (!model?.provider) return false
  return matchRule(model.provider, model.value) !== undefined
}

// Resolves the temperature ceiling for a given model.
// Store miss (in-flight fetch, `getLLMModels` failure) falls back to a name-based
// check so Claude on EditAssistant still gets the stricter cap.
// Components pass models from a store snapshot; the default store read is not reactive.
export function getTemperatureMax(
  modelValue: string | undefined,
  models: readonly ModelOption[] = appInfoStore.llmModels
): number {
  if (!modelValue) return DEFAULT_RULE.max
  const model = models.find((m) => m.value === modelValue)
  if (model) {
    return matchRule(model.provider, model.value)?.max ?? DEFAULT_RULE.max
  }
  // Store miss: match by name only against every rule.
  const byName = TEMPERATURE_RULES.find((r) => r.nameMatch.test(modelValue))
  return byName?.max ?? DEFAULT_RULE.max
}

// A missing flag means supported, matching the backend default.
export function isTemperatureSupported(
  modelValue: string | undefined,
  models: readonly ModelOption[] = appInfoStore.llmModels
): boolean {
  if (!modelValue) return true
  return models.find((m) => m.value === modelValue)?.temperatureSupported !== false
}

function messageForMax(max: number): string {
  return TEMPERATURE_RULES.find((r) => r.max === max)?.message ?? DEFAULT_RULE.message
}

// `Yup.when(...)` runs at validation time, so reading the Valtio store from the
// callback is safe (both consumer forms load the model list on mount).
export function buildTemperatureRule(): Yup.NumberSchema {
  return Yup.number()
    .min(VALIDATION_CONSTRAINTS.TEMPERATURE_MIN, VALIDATION_MESSAGES.TEMPERATURE_MIN)
    .when(MODEL_LIMIT_KEYS, (values: unknown[], schema: Yup.NumberSchema) => {
      const { modelValue, models } = resolveModelLimitValues(values)
      const max = getTemperatureMax(modelValue, models)
      return schema.max(max, messageForMax(max))
    })
    .transform((value, originalValue) => (originalValue === '' ? undefined : value))
    .typeError(VALIDATION_MESSAGES.TEMPERATURE_TYPE)
}
