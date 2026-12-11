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
import { Control, Controller, UseFormGetValues, UseFormSetValue, useWatch } from 'react-hook-form'

import { AssistantFormSchema } from '../../AssistantForm'
import LLMSelector from '../LLMSelector'

interface ModelSelectorFieldProps {
  control: Control<AssistantFormSchema>
  getValues: UseFormGetValues<AssistantFormSchema>
  setValue: UseFormSetValue<AssistantFormSchema>
  /** Called when the user picks a different model, to clear what was tuned for the old one */
  onModelSwitch: () => void
}

/** The form's LLM model select, offered from the assistant's project unless it is global */
const ModelSelectorField = ({
  control,
  getValues,
  setValue,
  onModelSwitch,
}: ModelSelectorFieldProps) => {
  const projectId = useWatch({ control, name: 'project' }) || undefined
  const isGlobal = useWatch({ control, name: 'is_global' })

  const handleModelChange = (newModel: string) => {
    const previousModel = getValues('llm_model_type')
    if (newModel === previousModel) return

    setValue('llm_model_type', newModel, { shouldDirty: false })
    // The select fills in the default model when none is set yet; only a real switch clears saved params.
    if (previousModel) onModelSwitch()
  }

  return (
    <Controller
      name="llm_model_type"
      control={control}
      render={({ field, fieldState }) => (
        <LLMSelector
          label="LLM model"
          placeholder="LLM model"
          className="w-full"
          value={field.value ?? ''}
          error={fieldState.error?.message}
          projectId={isGlobal ? undefined : projectId}
          onChange={handleModelChange}
        />
      )}
    />
  )
}

export default ModelSelectorField
