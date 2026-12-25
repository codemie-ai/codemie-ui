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

import { proxy } from 'valtio'

import type { ConversationState } from '@/types/entity/conversationStream'
import { codeminionDetail, isSessionStopped } from '@/utils/codeminionChat'

/** Shared monotonic order clock for state reads, SSE state events, and local stops. */
let stateOrderClock = 0
export const nextStateOrder = (): number => {
  stateOrderClock += 1
  return stateOrderClock
}

interface OptimisticStop {
  generation: number | null
  order: number
}

/**
 * Local optimistic-stop marker per chat, holding both the session `generation` (if known) and
 * the local order token at the moment Stop was triggered. Cleared automatically once ordered
 * `conversationStateStore` delivers a confirmed stopping/stopped state, a live non-stopped state
 * not predating the stop, or an advancing `generation`.
 */
const optimisticStops = new Map<string, OptimisticStop>()

const isLiveNonStopped = (state: ConversationState): boolean =>
  (state.reply === 'running' || state.reply === 'waiting') &&
  state.stop_phase !== 'stopping' &&
  !isSessionStopped(state)

const shouldClearOptimisticStop = (
  stoppedGen: number | null,
  state: ConversationState
): boolean => {
  if (state.stop_phase === 'stopping' || isSessionStopped(state)) return true
  const incomingGen = codeminionDetail(state).generation ?? null
  if (stoppedGen !== null && incomingGen !== null) {
    return incomingGen > stoppedGen
  }
  return isLiveNonStopped(state)
}

interface ConversationStateStore {
  /** The latest `conversation_state` per chat; the latest one wins */
  byChat: Record<string, ConversationState>
  apply: (chatId: string, state: ConversationState) => void
  get: (chatId: string) => ConversationState | undefined
  markOptimisticStop: (chatId: string) => void
  clearOptimisticStop: (chatId: string) => void
  /** True when a `GET /state` issued at `issuedOrder` predates an active local stop. */
  isStaleBeforeStop: (chatId: string, issuedOrder: number) => boolean
  isStopped: (chatId: string) => boolean
}

/** The conversation state the events stream reported, for the badge, Stop and the prompt */
export const conversationStateStore = proxy<ConversationStateStore>({
  byChat: {},

  apply(chatId, state) {
    const stop = optimisticStops.get(chatId)
    if (stop && shouldClearOptimisticStop(stop.generation, state)) {
      optimisticStops.delete(chatId)
    }
    conversationStateStore.byChat[chatId] = state
  },

  get(chatId) {
    return conversationStateStore.byChat[chatId]
  },

  markOptimisticStop(chatId) {
    const generation = codeminionDetail(conversationStateStore.byChat[chatId]).generation ?? null
    optimisticStops.set(chatId, { generation, order: nextStateOrder() })
  },

  clearOptimisticStop(chatId) {
    optimisticStops.delete(chatId)
  },

  isStaleBeforeStop(chatId, issuedOrder) {
    const stop = optimisticStops.get(chatId)
    return stop !== undefined && issuedOrder < stop.order
  },

  isStopped(chatId) {
    const state = conversationStateStore.byChat[chatId]
    return (
      optimisticStops.has(chatId) || state?.stop_phase === 'stopping' || isSessionStopped(state)
    )
  },
})
