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

/**
 * Per-behaviour rows of a chat, picked by the kind of its assistants: listening, model presentation
 * and Clear. It holds the one `AssistantType.CODEMINION` test for chat-wide rules; it imports
 * constants and types only, so stores and hooks can both use it without a cycle.
 */

import { AssistantType } from '@/constants/assistants'
import type { AssistantData, Conversation } from '@/types/entity/conversation'
import type { ConversationState } from '@/types/entity/conversationStream'

type Assistants = readonly Pick<AssistantData, 'type'>[] | null | undefined

/**
 * `any` / `every` assistant of the chat is a CodeMinion; neither when `enabled` (the flag) is off.
 * Each behaviour reads one of them (the chat's initial assistant is the one `initialAssistantId` names):
 * - listen (`listenPolicy`, with its reconnect backoff cap): any
 * - live state on a read (`asksLiveState`): any
 * - model presentation (`modelPresentation`): every
 * - Clear (`clearPolicy`): initial
 * - `sessionStatus`: any, `codeminionConfig`: every; `useAssistantFeatures` folds them from the
 *   CodeMinion row of its feature table, so they are defined there, not here
 */
export const codeMinionKind = (
  assistants: Assistants,
  enabled = true
): { any: boolean; every: boolean } => {
  const list = enabled ? assistants ?? [] : []
  const isCodeMinion = (assistant: Pick<AssistantData, 'type'>) =>
    assistant.type === AssistantType.CODEMINION
  return {
    any: list.some(isCodeMinion),
    every: list.length > 0 && list.every(isCodeMinion),
  }
}

/**
 * Whether a read of the chat asks for its live state (`include_live`): only a chat with a CodeMinion, with
 * the feature flag on. Any other chat reads exactly as without CodeMinions.
 */
export const asksLiveState = (assistants: Assistants, enabled: boolean): boolean =>
  codeMinionKind(assistants, enabled).any

export interface ListenPolicy {
  /** Whether the events stream stays open though no reply runs */
  listensWhileIdle: (state: Pick<ConversationState, 'input'> | null | undefined) => boolean
  backoffMaxMs: number
}

const BACKOFF_MAX_MS = 30_000
/**
 * The cap of a CodeMinion chat, whose other tabs follow within 15 s after a reconnect: `delayReopen`
 * caps the wait plus its jitter at 4 s and the failure backoff has the same cap, so with the 10 s state
 * read (STATE_READ_TIMEOUT_MS) the total stays under 15 s. A longer server `Retry-After` is honoured.
 */
const CODEMINION_BACKOFF_MAX_MS = 4_000

const REGULAR_LISTEN: ListenPolicy = {
  listensWhileIdle: () => false,
  backoffMaxMs: BACKOFF_MAX_MS,
}

/** A CodeMinion chat listens while its session is not closed (it may have none or a stopped one) */
const CODEMINION_LISTEN: ListenPolicy = {
  listensWhileIdle: (state) => !!state && state.input !== 'closed',
  backoffMaxMs: CODEMINION_BACKOFF_MAX_MS,
}

/** Any CodeMinion decides; with the feature flag off every chat gets the regular row */
export const listenPolicy = (assistants: Assistants, enabled: boolean): ListenPolicy =>
  codeMinionKind(assistants, enabled).any ? CODEMINION_LISTEN : REGULAR_LISTEN

/** How a chat presents its default model */
export interface ModelPresentation {
  /** With no model picked, the chat shows the one it runs on */
  showsEffectiveModel: boolean
  offersRecommended: boolean
  /** A pick the project's model list no longer has is cleared, saying so; else it is kept */
  fallsBackFromUnavailablePick: boolean
}

export const REGULAR_PRESENTATION: ModelPresentation = {
  showsEffectiveModel: false,
  offersRecommended: true,
  fallsBackFromUnavailablePick: true,
}

const CODEMINION_PRESENTATION: ModelPresentation = {
  showsEffectiveModel: true,
  offersRecommended: false,
  // The backend refuses the send and the draft is kept
  fallsBackFromUnavailablePick: false,
}

/** The CodeMinion row only when every assistant is one and the feature flag is on */
export const modelPresentation = (assistants: Assistants, enabled: boolean): ModelPresentation =>
  codeMinionKind(assistants, enabled).every ? CODEMINION_PRESENTATION : REGULAR_PRESENTATION

/** The model the chat's selector shows: the stored pick, else the effective model of a kind that shows it */
export const resolveShownModel = (
  chat: Pick<Conversation, 'llmModel' | 'effectiveModel'> | null | undefined,
  presentation: ModelPresentation
): string | null => {
  const fallback = presentation.showsEffectiveModel ? chat?.effectiveModel : null
  return chat?.llmModel ?? fallback ?? null
}

/** What Clear says */
export interface ClearPolicy {
  message: string
  points: readonly string[]
}

export const REGULAR_CLEAR_POLICY: ClearPolicy = {
  message: 'Are you sure you want to clear this conversation? This action cannot be undone.',
  points: [],
}

const CODEMINION_CLEAR_POLICY: ClearPolicy = {
  message: 'Are you sure you want to clear this conversation?',
  points: [
    'The chat history is emptied.',
    'The next message starts a new agent session.',
    'Sandbox files stay.',
    'The share link stays.',
  ],
}

/** The chat's initial assistant (the one `initialAssistantId` names) decides, while the feature flag is on */
export const clearPolicy = (
  assistants: readonly Pick<AssistantData, 'id' | 'type'>[] | null | undefined,
  initialAssistantId: string | null | undefined,
  enabled: boolean
): ClearPolicy => {
  const initial = assistants?.filter((assistant) => assistant.id === initialAssistantId)
  return codeMinionKind(initial, enabled).any ? CODEMINION_CLEAR_POLICY : REGULAR_CLEAR_POLICY
}
