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

import { FC, useEffect, useId, useMemo, useRef } from 'react'

import Announcement from '@/components/Announcement'
import { buildFileAnnouncements } from '@/components/form/FilesDropzone/announcements'
import { FileDropArea } from '@/components/form/FilesDropzone/components/FileDropArea'
import { FileDropzoneErrors } from '@/components/form/FilesDropzone/components/FileDropzoneErrors'
import { FileList } from '@/components/form/FilesDropzone/components/FileList'
import { MAX_FILES } from '@/components/form/FilesDropzone/constants'
import InfoBox from '@/components/form/InfoBox'
import { MAX_FILE_SIZE_MB } from '@/constants'
import { SUPPORTED_FILE_FORMATS_MESSAGE_BASE } from '@/constants/common'
import { useAnnouncementQueue } from '@/hooks/useAnnouncementQueue'

const MAX_IMAGE_FILE_SIZE_MB = 10
const DEFAULT_LEGEND = 'Files'

type Props = {
  name: string
  files: File[]
  onChange: (updatedFiles: File[]) => void
  errors?: Array<{ message: string } | undefined>
  showErrors?: boolean
  uploadedFiles?: string[]
  onUploadedFileRemove?: (name: string, itemIndex: number) => void
  maxFiles?: number
  accept?: string
  disabled?: boolean
  label?: string
  hint?: string
  /** Largest accepted file in bytes; defaults to the shared upload limit. */
  maxFileSizeBytes?: number
}

const FilesDropzone: FC<Props> = ({
  name,
  files,
  onChange,
  errors = [],
  showErrors = false,
  uploadedFiles = [],
  onUploadedFileRemove,
  maxFiles = MAX_FILES,
  accept,
  disabled = false,
  label,
  hint,
  maxFileSizeBytes,
}) => {
  const reactId = useId()
  const errorId = `${name}-${reactId}-errors`

  const errorsMessages = useMemo(
    () =>
      Array.from(
        new Set(
          (errors ?? [])
            .filter(
              (e): e is { message: string } => !!e?.message && (showErrors || files.length > 0)
            )
            .map((e) => e.message)
        )
      ),
    [errors, files.length, showErrors]
  )

  const hasErrors = errorsMessages.length > 0

  const fileNames = useMemo(
    () => [...uploadedFiles, ...files.map((file) => file.name)],
    [files, uploadedFiles]
  )
  const previousFileNames = useRef<string[] | null>(null)
  const { announcement, announce } = useAnnouncementQueue()

  useEffect(() => {
    const previousNames = previousFileNames.current

    previousFileNames.current = fileNames

    if (previousNames === null) return

    buildFileAnnouncements(previousNames, fileNames, maxFiles).forEach(announce)
  }, [announce, fileNames, maxFiles])

  return (
    // The fieldset disables every control inside at once (file input and remove buttons).
    <fieldset disabled={disabled} className="flex flex-col gap-3 min-w-0">
      <legend className="sr-only">{label ?? DEFAULT_LEGEND}</legend>
      <FileDropArea
        name={name}
        files={files}
        uploadedFilesCount={uploadedFiles.length}
        onChange={onChange}
        errorId={hasErrors ? errorId : undefined}
        maxFiles={maxFiles}
        accept={accept}
        disabled={disabled}
        label={label}
        maxFileSizeBytes={maxFileSizeBytes}
      />
      <FileList
        files={files}
        onChange={onChange}
        uploadedFiles={uploadedFiles}
        onUploadedFileRemove={onUploadedFileRemove}
      />
      <InfoBox
        text={
          hint ??
          `${SUPPORTED_FILE_FORMATS_MESSAGE_BASE} Maximum files: ${maxFiles}. Max file size: ${MAX_FILE_SIZE_MB}Mb (images: ${MAX_IMAGE_FILE_SIZE_MB}Mb).`
        }
      />
      <FileDropzoneErrors errorId={errorId} messages={errorsMessages} />
      <Announcement announcement={announcement} />
    </fieldset>
  )
}

export default FilesDropzone
