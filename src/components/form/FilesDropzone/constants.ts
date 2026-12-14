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

export const MAX_FILES = 10
export const MAX_FILE_SIZE_MB = 100
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

export const DISALLOWED_FILE_EXTENSIONS = ['mp4']

export const getFileExtension = (name: string): string => {
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index + 1).toLowerCase()
}

export const isDisallowedFile = (file: { name: string }): boolean =>
  DISALLOWED_FILE_EXTENSIONS.includes(getFileExtension(file.name))

const describeUnsupportedFiles = (files: { name: string }[]) => {
  const names = files.map((f) => f.name).join(', ')
  const extensions = Array.from(new Set(files.map((f) => `.${getFileExtension(f.name)}`)))
    .sort((a, b) => a.localeCompare(b))
    .join(', ')
  return { names, extensions }
}

// For files already in the form: the user has to remove them.
export const unsupportedFileTypeMessage = (files: { name: string }[]): string => {
  const { names, extensions } = describeUnsupportedFiles(files)
  return `Unsupported file type: ${names}. Files with extension ${extensions} cannot be indexed. Remove them and try again.`
}

// For files rejected on drop/select: they were never added, nothing to remove.
export const skippedUnsupportedFileMessage = (files: { name: string }[]): string => {
  const { names, extensions } = describeUnsupportedFiles(files)
  return `Unsupported file type: ${names}. Files with extension ${extensions} cannot be indexed and were not added.`
}
