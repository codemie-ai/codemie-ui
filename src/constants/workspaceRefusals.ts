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

import type { WorkspaceRefusal } from '@/types/entity/agentWorkspace'

/** The conversation runs on an older runtime that cannot take workspace files until restarted */
export const WORKSPACE_OLD_RUNTIME_TEXT =
  'This conversation runs on an older minion runtime. Restart the session to use the workspace files with this minion.'

const toMegabytes = (bytes: number) => Math.round(bytes / (1024 * 1024))

/** `limit` is the refusal's value in bytes; `file` is the file being uploaded */
export const workspaceSizeLimitText = (limit: number, file: string) =>
  `${file} is larger than the ${toMegabytes(
    limit
  )}MB limit for workspace files and was not uploaded.`

/** A refused record that names no readable reason: one text, never the raw reason */
export const WORKSPACE_FILE_REFUSED_TEXT = 'This file could not be passed to the minion.'

/** `limit` is the refusal's value in bytes, absent when the record carries none; `file` is the file the sync refused */
export const workspaceSyncLimitText = (limit: number | undefined, file: string) =>
  limit === undefined
    ? `${file} could not be passed to the minion: the workspace sync limit was reached.`
    : `${file} could not be passed to the minion: the workspace sync limit of ${toMegabytes(
        limit
      )}MB was reached.`

/** What a refused record of the list says under its name: the sync-limit text for `sync_limit`, the generic one otherwise */
export const workspaceRecordRefusalText = (
  file: string,
  reason: string | undefined,
  limit: number | undefined
): string =>
  reason === 'sync_limit' ? workspaceSyncLimitText(limit, file) : WORKSPACE_FILE_REFUSED_TEXT

/**
 * What a send refused by the workspace says in the prompt. A size refusal belongs to an upload, which
 * names its file, so a send has no text for it.
 */
export const workspaceSendRefusalText = (refusal: WorkspaceRefusal | null): string | null => {
  if (refusal?.kind === 'old_runtime') return WORKSPACE_OLD_RUNTIME_TEXT
  if (refusal?.kind === 'sync_limit') return workspaceSyncLimitText(refusal.limit, refusal.file)
  return null
}
