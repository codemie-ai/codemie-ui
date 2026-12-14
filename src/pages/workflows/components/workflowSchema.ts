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
import * as Yup from 'yup'

import {
  GuardrailAssignmentsSchema,
  guardrailAssignmentsSchema,
} from '@/components/guardrails/GuardrailAssignmentPanel/schemas/guardrailAssignmentSchema'
import { isBackendFileUrl } from '@/pages/assistants/components/AssistantForm/components/AssistantSetup/utils/getFileNameFromUrl'
import { decodeIconName } from '@/utils/iconUrl'

// Backend limit per conversation starter, applied after trimming (workflow_models.py)
export const CONVERSATION_STARTER_MAX_LENGTH = 200
// Most starters a workflow keeps; the Add control stops at it and the schema rejects longer lists
export const MAX_CONVERSATION_STARTERS = 4

// Maps react-hook-form errors for the starters array to the per-input messages InputArray renders
export const getConversationStarterItemErrors = (
  errors: unknown
): Array<string | undefined> | undefined =>
  Array.isArray(errors)
    ? errors.map((itemError) => (itemError as { message?: string } | undefined)?.message)
    : undefined

// Base schema for workflow fields (without yaml_config)
export const baseWorkflowSchema = Yup.object()
  .shape({
    name: Yup.string().required('Name is required'),
    project: Yup.string().nullable(),
    description: Yup.string(),
    start_hint: Yup.string()
      .nullable()
      .transform((value) => (value === '' ? null : value)),
    icon_url: Yup.string()
      .nullable()
      .transform((value) => (value === '' ? null : value))
      .test('url', 'Icon URL must be a valid URL', (value) => {
        if (!value || isBackendFileUrl(value) || decodeIconName(value)) return true
        return Yup.string().url().isValidSync(value)
      }),
    shared: Yup.boolean(),
    categories: Yup.array()
      .of(Yup.string().required())
      .nullable()
      .transform((v) => v ?? [])
      .max(3, 'Maximum 3 categories')
      .optional()
      .default([]),
    conversation_starters: Yup.array()
      .of(
        Yup.string()
          .default('')
          .trim()
          .max(
            CONVERSATION_STARTER_MAX_LENGTH,
            `Conversation starter must be at most ${CONVERSATION_STARTER_MAX_LENGTH} characters`
          )
      )
      .max(
        MAX_CONVERSATION_STARTERS,
        `You can add up to ${MAX_CONVERSATION_STARTERS} conversation starters`
      )
      .default(['']),
  })
  .shape(guardrailAssignmentsSchema)

// Full schema including yaml_config
export const workflowSchema = baseWorkflowSchema.concat(
  Yup.object().shape({
    yaml_config: Yup.string().required('YAML configuration is required'),
  })
)

export interface WorkflowFormValues extends GuardrailAssignmentsSchema {
  name: string
  project?: string | null
  description?: string
  start_hint?: string | null
  icon_url?: string | null
  shared?: boolean
  categories?: string[]
  conversation_starters?: string[]
}

// Trim entries and drop empties; [''] -> [] (sent as [] to clear starters)
export const mapConversationStarters = (starters?: (string | undefined)[] | null): string[] =>
  (starters ?? []).map((s) => (s ?? '').trim()).filter(Boolean)

// Update payload with starters only when they differ from the list the form was loaded with: a save
// from an older form must not overwrite a newer list. The API keeps omitted starters; [] clears them.
export const withChangedConversationStarters = <T extends { conversation_starters?: unknown }>(
  values: T,
  baseline?: string[] | null
): Omit<T, 'conversation_starters'> & { conversation_starters?: string[] } => {
  const { conversation_starters: starters, ...rest } = values
  const mapped = mapConversationStarters(starters as (string | undefined)[] | null | undefined)
  return isEqual(mapped, mapConversationStarters(baseline))
    ? rest
    : { ...rest, conversation_starters: mapped }
}

// Applies mapConversationStarters only to a payload that carries the field; other payloads stay as they are.
export const withMappedConversationStarters = <T extends object>(payload: T): T =>
  'conversation_starters' in payload
    ? ({
        ...payload,
        conversation_starters: mapConversationStarters(
          (payload as { conversation_starters?: (string | undefined)[] | null })
            .conversation_starters
        ),
      } as T)
    : payload

export interface WorkflowFormValuesWithYaml extends WorkflowFormValues {
  yaml_config: string
}
