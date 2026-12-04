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

import { FC, useMemo } from 'react'
import { Control, Controller, useFormState, useWatch } from 'react-hook-form'

import Autocomplete from '@/components/form/Autocomplete'
import FormAutocomplete from '@/components/form/FormAutocomplete'
import { MODEL_REINDEX_INDEX_TYPES } from '@/constants/dataSources'
import { ModelOption } from '@/types/entity/configuration'

import { getModelOptions, renderModelOption } from './modelOptions'

interface EmbeddingsModelFieldProps {
  control: Control<any>
  embeddingModels: readonly Pick<ModelOption, 'value' | 'label' | 'status'>[]
  className?: string
}

const EmbeddingsModelField: FC<EmbeddingsModelFieldProps> = ({
  control,
  embeddingModels,
  className,
}) => {
  const [indexType, isEditing] = useWatch({
    control,
    name: ['indexType', 'isEditing'],
  })
  const { defaultValues, isSubmitting } = useFormState({ control })
  const isModelEdit = isEditing && MODEL_REINDEX_INDEX_TYPES.includes(indexType)
  const savedModel = defaultValues?.embeddingsModel
  const options = useMemo(() => {
    const models = getModelOptions(embeddingModels)
    if (isModelEdit && savedModel && !models.some((model) => model.value === savedModel)) {
      models.push({ value: savedModel, label: savedModel })
    }
    return models
  }, [embeddingModels, isModelEdit, savedModel])

  if (!isModelEdit) {
    return (
      <FormAutocomplete
        name="embeddingsModel"
        control={control}
        id="embeddingsModel"
        label="Model used for embeddings"
        options={options}
        itemTemplate={renderModelOption}
        placeholder="Embeddings Model Type"
        className={className}
      />
    )
  }

  return (
    <div className={className ?? 'mt-4'}>
      <Controller
        name="embeddingsModel"
        control={control}
        render={({ field, fieldState }) => (
          <Autocomplete
            id="embeddingsModel"
            inputId="embeddingsModel-input"
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            label="Model used for embeddings"
            options={options}
            itemTemplate={renderModelOption}
            error={fieldState.error?.message}
            disabled={isSubmitting}
            placeholder={savedModel ? 'Keeping saved model' : 'Using server default'}
            showClear
          />
        )}
      />
    </div>
  )
}

export default EmbeddingsModelField
