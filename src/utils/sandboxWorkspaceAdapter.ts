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

import type {
  AgentWorkspace,
  WorkspaceFileView,
  WorkspaceRefusal,
  WorkspaceSyncState,
  WorkspaceView,
} from '@/types/entity/agentWorkspace'
import { workspaceErrorDetails } from '@/utils/workspaceErrorDetails'

/*
 * The only reader of the workspace response shapes. Field names here follow the backend contract:
 *   list response  - a bare array of records; `source` comes from the workspace lookup
 *   record         - `sync_state`, `reason`, `limit_bytes` on each file
 *   refusal        - HTTP 422 with `details` (`reason`, `refusal`, `limit_bytes`, `file_path`)
 * Nothing outside this file reads those names.
 */

const UNPROCESSABLE_STATUS = 422

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isLimit = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const SYNC_STATES: readonly WorkspaceSyncState[] = [
  'synced',
  'pending_put',
  'pending_delete',
  'refused',
]

/** The one place a new sync state is added: an absent or unknown value reads as synced */
const syncStateOf = (value: unknown): WorkspaceSyncState =>
  SYNC_STATES.find((state) => state === value) ?? 'synced'

const fileViewOf = (file: Record<string, unknown> & { path: string }): WorkspaceFileView => ({
  path: file.path,
  version: typeof file.version === 'number' ? file.version : undefined,
  checksum: typeof file.checksum === 'string' ? file.checksum : undefined,
  syncState: syncStateOf(file.sync_state),
  reason: typeof file.reason === 'string' ? file.reason : undefined,
  limitBytes: isLimit(file.limit_bytes) ? file.limit_bytes : undefined,
})

/** A list is an array of records; any other response is not a list and gives an empty view */
export const toWorkspaceView = (raw: unknown, source: AgentWorkspace['source']): WorkspaceView => {
  if (!Array.isArray(raw)) return { sandboxBacked: false, files: [] }
  return {
    sandboxBacked: source === 'sandbox',
    files: raw
      .filter(isRecord)
      .filter(
        (file): file is Record<string, unknown> & { path: string } => typeof file.path === 'string'
      )
      .map(fileViewOf),
  }
}

export const workspaceCapabilities = (view: WorkspaceView) => ({
  canUpload: view.sandboxBacked,
  canEdit: false as const,
})

/** A workspace refusal is a 422 whose `details` name it; anything else is not one and gives null */
export const parseWorkspaceRefusal = (error: unknown): WorkspaceRefusal | null => {
  const details = workspaceErrorDetails(error, UNPROCESSABLE_STATUS)
  if (!details) return null
  const { reason, refusal, limit_bytes: limitBytes, file_path: filePath } = details
  if (reason === 'unsupported' && refusal === 'old_runtime') return { kind: 'old_runtime' }
  if (reason === 'size_limit' && isLimit(limitBytes)) {
    return typeof filePath === 'string'
      ? { kind: 'size_limit', limit: limitBytes, file: filePath }
      : { kind: 'size_limit', limit: limitBytes }
  }
  if (reason === 'sync_limit' && isLimit(limitBytes) && typeof filePath === 'string') {
    return { kind: 'sync_limit', limit: limitBytes, file: filePath }
  }
  return null
}
