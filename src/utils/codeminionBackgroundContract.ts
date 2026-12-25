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
  BackgroundDeliveryItem,
  BackgroundDeliveryMeta,
  BackgroundTaskMeta,
  BackgroundTaskState,
  Thought,
} from '@/types/entity/conversation'

/** Thought id prefix emitted by the backend for autonomous background delivery wrapper thoughts. */
export const BACKGROUND_DELIVERY_ID_PREFIX = 'agent:bg-turn:'

const MAX_META_TOKEN_LEN = 128

const KNOWN_BACKGROUND_STATES = new Set<BackgroundTaskState>([
  'running',
  'completed',
  'failed',
  'stopped',
  'unknown',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isBoundedToken = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_META_TOKEN_LEN

const parseTaskState = (value: unknown): BackgroundTaskState | null => {
  if (!isBoundedToken(value)) return null
  if (KNOWN_BACKGROUND_STATES.has(value as BackgroundTaskState)) {
    return value as BackgroundTaskState
  }
  // Forward-compatible: unknown non-running states degrade to 'unknown' ("Ended")
  return 'unknown'
}

const parseExitCode = (value: unknown): { ok: true; value: number | null } | { ok: false } => {
  if (value === null || value === undefined) return { ok: true, value: null }
  if (typeof value === 'number' && Number.isFinite(value)) return { ok: true, value }
  return { ok: false }
}

/**
 * Extracts validated `background_task` metadata from a thought, or null when absent/malformed.
 * Accepts any bounded non-empty `kind` and `stop_reason`, and degrades unknown non-running
 * `state` values to `'unknown'` for forward compatibility.
 */
export const backgroundTaskMeta = (
  thought?: Pick<Thought, 'metadata'> | null
): BackgroundTaskMeta | null => {
  const raw = thought?.metadata?.background_task
  if (!isRecord(raw)) return null
  const state = parseTaskState(raw.state)
  if (!isBoundedToken(raw.task_id) || !isBoundedToken(raw.kind) || !state) return null
  const exitCode = parseExitCode(raw.exit_code)
  if (!exitCode.ok) return null

  const meta: BackgroundTaskMeta = {
    task_id: raw.task_id,
    kind: raw.kind,
    state,
    exit_code: exitCode.value,
  }
  if (isBoundedToken(raw.stop_reason)) meta.stop_reason = raw.stop_reason
  return meta
}

const parseDeliveryItem = (raw: unknown): BackgroundDeliveryItem | null => {
  if (!isRecord(raw) || !isBoundedToken(raw.delivery_id)) return null
  const item: BackgroundDeliveryItem = { delivery_id: raw.delivery_id }
  if (isBoundedToken(raw.task_id)) item.task_id = raw.task_id
  if (isBoundedToken(raw.task_kind)) item.task_kind = raw.task_kind
  if (typeof raw.event_id === 'string') item.event_id = raw.event_id
  return item
}

/**
 * Extracts validated `background_delivery` metadata from a thought, or null when absent/malformed.
 * Requires only `delivery_id` so duplicate-delivery suppression works even when optional backend
 * fields (`task_id`, `kind`, `continuing`) are omitted.
 */
export const backgroundDeliveryMeta = (
  thought?: Pick<Thought, 'metadata'> | null
): BackgroundDeliveryMeta | null => {
  const raw = thought?.metadata?.background_delivery
  if (!isRecord(raw) || !isBoundedToken(raw.delivery_id)) return null

  const meta: BackgroundDeliveryMeta = { delivery_id: raw.delivery_id }
  if (isBoundedToken(raw.task_id)) meta.task_id = raw.task_id
  if (isBoundedToken(raw.kind)) meta.kind = raw.kind
  if (typeof raw.continuing === 'boolean') meta.continuing = raw.continuing
  if (typeof raw.event_id === 'string' || raw.event_id === null) {
    meta.event_id = raw.event_id
  }
  if (Array.isArray(raw.deliveries)) {
    meta.deliveries = raw.deliveries
      .map(parseDeliveryItem)
      .filter((item): item is BackgroundDeliveryItem => item !== null)
  }
  return meta
}

export const isBackgroundStep = (thought?: Pick<Thought, 'metadata'> | null): boolean =>
  backgroundTaskMeta(thought) !== null

export const isBackgroundRunning = (
  thought?: Pick<Thought, 'metadata' | 'in_progress' | 'aborted' | 'error'> | null
): boolean => {
  const meta = backgroundTaskMeta(thought)
  return (
    meta !== null &&
    meta.state === 'running' &&
    Boolean(thought?.in_progress) &&
    !thought?.aborted &&
    !thought?.error
  )
}

export const isBackgroundDelivery = (thought?: Pick<Thought, 'metadata'> | null): boolean =>
  backgroundDeliveryMeta(thought) !== null

/** True when a conversation frame or thought carries `metadata.session_terminal === true`. */
export const isSessionTerminalFrame = (
  frame?: {
    thought?: Pick<Thought, 'metadata'> | null
    metadata?: Record<string, unknown>
  } | null
): boolean =>
  frame?.thought?.metadata?.session_terminal === true || frame?.metadata?.session_terminal === true

export const isTerminalBackgroundState = (state: BackgroundTaskState): boolean =>
  state !== 'running'

export const isTerminalBackgroundMeta = (meta: BackgroundTaskMeta | null): boolean =>
  meta !== null && isTerminalBackgroundState(meta.state)

export const isTerminalBackgroundUpdate = (
  incoming: Partial<Thought>,
  meta: BackgroundTaskMeta | null
): boolean => isTerminalBackgroundMeta(meta) || Boolean(incoming.aborted) || Boolean(incoming.error)
