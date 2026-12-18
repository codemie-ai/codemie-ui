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

import { MAX_SKILLS_PER_ASSISTANT } from '@/constants/skills'
import { buildEffortRule } from '@/pages/assistants/utils/effortConstraints'
import { buildTemperatureRule } from '@/pages/assistants/utils/temperatureConstraints'

export const virtualAssistantValidationSchema = Yup.object().shape({
  system_prompt: Yup.string().required('System instructions are required'),
  llm_model_type: Yup.string().optional(),
  temperature: buildTemperatureRule().optional(),
  effort: buildEffortRule().optional(),
  top_p: Yup.number()
    .min(0, 'Top P must be at least 0')
    .max(1, 'Top P must be at most 1')
    .transform((value, originalValue) => (originalValue === '' ? undefined : value))
    .typeError('Top P must be a number')
    .optional(),
  toolkits: Yup.array().of(Yup.object()).default([]),
  mcp_servers: Yup.array().of(Yup.object()).default([]),
  context: Yup.array()
    .of(
      Yup.object().shape({
        id: Yup.string().required(),
        name: Yup.string().required(),
        context_type: Yup.string().required(),
      })
    )
    .default([]),
  skill_ids: Yup.array()
    .of(Yup.string())
    .max(MAX_SKILLS_PER_ASSISTANT, `Maximum ${MAX_SKILLS_PER_ASSISTANT} skills allowed`)
    .default([]),
  disabled_context_tools: Yup.array().of(Yup.string()).default([]),
})
