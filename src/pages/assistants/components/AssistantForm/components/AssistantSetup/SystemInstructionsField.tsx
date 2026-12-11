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
import { Control, Controller, UseFormSetValue } from 'react-hook-form'

import { AssistantAIFieldMarkers, AssistantPromptVariable } from '@/types/entity/assistant'

import { AssistantFormSchema } from '../../AssistantForm'
import SystemPrompt from '../SystemPrompt/SystemPrompt'

interface SystemInstructionsFieldProps {
  control: Control<AssistantFormSchema>
  setValue: UseFormSetValue<AssistantFormSchema>
  promptVariables: AssistantPromptVariable[]
  required: boolean
  showAIGeneration: boolean
  aiGeneratedFieldMarkers: AssistantAIFieldMarkers
  setAiGeneratedFieldMarkers: (
    markers: AssistantAIFieldMarkers | ((prev: AssistantAIFieldMarkers) => AssistantAIFieldMarkers)
  ) => void
}

/** The form's system instructions with their prompt variables */
const SystemInstructionsField = ({
  control,
  setValue,
  promptVariables,
  required,
  showAIGeneration,
  aiGeneratedFieldMarkers,
  setAiGeneratedFieldMarkers,
}: SystemInstructionsFieldProps) => (
  <div data-onboarding="assistant-system-instructions-field">
    <Controller
      name="system_prompt"
      control={control}
      render={({ field, fieldState }) => (
        <SystemPrompt
          isAIGenerated={aiGeneratedFieldMarkers.system_prompt}
          showAIGeneration={showAIGeneration}
          required={required}
          setIsAiGenerated={(value) =>
            setAiGeneratedFieldMarkers((pr) => ({ ...pr, system_prompt: value }))
          }
          promptVariables={promptVariables}
          onUpdatePromptVariables={(values: AssistantPromptVariable[]) => {
            setValue('prompt_variables', values, { shouldValidate: false })
          }}
          error={fieldState.error?.message}
          {...field}
        />
      )}
    />
  </div>
)

export default SystemInstructionsField
