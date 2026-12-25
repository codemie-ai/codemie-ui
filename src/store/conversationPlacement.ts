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
 * Placement of live frames by `history_ref` (§11.1), for every assistant kind.
 *
 * `place(chatId, ref, apply)` returns:
 * - the `ChatMessage` whose `entryKey` equals `ref`: apply the frames to it now;
 * - `'held'`: no entry has the key yet. `apply` is queued and called with the entry once a key
 *   refresh (GET the chat, merge keys in place; append the entry when this tab has not loaded it)
 *   or a retry (immediate when a state event or concurrent follow-up arrived mid-refresh, or
 *   via a single bounded fallback timer) places it.
 *   Held frames keep their order and come before any later frame of the same key;
 * - `dropped`: the key stayed unmatched after its refresh and retry; the frames are dropped.
 *
 * No entry adopts a key from the events stream: it places frames only by the keys the history, a
 * refresh, or a send or decide stream (`keyEntry`, from its first line's `history_ref`) gives.
 */

import { chatsStore } from '@/store/chats'
import type { ChatMessage, Conversation, HistoryRef, Thought } from '@/types/entity/conversation'
import type { ConversationFrame, ConversationState } from '@/types/entity/conversationStream'
import api from '@/utils/api'
import {
  isAssistantOnlyEntry,
  serverHistoryIndexOf,
  transformChatBEtoFE,
} from '@/utils/chatHelpers'
import { isSessionStopped } from '@/utils/codeminionChat'
import { backgroundDeliveryMeta } from '@/utils/codeminionSteps'
import { walkThoughts } from '@/utils/thoughtTree'

import { conversationStateStore } from './conversationState'
import { onConversationDetach, sendEnded } from './conversationStream'
import { resetEpoch } from './resetEpoch'
import { HISTORY_READ_TIMEOUT_MS, withDeadline } from './utils/deadline'

/** Exceeds the backend's 1s async history-write lock-retry window so fast follow-ups never strand. */
export const FALLBACK_RETRY_DELAY_MS = 1_500

/** Where an events item's frames went: onto an entry, held until a refresh, or dropped */
export type PlaceResult =
  | { status: 'placed'; entry: ChatMessage }
  | { status: 'held' }
  | { status: 'dropped' }

interface Held {
  ref: HistoryRef
  apply: Array<(message: ChatMessage) => void>
  /** `refreshing`: GET in flight; `unmatched`: refreshed, awaiting retry; `dropped`: gave up */
  status: 'refreshing' | 'unmatched' | 'dropped'
  /** Whether the retry refresh has already been attempted */
  retried: boolean
  /** Set when a state event or concurrent follow-up arrived while a refresh was in flight */
  pendingRetry: boolean
  /** Single bounded fallback retry timer so an unmatched follow-up never strands permanently */
  fallbackTimer?: ReturnType<typeof setTimeout>
}

/** Per chat, per `kind:ref` */
const held = new Map<string, Map<string, Held>>()
/** Coalesced in-flight refresh GET per chatId */
const inFlightRefresh = new Map<string, Promise<Conversation | null>>()
/** Entries a refresh added: turns this tab had not loaded */
const appended = new WeakSet<ChatMessage>()
/** Keys a send or decide stream replaced on an entry: frames under them still land on it */
const aliases = new WeakMap<ChatMessage, HistoryRef[]>()
/** Permanently closed pre-stop entry refs per chat: late frames for these entries stay clamped */
const closedPreStopRefs = new Map<string, Set<string>>()

const refKey = (ref: HistoryRef) => `${ref.kind}:${ref.ref}`
const sameRef = (a: HistoryRef | null | undefined, b: HistoryRef) =>
  !!a && a.kind === b.kind && a.ref === b.ref

const toRefString = (ref?: HistoryRef | string | null): string | null => {
  if (!ref) return null
  return typeof ref === 'string' ? ref : refKey(ref)
}

const clearFallbackTimer = (entry: Held): void => {
  if (entry.fallbackTimer !== undefined) {
    clearTimeout(entry.fallbackTimer)
    entry.fallbackTimer = undefined
  }
}

const collectThoughtDeliveryIds = (thoughts: Thought[] | undefined, out: Set<string>): void => {
  walkThoughts(thoughts, (thought) => {
    const meta = backgroundDeliveryMeta(thought)
    if (!meta) return
    out.add(meta.delivery_id)
    meta.deliveries?.forEach((item) => out.add(item.delivery_id))
  })
}

const deliveryIdsOfGroup = (group: ChatMessage[]): Set<string> => {
  const ids = new Set<string>()
  for (const message of group) {
    collectThoughtDeliveryIds(message.thoughts, ids)
  }
  return ids
}

const hasOverlappingDeliveryId = (chat: Conversation, incomingIds: Set<string>): boolean => {
  if (!incomingIds.size) return false
  for (const group of chat.history) {
    const existingIds = deliveryIdsOfGroup(group)
    for (const id of incomingIds) {
      if (existingIds.has(id)) return true
    }
  }
  return false
}

const findChat = (chatId: string): Conversation | null =>
  chatsStore.openedChatsHistory.find((chat) => chat.id === chatId) ??
  (chatsStore.currentChat?.id === chatId ? chatsStore.currentChat : null)

const holdsRef = (message: ChatMessage, ref: HistoryRef): boolean =>
  sameRef(message.entryKey, ref) || !!aliases.get(message)?.some((alias) => sameRef(alias, ref))

const findEntry = (chat: Conversation, ref: HistoryRef): ChatMessage | null => {
  for (const group of chat.history) {
    const entry = group.find((message) => holdsRef(message, ref))
    if (entry) return entry
  }
  return null
}

const heldOf = (chatId: string) => {
  if (!held.has(chatId)) held.set(chatId, new Map())
  return held.get(chatId)!
}

/** Applies a held key's frames if its entry is now loaded; true when placed */
const release = (chatId: string, entry: Held): boolean => {
  const chat = findChat(chatId)
  const message = chat && findEntry(chat, entry.ref)
  if (!message) return false
  clearFallbackTimer(entry)
  heldOf(chatId).delete(refKey(entry.ref))
  // Each held frame applies once, whichever of the refresh or the retry releases it
  const applies = entry.apply
  entry.apply = []
  applies.forEach((apply) => apply(message))
  return true
}

/**
 * Copies the backend's entry keys onto the loaded paired entries at the same server historyIndex,
 * skipping assistant-only entries and unrelated already-keyed entries (replacing an existing key
 * only when it matches the refreshed `ref`, e.g. a resumed pause), and only where both are the
 * same exchange (the same request).
 */
const mergeKeys = (chat: Conversation, fresh: Conversation, ref: HistoryRef) => {
  const loadedByIndex = new Map<number, ChatMessage[]>()
  chat.history.forEach((group, groupIdx) => {
    if (group.some(isAssistantOnlyEntry)) return
    const idx = serverHistoryIndexOf(group, groupIdx)
    if (!loadedByIndex.has(idx)) loadedByIndex.set(idx, group)
  })

  fresh.history.forEach((group, groupIdx) => {
    if (group.some(isAssistantOnlyEntry)) return
    const loaded = loadedByIndex.get(serverHistoryIndexOf(group, groupIdx))
    if (!loaded) return
    group.forEach((freshMessage, i) => {
      const key = freshMessage.entryKey
      const target = loaded[i]
      if (!key || !target || isAssistantOnlyEntry(target) || isAssistantOnlyEntry(freshMessage)) {
        return
      }
      if (findEntry(chat, key)) return
      if (target.entryKey && !sameRef(key, ref)) return
      if ((target.request ?? '') !== (freshMessage.request ?? '')) return
      if (target.entryKey && !sameRef(target.entryKey, key)) {
        aliases.set(target, [...(aliases.get(target) ?? []), { ...target.entryKey }])
      }
      target.entryKey = { ...key }
    })
  })
}

const findExistingGroupForVariant = (
  chat: Conversation,
  group: ChatMessage[]
): ChatMessage[] | undefined =>
  chat.history.find((existing) =>
    existing.some((item) =>
      group.some((freshItem) => freshItem.entryKey && holdsRef(item, freshItem.entryKey))
    )
  )

const findLocalVariant = (
  existingGroup: ChatMessage[],
  freshItem: ChatMessage,
  index: number,
  matchedLocal: Set<ChatMessage>
): ChatMessage | undefined => {
  if (freshItem.entryKey) {
    const key = freshItem.entryKey
    return existingGroup.find((item) => !matchedLocal.has(item) && holdsRef(item, key))
  }
  const candidate = existingGroup[index]
  if (
    candidate &&
    !matchedLocal.has(candidate) &&
    !candidate.entryKey &&
    candidate.request === freshItem.request &&
    candidate.createdAt === freshItem.createdAt
  ) {
    return candidate
  }
  return undefined
}

const mergeGroupVariants = (existingGroup: ChatMessage[], fetchedGroup: ChatMessage[]): boolean => {
  const merged: ChatMessage[] = []
  const matchedLocal = new Set<ChatMessage>()
  let added = false

  for (const [index, freshItem] of fetchedGroup.entries()) {
    const localMatch = findLocalVariant(existingGroup, freshItem, index, matchedLocal)
    if (localMatch) {
      matchedLocal.add(localMatch)
      merged.push(localMatch)
    } else {
      appended.add(freshItem)
      merged.push(freshItem)
      added = true
    }
  }

  for (const localItem of existingGroup) {
    if (!matchedLocal.has(localItem)) merged.push(localItem)
  }

  if (added) {
    existingGroup.splice(0, existingGroup.length, ...merged)
  }
  return added
}

/**
 * Adds the fetched entry holding `ref` when this tab has not loaded it (a turn another tab started,
 * a retry adding new variants to an existing group, or a background follow-up), deduplicated by
 * `entryKey` and target `delivery_id` (`deliveries` too) and inserted sorted by server
 * `historyIndex`. Nothing is added while a send or decide stream feeds an unkeyed entry.
 */
const appendEntry = (
  chat: Conversation,
  fresh: Conversation,
  ref: HistoryRef
): 'appended' | 'duplicate' | 'skipped' => {
  if (findEntry(chat, ref)) return 'skipped'
  const unkeyed = (message: ChatMessage) => sendEnded.isFed(message) && !sendEnded.isKeyed(message)
  if (chat.history.flat().some(unkeyed)) return 'skipped'
  const freshIdx = fresh.history.findIndex((items) =>
    items.some((item) => sameRef(item.entryKey, ref))
  )
  if (freshIdx < 0) return 'skipped'
  const group = fresh.history[freshIdx]
  const targetMessage = group.find((item) => sameRef(item.entryKey, ref))
  if (!targetMessage) return 'skipped'
  if (hasOverlappingDeliveryId(chat, deliveryIdsOfGroup([targetMessage]))) return 'duplicate'

  const existingGroup = findExistingGroupForVariant(chat, group)
  if (existingGroup) {
    return mergeGroupVariants(existingGroup, group) ? 'appended' : 'skipped'
  }

  const incomingIndex = serverHistoryIndexOf(group, freshIdx)
  const insertAt = chat.history.findIndex(
    (existing, idx) => serverHistoryIndexOf(existing, idx) > incomingIndex
  )
  group.forEach((message) => appended.add(message))
  if (insertAt === -1) chat.history.push(group)
  else chat.history.splice(insertAt, 0, group)
  return 'appended'
}

const fetchFresh = (chatId: string): Promise<Conversation | null> => {
  const existing = inFlightRefresh.get(chatId)
  if (existing) return existing
  const promise = (async (): Promise<Conversation | null> => {
    try {
      const data = await withDeadline(
        async (signal) => {
          const response = await api.get(`v1/conversations/${chatId}`, {
            signal,
            params: { include_live: true },
          })
          return response.json()
        },
        HISTORY_READ_TIMEOUT_MS,
        `History read timed out after ${HISTORY_READ_TIMEOUT_MS} ms`
      )
      const sessionStopped = isSessionStopped(
        data?.live?.state ?? conversationStateStore.get(chatId)
      )
      return transformChatBEtoFE(data, { sessionStopped })
    } catch {
      // An unanswered or timed-out refresh leaves the key unmatched; the retry decides
      return null
    }
  })().finally(() => {
    if (inFlightRefresh.get(chatId) === promise) {
      inFlightRefresh.delete(chatId)
    }
  })
  inFlightRefresh.set(chatId, promise)
  return promise
}

const scheduleFallbackRetry = (chatId: string, entry: Held): void => {
  clearFallbackTimer(entry)
  entry.fallbackTimer = setTimeout(() => {
    entry.fallbackTimer = undefined
    if (held.get(chatId)?.get(refKey(entry.ref)) !== entry) return
    if (entry.status !== 'unmatched') return
    retryEntry(chatId, entry)
  }, FALLBACK_RETRY_DELAY_MS)
}

const retryEntry = (chatId: string, entry: Held): void => {
  clearFallbackTimer(entry)
  if (release(chatId, entry)) return
  if (entry.retried) {
    entry.status = 'dropped'
    entry.apply = []
    return
  }
  entry.retried = true
  entry.pendingRetry = false
  entry.status = 'refreshing'
  refresh(chatId, entry)
}

const refresh = async (chatId: string, entry: Held) => {
  const fresh = await fetchFresh(chatId)
  // Ignore if purged or already released while the refresh was in flight
  if (held.get(chatId)?.get(refKey(entry.ref)) !== entry) return
  let outcome: 'appended' | 'duplicate' | 'skipped' = 'skipped'
  if (fresh) {
    const chat = findChat(chatId)
    if (chat) {
      mergeKeys(chat, fresh, entry.ref)
      outcome = appendEntry(chat, fresh, entry.ref)
    }
  }
  if (release(chatId, entry)) return
  if (outcome === 'duplicate') {
    clearFallbackTimer(entry)
    entry.status = 'dropped'
    entry.apply = []
    return
  }
  if (entry.pendingRetry && !entry.retried) {
    retryEntry(chatId, entry)
    return
  }
  if (entry.retried) {
    clearFallbackTimer(entry)
    entry.status = 'dropped'
    entry.apply = []
    return
  }
  entry.status = 'unmatched'
  scheduleFallbackRetry(chatId, entry)
}

const retryUnmatched = (chatId: string) => {
  const entries = Array.from(heldOf(chatId).values())
  for (const entry of entries) {
    if (entry.status === 'refreshing') {
      entry.pendingRetry = true
      continue
    }
    if (entry.status === 'unmatched') {
      retryEntry(chatId, entry)
    }
  }
}

interface Ledger {
  ids: Set<string>
  /** The entry received a frame without `frame_id`: it cannot be told from a replay of it */
  idless: boolean
}

const ledgers = new WeakMap<ChatMessage, Ledger>()

const ledgerOf = (entry: ChatMessage): Ledger => {
  if (!ledgers.has(entry)) ledgers.set(entry, { ids: new Set(), idless: false })
  return ledgers.get(entry)!
}

/**
 * The frames applied to each entry, by `frame_id` equality only: one record per entry, whichever
 * stream (the events stream or a send/decide stream) applied the frame.
 */
export const appliedFrames = {
  /** The frames not applied to the entry yet, recorded as applied; id-less ones only if allowed */
  take(
    entry: ChatMessage,
    frames: ConversationFrame[],
    { requireId }: { requireId: boolean }
  ): ConversationFrame[] {
    const ledger = ledgerOf(entry)
    return frames.filter((frame) => {
      if (!frame.frame_id) {
        if (!requireId) ledger.idless = true
        return !requireId
      }
      if (ledger.ids.has(frame.frame_id)) return false
      ledger.ids.add(frame.frame_id)
      return true
    })
  },

  has: (entry: ChatMessage, frameId?: string | null): boolean =>
    !!frameId && !!ledgers.get(entry)?.ids.has(frameId),

  /** The entry holds at least one applied frame_id */
  hasAny: (entry: ChatMessage): boolean => !!ledgers.get(entry)?.ids.size,

  sawIdless: (entry: ChatMessage): boolean => !!ledgers.get(entry)?.idless,

  forget: (entry: ChatMessage): void => {
    ledgers.delete(entry)
  },
}

export const conversationPlacement = {
  findEntry,

  /** Collects every `kind:ref` key and recorded alias across all messages of `chat`. */
  collectRefsAndAliases(chat: Conversation | null | undefined): string[] {
    if (!chat?.history) return []
    const refs = new Set<string>()
    for (const group of chat.history) {
      for (const message of group) {
        if (message.entryKey) refs.add(refKey(message.entryKey))
        aliases.get(message)?.forEach((alias) => refs.add(refKey(alias)))
      }
    }
    return Array.from(refs)
  },

  /** Permanently marks all current entry keys and aliases of `chat` as closed pre-stop refs. */
  closePreStopRefs(chat: Conversation | null | undefined): void {
    if (!chat) return
    const refs = conversationPlacement.collectRefsAndAliases(chat)
    if (!refs.length) return
    let closed = closedPreStopRefs.get(chat.id)
    if (!closed) {
      closed = new Set()
      closedPreStopRefs.set(chat.id, closed)
    }
    for (const r of refs) closed.add(r)
  },

  /** True when `ref` was permanently closed by an earlier stop on `chatId`. */
  isClosedPreStop(chatId: string, ref?: HistoryRef | string | null): boolean {
    const key = toRefString(ref)
    return Boolean(key && closedPreStopRefs.get(chatId)?.has(key))
  },

  /** Clears recorded pre-stop closed refs for `chatId` (e.g. after `reset_epoch`). */
  clearClosedPreStop(chatId: string): void {
    closedPreStopRefs.delete(chatId)
  },

  /** Drops all held frames for `chatId` so in-flight refreshes cannot release stale frames. */
  purgeHeld(chatId: string): void {
    const entries = held.get(chatId)
    if (!entries) return
    entries.forEach((entry) => {
      clearFallbackTimer(entry)
      entry.apply = []
      entry.status = 'dropped'
    })
    held.delete(chatId)
  },

  /** Clears all placement state (held entries and in-flight refresh handle) for `chatId`. */
  clear(chatId: string): void {
    conversationPlacement.purgeHeld(chatId)
    inFlightRefresh.delete(chatId)
  },

  place(chatId: string, ref: HistoryRef, apply: (message: ChatMessage) => void): PlaceResult {
    const chat = findChat(chatId)
    if (!chat) return { status: 'dropped' }
    const pending = heldOf(chatId).get(refKey(ref))

    const message = findEntry(chat, ref)
    if (message) {
      if (pending) release(chatId, pending)
      return { status: 'placed', entry: message }
    }

    if (pending?.status === 'dropped') return { status: 'dropped' }
    if (pending) {
      pending.apply.push(apply)
      return { status: 'held' }
    }

    // Joining an already in-flight refresh may miss a concurrently written follow-up row,
    // so mark `pendingRetry` to re-fetch immediately once the stale in-flight GET settles.
    const joiningInFlight = inFlightRefresh.has(chatId)
    const entry: Held = {
      ref,
      apply: [apply],
      status: 'refreshing',
      retried: false,
      pendingRetry: joiningInFlight,
    }
    heldOf(chatId).set(refKey(ref), entry)
    refresh(chatId, entry)
    return { status: 'held' }
  },

  /**
   * Keys the entry a send or decide stream feeds by its first line's `history_ref`, replacing its
   * key (kept as an alias, so frames under it still land here), and applies the frames held for
   * that ref to it. False, and no key, when another entry of the chat already holds the ref.
   * Either way the stream's keying is settled for this dispatch.
   */
  keyEntry(chatId: string, entry: ChatMessage, ref: HistoryRef): boolean {
    const chat = findChat(chatId)
    if (!chat) return false
    sendEnded.markKeyed(entry)
    const holder = findEntry(chat, ref)
    if (holder && holder !== entry) return false
    const previous = entry.entryKey
    if (previous && !sameRef(previous, ref)) {
      aliases.set(entry, [...(aliases.get(entry) ?? []), { ...previous }])
    }
    entry.entryKey = { ...ref }
    const pending = heldOf(chatId).get(refKey(ref))
    if (pending && pending.status !== 'dropped') release(chatId, pending)
    retryUnmatched(chatId)
    return true
  },

  /** True for an entry a refresh added (a turn this tab had not loaded) */
  wasAppended(message: ChatMessage): boolean {
    return appended.has(message)
  },

  onState(chatId: string, _state: ConversationState) {
    retryUnmatched(chatId)
  },
}

onConversationDetach((chatId) => conversationPlacement.clear(chatId))
resetEpoch.onCleanup((chatId) => {
  conversationPlacement.clear(chatId)
  conversationPlacement.clearClosedPreStop(chatId)
  conversationStateStore.clearOptimisticStop(chatId)
})
