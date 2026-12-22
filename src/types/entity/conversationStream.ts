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

import type { ToolCallAction } from '@/types/chatGeneration'
import type { HistoryRef } from '@/types/entity/conversation'

/** Who stored the event an events-stream item shows: `agent` is untrusted, `gateway` verified by CodeMie */
export type EventOrigin = 'agent' | 'gateway' | 'backend' | 'user' | 'platform'

/**
 * Who produced a turn's frames (the `turn_frames` item's `origin`), stamped on their thoughts:
 * `agent` is untrusted, `gateway` verified by CodeMie, `assistant` an assistant's own frame
 */
export type FrameOrigin = 'agent' | 'gateway' | 'user' | 'platform' | 'assistant'

/** One chat frame of a turn (`StreamedGenerationResult` shape), on the send stream and on `/events` */
export interface ConversationFrame {
  thought: {
    id: string
    /** The thought this one nests under; null or absent is top level */
    parent_id?: string | null
    input_text?: string
    interrupted?: boolean
    aborted?: boolean
    author_name: string
    author_type: string
    message: string
    in_progress: boolean
    error: boolean
    children: unknown[]
    metadata: Record<string, unknown>
  } | null
  generated_chunk: string
  generated: string | null
  last: boolean
  a2ui?: unknown
  /** A failed generation, as an assistant chat's last chunk reports it (`llm.refused`) */
  success?: boolean
  execution_error?: string | null
  error_details?: unknown
  /** Stable identity of a stored frame (`<source>:<seq>:<index>`): the same on every stream and replay */
  frame_id?: string | null
}

/** One stored event's chat frames, for the history entry `history_ref` */
export interface TurnFramesItem {
  type: 'turn_frames'
  /** The live source (`assistant`; other sources plug in under their own name) */
  source: string
  /** The history entry these frames belong to (§7.3) */
  history_ref?: HistoryRef | null
  seq: number
  time: string
  /** The stored event's kind (`agent.update`, `approval.requested`, ...) */
  kind: string
  /** An `EventOrigin`, or a value a newer backend adds */
  origin: string
  chat: ConversationFrame[]
}

/** One source's slice of the conversation state; the values are the backend's (§8.4) */
export interface ConversationSourceState {
  reply: string
  can_stop: boolean
  /** null: the source has no opinion */
  input: string | null
  status: string | null
  /** The source's own stop phase; the UI reads the merged one on `ConversationState` */
  stop_phase?: ConversationStopPhase | null
  /** The source's own detail: private to that source's own views */
  detail?: object | null
}

/** A pending stop: `after_step` runs when the current step ends, `stopping` is under way (§8.4) */
export type ConversationStopPhase = 'after_step' | 'stopping'

/** The conversation's state (§8.4): who is replying, whether it can be stopped, what input it takes */
export interface ConversationState {
  reply: string
  can_stop: boolean
  input: string
  /** The strongest stop phase across sources (`stopping` > `after_step`); null when no stop is pending */
  stop_phase?: ConversationStopPhase | null
  /** Rises when the conversation's history is emptied; a higher value than the last seen means reload */
  reset_epoch?: number
  sources: Record<string, ConversationSourceState>
}

export interface ConversationStateItem {
  type: 'conversation_state'
  state: ConversationState
}

/** The card of a waiting tool call (`ToolCallPendingEvent`) */
export interface PendingDecisionCard {
  pending_tool_call_id: string
  tool_name: string
  tool_args: Record<string, unknown>
  display_name?: string | null
  history_index?: number | null
  original_user_message?: string
  all_tool_call_ids?: string[]
  location?: { parent_thought_id: string } | null
}

/** `cancelled`: the session stopped before the decision was used */
export type PendingDecisionState =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'closed'
  | 'cancelled'

/** One tool call waiting on the user, the same shape for every source */
export interface PendingDecision {
  /** Opaque (the decision's row id); sent back unchanged to decide, never derived from a step or card */
  item_id: string
  requested_by: {
    /** A free string (`assistant`, later other sources) */
    kind: string
    id: string
    name: string
    path?: { kind: string; id: string }[]
  }
  card: PendingDecisionCard
  access?: 'read' | 'write' | 'unknown'
  /** The request preview, on the owner's events stream only */
  preview?: string | null
  state: PendingDecisionState
  decision_scope?: 'once'
  updated_at: string
}

export interface DecisionItem {
  type: 'decision'
  item: PendingDecision
}

/** One item of `GET /v1/conversations/{id}/events`: the SSE event's `event:` is its `type` */
export type ConversationEvent = TurnFramesItem | ConversationStateItem | DecisionItem

export interface DecideRequest {
  item_id: string
  action: ToolCallAction
  scope: 'once'
}
