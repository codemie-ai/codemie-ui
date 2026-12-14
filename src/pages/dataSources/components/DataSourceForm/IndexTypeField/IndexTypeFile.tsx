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
import { Controller, useController } from 'react-hook-form'
import { useSnapshot } from 'valtio'

import Autocomplete from '@/components/form/Autocomplete'
import FilesDropzone from '@/components/form/FilesDropzone'
import Input from '@/components/form/Input'
import { CSV_SEPARATORS } from '@/constants/dataSources'
import { appInfoStore } from '@/store/appInfo'
import { cn } from '@/utils/utils'

import EmbeddingsModelField from './shared/EmbeddingsModelField'

interface Props {
  control
  csvPresent
  errors
  register
  embeddingModels
  isSubmitted?: boolean
  disabled?: boolean
}

const IndexTypeFile: FC<Props> = ({
  control,
  csvPresent,
  errors,
  embeddingModels,
  isSubmitted = false,
  disabled = false,
}) => {
  const fileListErrors = useMemo(() => {
    const newFileErrors = Array.isArray(errors.files) ? errors.files : [errors.files]
    // Only the unsupported-type error is shown here; count errors on stored files are reported elsewhere.
    const storedFileError = errors.uploadedFiles?.type === 'file-type' ? errors.uploadedFiles : null
    return storedFileError ? [...newFileErrors, storedFileError] : newFileErrors
  }, [errors.files, errors.uploadedFiles])
  const { fileDatasourceMaxUploadCount } = useSnapshot(appInfoStore)

  const { field: uploadedFilesField } = useController({ name: 'uploadedFiles', control })

  return (
    <div
      className={cn('mb-4', disabled && 'pointer-events-none opacity-60')}
      data-onboarding="datasource-file-fields"
    >
      <Controller
        name="files"
        control={control}
        render={({ field: filesField }) => (
          <FilesDropzone
            name="files"
            onChange={filesField.onChange}
            files={filesField.value as File[]}
            errors={fileListErrors}
            showErrors={isSubmitted}
            maxFiles={fileDatasourceMaxUploadCount}
            uploadedFiles={uploadedFilesField.value as string[]}
            onUploadedFileRemove={(name: string, itemIndex: number) => {
              uploadedFilesField.onChange(
                (uploadedFilesField.value as string[]).filter(
                  (uploadedFileName, index) => uploadedFileName !== name || index !== itemIndex
                )
              )
            }}
          />
        )}
      />
      {csvPresent && (
        <div className="flex gap-3 mt-2">
          <Controller
            name="csvSeparator"
            control={control}
            render={({ field: csvSepField }) => (
              <Autocomplete
                value={csvSepField.value!}
                onChange={csvSepField.onChange}
                name="csvSeparator"
                label="CSV Separator"
                options={CSV_SEPARATORS}
                error={errors.csvSeparator?.message}
              />
            )}
          />

          <Controller
            name="csvStartRow"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                type="number"
                name="csvStartRow"
                label="CSV Start Row #"
                error={errors.csvStartRow?.message}
              />
            )}
          />

          <Controller
            name="csvRowsPerDocument"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                type="number"
                name="csvRowsPerDocument"
                label="CSV Rows Per Document #"
                error={errors.csvRowsPerDocument?.message}
              />
            )}
          />
        </div>
      )}

      <EmbeddingsModelField control={control} embeddingModels={embeddingModels} />
    </div>
  )
}

export default IndexTypeFile
