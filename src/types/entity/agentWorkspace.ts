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

export interface AgentWorkspace {
  id: string
  conversation_id: string
  user_id: string
  name?: string | null
  status: string
  date: string
  update_date: string
  /** Where the files live: a sandbox, or the chat itself */
  source?: 'sandbox' | 'chat'
  /** Whether the session of this conversation takes workspace files; absent when not published */
  supports_files?: boolean
}

export interface AgentWorkspaceFile {
  path: string
  mime_type: string
  checksum: string
  size: number
  version: number
  update_date: string
  /** Sync state of the file towards the minion (`synced`, `pending_put`, `pending_delete`, `refused`) */
  sync_state?: string
  /** Refusal code of a `refused` file */
  reason?: string
  /** Shared size limit of the refusal, in bytes */
  limit_bytes?: number
  /** The user uploaded the file to the chat; the agent did not make it. */
  uploaded_to_chat?: boolean
}

export interface AgentWorkspaceFileContent extends AgentWorkspaceFile {
  is_binary: boolean
  content: string | null
}

/** Where a record stands towards the minion; an unknown value is read as `synced` */
export type WorkspaceSyncState = 'synced' | 'pending_put' | 'pending_delete' | 'refused'

/** One workspace record as the UI reads it; built only by `utils/sandboxWorkspaceAdapter.ts` */
export interface WorkspaceFileView {
  path: string
  version?: number
  checksum?: string
  syncState: WorkspaceSyncState
  /** The refusal code of a `refused` record; shown only through its text, never raw */
  reason?: string
  /** The size limit a refused record carries, in bytes */
  limitBytes?: number
}

export interface WorkspaceView {
  sandboxBacked: boolean
  files: WorkspaceFileView[]
}

/** Refusals the workspace endpoints answer with; `limit` is in bytes */
export type WorkspaceRefusal =
  | { kind: 'size_limit'; limit: number; file?: string }
  | { kind: 'sync_limit'; limit: number; file: string }
  | { kind: 'old_runtime' }
