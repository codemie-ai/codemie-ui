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

import type { BackgroundStopReason, BackgroundTaskMeta, Thought } from '@/types/entity/conversation'
import type { FrameOrigin } from '@/types/entity/conversationStream'

import { backgroundTaskMeta, isTerminalBackgroundState } from './codeminionBackgroundContract'

export {
  BACKGROUND_DELIVERY_ID_PREFIX,
  backgroundDeliveryMeta,
  backgroundTaskMeta,
  isBackgroundDelivery,
  isBackgroundRunning,
  isBackgroundStep,
  isSessionTerminalFrame,
  isTerminalBackgroundMeta,
  isTerminalBackgroundState,
  isTerminalBackgroundUpdate,
} from './codeminionBackgroundContract'

/** CodeMinion step ids: one module owns the grammar the store and the thought view read */

// The agent's text run between its steps (§7.3), and a subagent's or a process's own, under its parent
export const AGENT_TEXT_ID = /^agent:text:\d+$/
export const NESTED_TEXT_ID = /:text:\d+$/

// A setup step's output is a log: it folds as a long tool output does
export const SETUP_ID = /^setup(:|$)/

/** Max accumulated background step message length (64 KiB tail), matching server fold bounds. */
export const BACKGROUND_MESSAGE_MAX_CHARS = 64 * 1024

const GATEWAY_MARKS = ['✓', '✗'] as const
export type GatewayMark = (typeof GATEWAY_MARKS)[number]

/** A gateway record's title split from the ✓ or ✗ it ends with; null when it ends with neither */
export const splitGatewayMark = (name: string): { title: string; mark: GatewayMark } | null => {
  const mark = GATEWAY_MARKS.find((candidate) => name.endsWith(candidate))
  return mark ? { title: name.slice(0, -mark.length).trimEnd(), mark } : null
}

const GENERIC_BACKGROUND_AUTHORS = new Set([
  'Tool',
  'Background task',
  'Background command',
  'Background subagent',
  'Background monitor',
])

/** True when a thought id + frame origin may carry or promote `background_task` / `background_delivery` metadata. */
export const canAcceptBackgroundMeta = (
  thoughtId: string | undefined,
  source?: FrameOrigin
): boolean => source === 'gateway' || Boolean(thoughtId?.startsWith('agent:'))

/**
 * Strips untrusted `background_task` and `background_delivery` metadata from a brand-new thought
 * (and its descendants) when its id/origin cannot carry background metadata.
 */
export const stripUntrustedBackgroundMeta = (
  thought: Partial<Thought>,
  source?: FrameOrigin
): void => {
  const effectiveSource = source ?? thought.source
  if (
    !canAcceptBackgroundMeta(thought.id, effectiveSource) &&
    thought.metadata &&
    ('background_task' in thought.metadata || 'background_delivery' in thought.metadata)
  ) {
    const { background_task: _t, background_delivery: _d, ...rest } = thought.metadata
    thought.metadata = rest
  }
  thought.children?.forEach((child) => stripUntrustedBackgroundMeta(child, source))
}

/** Merges `background_task` metadata keeping `task_id` and `kind` immutable once established. */
export const mergeBackgroundTaskMeta = (
  existingMeta: BackgroundTaskMeta | null,
  incomingMeta: BackgroundTaskMeta | null
): BackgroundTaskMeta | null => {
  if (!existingMeta || !incomingMeta) return existingMeta ?? incomingMeta
  return {
    ...existingMeta,
    ...incomingMeta,
    task_id: existingMeta.task_id,
    kind: existingMeta.kind,
  }
}

const truncateTail = (text: string, maxChars: number): string =>
  text.length > maxChars ? text.slice(text.length - maxChars) : text

/**
 * Bounded newline-delimited message accumulation for background steps, matching `codemie`'s
 * server fold: joins non-empty chunks with `"\n"`, deduplicates identical consecutive text,
 * and caps total length to the 64 KiB tail. Never wipes prior output on terminal updates.
 */
export const appendBackgroundMessage = (existing = '', incoming = ''): string => {
  if (!incoming) return existing
  if (!existing) return truncateTail(incoming, BACKGROUND_MESSAGE_MAX_CHARS)
  if (existing === incoming || existing.endsWith(`\n${incoming}`)) return existing
  return truncateTail(`${existing}\n${incoming}`, BACKGROUND_MESSAGE_MAX_CHARS)
}

/** Replaces an absent or generic background author name with a more specific incoming name. */
export const resolveBackgroundAuthorName = (
  existingName?: string,
  incomingName?: string
): string | undefined => {
  if (!existingName || GENERIC_BACKGROUND_AUTHORS.has(existingName)) {
    return incomingName && !GENERIC_BACKGROUND_AUTHORS.has(incomingName)
      ? incomingName
      : existingName || incomingName
  }
  return existingName
}

/**
 * Closes a running background step from host-origin state (`stopped` or `unknown`).
 * Sets `aborted: true` on `'stopped'` (session-terminal closure, matching server fold) and
 * leaves `aborted` untouched on `'unknown'` (e.g. sleeping). Already-terminal and non-background
 * steps are left untouched.
 */
export const closeBackgroundStep = (
  thought: Thought,
  state: 'stopped' | 'unknown' = 'stopped',
  stopReason?: BackgroundStopReason
): boolean => {
  const meta = backgroundTaskMeta(thought)
  if (!meta) return false
  if (isTerminalBackgroundState(meta.state)) {
    thought.in_progress = false
    return false
  }

  const nextMeta: BackgroundTaskMeta = {
    ...meta,
    state,
    ...(stopReason ? { stop_reason: stopReason } : {}),
  }
  thought.in_progress = false
  if (state === 'stopped') thought.aborted = true
  thought.metadata = {
    ...thought.metadata,
    background_task: nextMeta,
  }
  return true
}
