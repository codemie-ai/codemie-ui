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

import isEqual from 'lodash/isEqual'

import { appInfoStore } from '@/store/appInfo'

import { normalizeMcpServersForComparison } from './normalizeMcpServersForComparison'
import { normalizeToolkitsForComparison } from './normalizeToolkitsForComparison'

const normalizeStringField = (value: string | null | undefined): string => {
  return value ?? ''
}

const normalizeBooleanField = (value: boolean | null | undefined): boolean => {
  return value ?? false
}

/** Default-on flags: null/undefined mean enabled (true); only explicit false disables */
const normalizeDefaultTrueBooleanField = (value: boolean | null | undefined): boolean => {
  return value !== false
}

const normalizeNumberField = (value: number | null | undefined): number | null => {
  return value ?? null
}

const normalizeStringArrayField = (value: string[] | null | undefined): string[] => {
  return Array.isArray(value) ? value : []
}

// Same resolution as LLMSelector's default option, which lists models and then routers.
const getDefaultLlmModel = (): string | undefined => {
  const options = [...appInfoStore.llmModels, ...appInfoStore.llmRouters]
  return (options.find((m) => m.isDefault) ?? options[0])?.value
}

const normalizeLlmModelField = (value: string | null | undefined): string => {
  return value || getDefaultLlmModel() || ''
}

/**
 * Compares initial and current form data to detect changes
 * @param initial - Initial form data
 * @param current - Current form data
 * @returns True if data has changed, false otherwise
 */
export const compareFormData = (initial: any, current: any) => {
  const normalizedInitial = {
    ...initial,
    icon_url: normalizeStringField(initial.icon_url),
    description: normalizeStringField(initial.description),
    enable_image_generation: normalizeBooleanField(initial.enable_image_generation),
    hide_tool_outputs: normalizeBooleanField(initial.hide_tool_outputs),
    image_generation_model: normalizeStringField(initial.image_generation_model),
    file_attachment_enabled: normalizeDefaultTrueBooleanField(initial.file_attachment_enabled),
    toolkits: normalizeToolkitsForComparison(initial.toolkits || []),
    mcp_servers: normalizeMcpServersForComparison(initial.mcp_servers || []),
    llm_model_type: normalizeLlmModelField(initial.llm_model_type),
    enabled_builtin_subagents: normalizeStringArrayField(initial.enabled_builtin_subagents),
    temperature: normalizeNumberField(initial.temperature),
    top_p: normalizeNumberField(initial.top_p),
    tools_tokens_size_limit: normalizeNumberField(initial.tools_tokens_size_limit),
    effort: initial.effort ?? null,
    tool_permissions: initial.tool_permissions ?? null,
    headroom_config: initial.headroom_config ?? null,
    codeminion: initial.codeminion ?? null,
  }
  const normalizedCurrent = {
    ...current,
    icon_url: normalizeStringField(current.icon_url),
    description: normalizeStringField(current.description),
    enable_image_generation: normalizeBooleanField(current.enable_image_generation),
    hide_tool_outputs: normalizeBooleanField(current.hide_tool_outputs),
    image_generation_model: normalizeStringField(current.image_generation_model),
    file_attachment_enabled: normalizeDefaultTrueBooleanField(current.file_attachment_enabled),
    toolkits: normalizeToolkitsForComparison(current.toolkits || []),
    mcp_servers: normalizeMcpServersForComparison(current.mcp_servers || []),
    llm_model_type: normalizeLlmModelField(current.llm_model_type),
    enabled_builtin_subagents: normalizeStringArrayField(current.enabled_builtin_subagents),
    temperature: normalizeNumberField(current.temperature),
    top_p: normalizeNumberField(current.top_p),
    tools_tokens_size_limit: normalizeNumberField(current.tools_tokens_size_limit),
    effort: current.effort ?? null,
    tool_permissions: current.tool_permissions ?? null,
    headroom_config: current.headroom_config ?? null,
    codeminion: current.codeminion ?? null,
  }

  if (!initial.project || initial.project === '') {
    normalizedInitial.project = normalizedCurrent.project
  }

  return !isEqual(normalizedInitial, normalizedCurrent)
}
