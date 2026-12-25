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

import { findCreatedSurfaceIds } from '@/a2ui/envelopes'
import type { A2uiEnvelope } from '@/a2ui/types'
import { StatusEnum, type StatusType } from '@/components/StatusBadge/StatusBadge'
import { MONTHLY_QUOTA_COPY } from '@/constants'
import { messageFeatures } from '@/pages/chat/hooks/useAssistantFeatures'
import type { ConversationState } from '@/types/entity/conversationStream'
import { findQuestionHeaders } from '@/utils/codeminionCards'

export type CodeMinionPromptMode = 'send' | 'continue' | 'blocked'

export interface ConversationStateInfo {
  label: string
  badge: StatusType
  promptMode: CodeMinionPromptMode
}

const WORKING: ConversationStateInfo = {
  label: 'Working',
  badge: StatusEnum.InProgress,
  promptMode: 'send',
}
const AWAITING_ANSWER: ConversationStateInfo = {
  label: 'Waiting for an answer',
  badge: StatusEnum.Pending,
  promptMode: 'send',
}

/** The one table behind the header badge and the prompt mode, keyed by `reply:input` (§8.4) */
export const STATE_INFO: Record<string, ConversationStateInfo> = {
  'running:message': WORKING,
  'running:answer': WORKING,
  'waiting:message': { label: 'Waiting', badge: StatusEnum.Pending, promptMode: 'send' },
  'waiting:answer': AWAITING_ANSWER,
  'idle:message': { label: 'Idle', badge: StatusEnum.NotStarted, promptMode: 'send' },
  'idle:answer': AWAITING_ANSWER,
  'idle:continue': { label: 'Stopped', badge: StatusEnum.Warning, promptMode: 'continue' },
  'idle:closed': { label: 'Closed', badge: StatusEnum.Error, promptMode: 'blocked' },
}

const UNKNOWN_STATE: ConversationStateInfo = {
  label: 'Unknown',
  badge: StatusEnum.NotStarted,
  promptMode: 'send',
}

export const stateInfo = (
  state: Pick<ConversationState, 'reply' | 'input'> | null | undefined
): ConversationStateInfo => (state && STATE_INFO[`${state.reply}:${state.input}`]) || UNKNOWN_STATE

/** The CodeMinion source's own detail; read only for CodeMinion text */
export interface CodeMinionDetail {
  session_id?: string
  generation?: number
  phase?: string
  failure?: { reason?: string; message?: string } | null
  continue_until?: string | null
  stop_reason?: string | null
  limit_scope?: 'project' | 'member' | null
  active_background_tasks?: number
  /** Sent only with `stop_reason: 'limit'`: true when an unapplied answer is stored for the session */
  answer_saved?: boolean
  recovery?: { snapshot_time?: string | null; recovered_at?: string | null } | null
  /** Host detail text only: it never drives a label, the feed's `reply`/`input` do */
  agent?: {
    state?: string
    turn?: string
    input_message_id?: string | null
    open_question_ids?: string[]
  } | null
}

/** What a stopped session says for a `stop_reason` that has its own text */
export const STOP_REASON_TEXT: Record<string, string> = {
  limit: 'The session stopped because a compute limit was reached.',
}

export const limitStopMessage = (detail?: Pick<CodeMinionDetail, 'limit_scope'> | null): string => {
  const scope = detail?.limit_scope
  if (scope === 'project' || scope === 'member') return MONTHLY_QUOTA_COPY[scope]
  return STOP_REASON_TEXT.limit
}

export const codeminionDetail = (state: ConversationState | null | undefined): CodeMinionDetail => {
  const detail = state?.sources?.codeminion?.detail
  return detail && typeof detail === 'object' ? (detail as CodeMinionDetail) : {}
}

const isLiveState = (state: ConversationState | null | undefined): boolean =>
  state?.reply === 'running' || state?.reply === 'waiting'

/** True when the session is stopped (`continue`, `closed`, or `stop_reason: 'limit'`) */
export const isSessionStopped = (state: ConversationState | null | undefined): boolean =>
  state?.input === 'closed' ||
  state?.input === 'continue' ||
  codeminionDetail(state).stop_reason === 'limit'

export type CodeMinionLifecycleKind = 'sleeping' | 'waking' | 'recovering' | 'recovered'
export interface CodeMinionLifecycle {
  kind: CodeMinionLifecycleKind
  snapshotTime: string | null
}

/** Backend-owned lifecycle from the source `status` + `detail.recovery`; null means "render as today" */
export const codeminionLifecycle = (
  state: ConversationState | null | undefined
): CodeMinionLifecycle | null => {
  const status = state?.sources?.codeminion?.status
  const { recovery } = codeminionDetail(state)
  const snapshotTime = recovery?.snapshot_time ?? null
  if (status === 'sleeping' || status === 'waking') return { kind: status, snapshotTime: null }
  if (status === 'recovering') return { kind: 'recovering', snapshotTime }
  if (recovery?.recovered_at && stateInfo(state).promptMode === 'send') {
    return { kind: 'recovered', snapshotTime }
  }
  return null
}

/** True when the CodeMinion session is asleep, not live, and not stopped */
export const isSessionSleeping = (state: ConversationState | null | undefined): boolean =>
  codeminionLifecycle(state)?.kind === 'sleeping' && !isLiveState(state) && !isSessionStopped(state)

/** A CodeMinion question is open: the chat's latest entry waits on the user's answer */
export const isQuestionOpen = (state: ConversationState | null | undefined): boolean =>
  state?.sources?.codeminion?.input === 'answer'

/** True when the message's own assistant is a CodeMinion (its step view), whatever the feature flag says. */
export const isCodeMinionMessage = (
  chat: Parameters<typeof messageFeatures>[0],
  message: Parameters<typeof messageFeatures>[1]
): boolean => messageFeatures(chat, message).stepView === 'codeminion'

interface TargetMessage {
  assistantId?: string
  a2uiEnvelopes?: readonly A2uiEnvelope[] | null
}

type TargetChat<M extends TargetMessage> = Parameters<typeof messageFeatures>[0] & {
  history?: readonly (readonly M[])[]
}

/** The card the open question waits on: the entry holding it and the card's surface */
export interface OpenQuestionTarget<M extends TargetMessage = TargetMessage> {
  entry: M
  surfaceId: string
}

/**
 * The card bound to the open CodeMinion question: the latest question-shaped card of the chat's
 * newest entry, while that entry is a CodeMinion message and a question is open. The feed has no
 * question id, so position and owner stand in for it; the feature flag plays no part.
 */
export const openQuestionTarget = <M extends TargetMessage>(
  chat: TargetChat<M> | null | undefined,
  state: ConversationState | null | undefined
): OpenQuestionTarget<M> | null => {
  if (!chat || !isQuestionOpen(state)) return null
  const entry = chat.history?.at(-1)?.at(-1)
  if (!entry?.a2uiEnvelopes || !isCodeMinionMessage(chat, entry)) return null
  const { a2uiEnvelopes } = entry
  const surfaceId = findCreatedSurfaceIds(a2uiEnvelopes).findLast(
    (id) => findQuestionHeaders(a2uiEnvelopes, id).length > 0
  )
  return surfaceId ? { entry, surfaceId } : null
}
