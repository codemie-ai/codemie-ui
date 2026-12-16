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

import { isExcludedFromSend, relativePath, type SendTarget } from './workspaceTree'

interface FileChecklistProps {
  target: SendTarget
  excluded: Set<string>
  selectedCount: number
  packableCount: number
  disabled: boolean
  onToggle: (path: string) => void
}

const FileChecklist: FC<FileChecklistProps> = ({
  target,
  excluded,
  selectedCount,
  packableCount,
  disabled,
  onToggle,
}) => (
  <fieldset className="flex flex-col gap-1" data-testid="hosted-send-files">
    <legend className="mb-1 text-sm font-semibold text-text-primary">
      Files to send ({selectedCount} of {packableCount})
    </legend>
    <div className="max-h-[240px] overflow-y-auto">
      {target.files.map((file) => {
        const notPacked = isExcludedFromSend(file.path, target.path)
        return (
          <label key={file.path} className="flex items-start gap-2 py-1 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0"
              checked={!excluded.has(file.path)}
              disabled={disabled || notPacked}
              onChange={() => onToggle(file.path)}
              data-testid={`hosted-send-file-${file.path}`}
            />
            <span className="break-all">{relativePath(file.path, target.path)}</span>
            {notPacked && (
              <span className="shrink-0 text-xs text-text-quaternary">(not packed)</span>
            )}
            {file.uploaded_to_chat && (
              <span className="shrink-0 text-xs text-text-quaternary">(uploaded to chat)</span>
            )}
          </label>
        )
      })}
    </div>
  </fieldset>
)

export default FileChecklist
