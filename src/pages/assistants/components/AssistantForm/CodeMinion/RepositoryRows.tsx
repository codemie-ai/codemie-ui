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

import { FC } from 'react'
import { Control, Controller, useFieldArray } from 'react-hook-form'

import Button from '@/components/Button'
import Input from '@/components/form/Input'

import type { CodeMinionSectionValues } from './CodeMinionSection'

export const MAX_CODEMINION_REPOSITORIES = 20

const HEADER_CELL = 'w-full min-w-0 text-xs text-text-quaternary'

interface RepositoryRowsProps {
  control: Control<CodeMinionSectionValues>
}

const RepositoryRows: FC<RepositoryRowsProps> = ({ control }) => {
  const repositories = useFieldArray({ control, name: 'codeminion.repositories' })

  return (
    <fieldset aria-label="Repositories" className="flex flex-col gap-2">
      {repositories.fields.length > 0 && (
        <div className="flex items-start gap-2" data-testid="repository-header">
          <span className={HEADER_CELL}>Repository URL</span>
          <span className={`${HEADER_CELL} max-w-[200px]`}>Branch</span>
          <span className={`${HEADER_CELL} max-w-[200px]`}>Name</span>
          {/* Keeps the cells above the inputs: as wide as the Remove button below */}
          <span
            aria-hidden="true"
            className="invisible shrink-0 border px-3 text-xs font-semibold before:content-['Remove']"
          />
        </div>
      )}
      {repositories.fields.map((row, index) => (
        <div key={row.id} className="flex items-start gap-2">
          <Controller
            name={`codeminion.repositories.${index}.url`}
            control={control}
            render={({ field, fieldState }) => (
              <Input
                {...field}
                id={`codeminion-repo-${index}-url`}
                aria-label={`Repository ${index + 1} URL`}
                placeholder="https://gitlab.example.com/group/app.git"
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            name={`codeminion.repositories.${index}.branch`}
            control={control}
            render={({ field, fieldState }) => (
              <Input
                {...field}
                value={field.value ?? ''}
                id={`codeminion-repo-${index}-branch`}
                aria-label={`Repository ${index + 1} branch`}
                placeholder="Default branch"
                rootClass="max-w-[200px]"
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            name={`codeminion.repositories.${index}.name`}
            control={control}
            render={({ field, fieldState }) => (
              <Input
                {...field}
                value={field.value ?? ''}
                id={`codeminion-repo-${index}-name`}
                aria-label={`Repository ${index + 1} name`}
                placeholder="Folder name"
                rootClass="max-w-[200px]"
                error={fieldState.error?.message}
              />
            )}
          />
          <Button
            variant="secondary"
            aria-label={`Remove repository ${index + 1}`}
            onClick={() => repositories.remove(index)}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        className="w-fit"
        disabled={repositories.fields.length >= MAX_CODEMINION_REPOSITORIES}
        onClick={() => repositories.append({ url: '' })}
      >
        Add repository
      </Button>
    </fieldset>
  )
}

export default RepositoryRows
