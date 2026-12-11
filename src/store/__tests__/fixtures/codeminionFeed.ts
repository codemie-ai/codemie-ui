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

import { vi } from 'vitest'

import type { HistoryRef } from '@/types/entity/conversation'
import type {
  ConversationFrame,
  ConversationState,
  ConversationStateItem,
  DecisionItem,
  FrameOrigin,
  PendingDecision,
  TurnFramesItem,
} from '@/types/entity/conversationStream'

export const frame = (parts: Partial<ConversationFrame> = {}): ConversationFrame => ({
  thought: null,
  generated_chunk: '',
  generated: null,
  last: false,
  ...parts,
})

type Thought = NonNullable<ConversationFrame['thought']>

export const thought = (id: string, parts: Partial<Thought> = {}): Thought => ({
  id,
  author_name: 'Tool',
  author_type: 'Tool',
  message: '',
  in_progress: true,
  error: false,
  children: [],
  metadata: {},
  ...parts,
})

/**
 * A `turn_frames` item of the events stream, as the backend writes it for any assistant kind: the
 * frames belong to the history entry `ref`, and each one has the stable `frame_id` `<source>:<seq>:<i>`
 * unless the test gives its own (or `null` for none)
 */
export const turnFrames = (
  ref: HistoryRef,
  seq: number,
  frames: ConversationFrame[],
  origin: FrameOrigin = ref.kind === 'codeminion' ? 'agent' : 'assistant'
): TurnFramesItem => ({
  type: 'turn_frames',
  source: ref.kind,
  history_ref: ref,
  seq,
  time: '2026-12-03T10:00:00.000Z',
  kind: ref.kind === 'codeminion' ? 'agent.update' : 'frames',
  origin,
  chat: frames.map((item, index) =>
    item.frame_id === undefined ? { ...item, frame_id: `${ref.kind}:${seq}:${index}` } : item
  ),
})

export const conversationState = (
  reply: string,
  overrides: Partial<ConversationState> = {}
): ConversationStateItem => ({
  type: 'conversation_state',
  state: { reply, can_stop: reply === 'running', input: 'message', sources: {}, ...overrides },
})

export const decisionItem = (item: PendingDecision): DecisionItem => ({ type: 'decision', item })

/** A CodeMinion approval as the feed's decision item */
export const minionDecision = (
  approvalId: string,
  state: PendingDecision['state'] = 'pending'
): PendingDecision => ({
  item_id: `codeminion:${approvalId}`,
  requested_by: { kind: 'codeminion', id: 'cm-1', name: 'CodeMinion' },
  card: { pending_tool_call_id: approvalId, tool_name: 'git_push', tool_args: {} },
  access: 'write',
  state,
  updated_at: '2026-11-22T10:00:00.000Z',
})

/** The events stream client of a test chat: it never opens a connection, the test dispatches itself */
export const createEventsClient = () => ({
  events: vi.fn(
    () =>
      new Promise<Response>(() => {
        // Never opens: the test delivers the events itself
      })
  ),
  decide: vi.fn(),
  stop: vi.fn(async () => undefined),
})
