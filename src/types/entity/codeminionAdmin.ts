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

export type SessionStatus =
  | 'starting'
  | 'working'
  | 'falling_asleep'
  | 'sleeping'
  | 'waking'
  | 'recovering'
  | 'stopping'
  | 'stopped'
  | 'failed'

export type SessionState =
  | 'starting'
  | 'work'
  | 'suspending'
  | 'suspended'
  | 'resuming'
  | 'stopping'
  | 'stopped'
  | 'failed'

export type SnapshotRowState =
  | 'taking'
  | 'pending'
  | 'ready'
  | 'failed'
  | 'uncertain'
  | 'delete_failed'
  | 'deleted'

export type SnapshotReason = 'phase_switch' | 'suspend' | 'stop'

export type ActionOutcome = 'completed' | 'pending' | 'skipped' | 'failed'

export type ActionReasonCode =
  | 'already_stopped'
  | 'already_revoked'
  | 'stop_in_progress'
  | 'stop_queued_after_step'
  | 'shutdown_timeout'
  | 'provider_unavailable'
  | 'actor_delete_failed'
  | 'not_accessible'

export type AdminAccessScope = 'global' | 'project'

export type AdminWriteScope = 'global' | 'project' | 'none'

export type AdminBulkAction = 'stop' | 'revoke'

export type AdminBulkScope = 'selected' | 'filtered' | 'all'

export interface AdminAccessProject {
  name: string
  display_name: string | null
  can_write: boolean
}

export interface AdminAccessCodeMinion {
  id: string
  name: string | null
}

export interface AdminAccess {
  feature_enabled: boolean
  show_nav_entry: boolean
  read_scope: AdminAccessScope
  write_scope: AdminWriteScope
  can_read: boolean
  can_write: boolean
  can_bulk_all: boolean
  can_view_unassigned: boolean
  can_manage_unassigned: boolean
  projects: AdminAccessProject[]
  codeminions: AdminAccessCodeMinion[]
}

/**
 * Admin session row intentionally omits `task`, `configuration`, `configuration_version`,
 * `setting_ids`, `public_hosts`, `tool_call_policy`, `events`, and `approvals`.
 */
export interface AdminSessionItem {
  id: string
  project: string | null
  project_name: string | null
  assistant_id: string | null
  codeminion_name: string | null
  initiator_id: string
  initiator_name: string | null
  initiator_email: string | null
  status: SessionStatus
  state: SessionState
  revoked: boolean
  revoked_at: string | null
  stop_reason: string | null
  shutdown_confirmed: boolean
  created_at: string
  updated_at: string
  continue_until: string | null
  latest_snapshot_state: SnapshotRowState | null
  latest_snapshot_reason: SnapshotReason | null
  can_stop: boolean
  can_revoke: boolean
}

export interface AdminSnapshotItem {
  id: string
  session_id: string
  project: string | null
  project_name: string | null
  assistant_id: string | null
  codeminion_name: string | null
  initiator_id: string
  initiator_name: string | null
  initiator_email: string | null
  taken_at: string
  reason: SnapshotReason
  state: SnapshotRowState
  tag_name: string
  uid: string | null
  template_name: string | null
  can_delete: boolean
}

export interface AdminListEnvelope<T> {
  items: T[]
  total: number
  page: number
  per_page: number
  total_pages: number
  feature_enabled: boolean
}

/**
 * Query parameters for `GET /v1/admin/codeminions/sessions`.
 */
export interface AdminSessionsFilter {
  page?: number
  per_page?: number
  project?: string
  unassigned?: boolean
  initiator?: string
  codeminion?: string
  status?: SessionStatus | SessionStatus[]
  revoked?: boolean
  started_from?: string
  started_to?: string
  session_id?: string
}

/**
 * Filter payload for `POST /v1/admin/codeminions/sessions/bulk/preview` (`AdminSessionFilters`).
 * Uses `statuses` (plural array) to match the backend Pydantic model.
 */
export interface AdminBulkSessionFilters {
  project?: string | null
  unassigned?: boolean | null
  codeminion?: string | null
  initiator?: string | null
  session_id?: string | null
  started_from?: string | null
  started_to?: string | null
  statuses?: SessionStatus[] | null
  revoked?: boolean | null
}

/**
 * Query parameters for `GET /v1/admin/codeminions/snapshots`.
 */
export interface AdminSnapshotsFilter {
  page?: number
  per_page?: number
  project?: string
  unassigned?: boolean
  initiator?: string
  session_id?: string
  state?: SnapshotRowState | SnapshotRowState[]
}

export interface AdminSessionActionRequest {
  reason?: string | null
}

export interface AdminSessionActionResponse {
  action: AdminBulkAction
  outcome: ActionOutcome
  /** Known reason codes are enumerated in `ActionReasonCode`; backend may also return additional strings. */
  reason: string | null
  shutdown_confirmed: boolean
  retryable: boolean
  session: AdminSessionItem | null
}

export interface AdminBulkPreviewRequest {
  action: AdminBulkAction
  scope: AdminBulkScope
  session_ids?: string[] | null
  excluded_session_ids?: string[]
  filters?: AdminBulkSessionFilters | null
}

export interface AdminBulkPreviewResponse {
  operation_id: string
  action: AdminBulkAction
  scope: AdminBulkScope
  feature_enabled: boolean
  eligible_count: number
  ineligible_count: number
}

export interface AdminBulkExecuteRequest {
  operation_id: string
  reason?: string | null
}

export interface AdminBulkOperationQuery {
  page?: number
  per_page?: number
  outcome?: ActionOutcome
}

export interface AdminBulkOperationsListQuery {
  active?: boolean
}

export interface AdminBulkOperationListResponse {
  items: AdminBulkOperationResponse[]
}

export interface AdminBulkRetryRequest {
  reason?: string | null
}

export interface AdminBulkCounts {
  completed: number
  pending: number
  skipped: number
  failed: number
}

export interface AdminBulkResultItem {
  session_id: string
  outcome: ActionOutcome
  /** Known reason codes are enumerated in `ActionReasonCode`; backend may also return additional strings. */
  reason: string | null
  shutdown_confirmed: boolean
  retryable: boolean
  status: SessionStatus | null
  revoked: boolean | null
}

export interface AdminBulkOperationResponse {
  operation_id: string
  action: AdminBulkAction
  scope: AdminBulkScope
  feature_enabled: boolean
  counts: AdminBulkCounts
  results: AdminBulkResultItem[]
  total_results: number
  page: number
  per_page: number
  total_pages: number
}
