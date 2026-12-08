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
 *   or the retry at the next `onState` places it.
 *   Held frames keep their order and come before any later frame of the same key;
 * - `null`: the key stayed unmatched after its one refresh and one retry; the frames are dropped.
 *
 * No entry adopts a key from the events stream: it places frames only by the keys the history, a
 * refresh, or a send or decide stream (`keyEntry`, from its first line's `history_ref`) gives.
 *
 * The refresh copies a fetched key onto the loaded entry at the same position only when both are
 * the same exchange (the same request); `wasAppended` tells an entry the refresh added.
 */

import { chatsStore } from '@/store/chats'
import type { ChatMessage, Conversation, HistoryRef } from '@/types/entity/conversation'
import type { ConversationFrame, ConversationState } from '@/types/entity/conversationStream'
import api from '@/utils/api'
import { transformChatBEtoFE } from '@/utils/chatHelpers'

import { sendEnded } from './conversationStream'

/** Where an events item's frames went: onto an entry, held until a refresh, or dropped */
export type PlaceResult =
  | { status: 'placed'; entry: ChatMessage }
  | { status: 'held' }
  | { status: 'dropped' }

interface Held {
  ref: HistoryRef
  apply: Array<(message: ChatMessage) => void>
  /** `refreshing`: GET in flight; `unmatched`: refreshed, awaiting its one retry; `dropped`: gave up */
  status: 'refreshing' | 'unmatched' | 'dropped'
}

/** Per chat, per `kind:ref` */
const held = new Map<string, Map<string, Held>>()
/** Entries a refresh added: turns this tab had not loaded */
const appended = new WeakSet<ChatMessage>()
/** Keys a send or decide stream replaced on an entry: frames under them still land on it */
const aliases = new WeakMap<ChatMessage, HistoryRef[]>()

const refKey = (ref: HistoryRef) => `${ref.kind}:${ref.ref}`
const sameRef = (a: HistoryRef | null | undefined, b: HistoryRef) =>
  !!a && a.kind === b.kind && a.ref === b.ref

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
  heldOf(chatId).delete(refKey(entry.ref))
  // Each held frame applies once, whichever of the refresh or the retry releases it
  const applies = entry.apply
  entry.apply = []
  applies.forEach((apply) => apply(message))
  return true
}

/**
 * Copies the backend's entry keys onto the loaded entries at the same position (history index),
 * only where both are the same exchange: the same request. A key (a resume's new one included)
 * never lands on another exchange that local history holds at that position.
 */
const mergeKeys = (chat: Conversation, fresh: Conversation) => {
  fresh.history.forEach((group, historyIndex) => {
    const loaded = chat.history[historyIndex]
    if (!loaded) return
    group.forEach((freshMessage, i) => {
      const key = freshMessage.entryKey
      const target = loaded[i]
      if (!key || !target || findEntry(chat, key)) return
      if ((target.request ?? '') !== (freshMessage.request ?? '')) return
      target.entryKey = { ...key }
    })
  })
}

/**
 * Adds the fetched entry holding `ref` when this tab has not loaded it (a turn another tab started),
 * as the history loader maps it. Nothing is added while a send or decide stream feeds an entry it
 * has not keyed yet in this dispatch (a resumed turn may carry a new key): the fetched entry may be
 * that one, which its stream keys; the retry decides.
 */
const appendEntry = (chat: Conversation, fresh: Conversation, ref: HistoryRef) => {
  if (findEntry(chat, ref)) return
  const unkeyed = (message: ChatMessage) => sendEnded.isFed(message) && !sendEnded.isKeyed(message)
  if (chat.history.flat().some(unkeyed)) return
  const group = fresh.history.find((items) => items.some((item) => sameRef(item.entryKey, ref)))
  if (!group) return
  group.forEach((message) => appended.add(message))
  chat.history.push(group)
}

const refresh = async (chatId: string, entry: Held) => {
  try {
    const response = await api.get(`v1/conversations/${chatId}`)
    const fresh = transformChatBEtoFE(await response.json())
    const chat = findChat(chatId)
    if (chat) {
      mergeKeys(chat, fresh)
      appendEntry(chat, fresh, entry.ref)
    }
  } catch {
    // An unanswered refresh leaves the key unmatched; the retry decides
  }
  if (!release(chatId, entry)) entry.status = 'unmatched'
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

    const entry: Held = { ref, apply: [apply], status: 'refreshing' }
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
    return true
  },

  /** True for an entry a refresh added (a turn this tab had not loaded) */
  wasAppended(message: ChatMessage): boolean {
    return appended.has(message)
  },

  onState(chatId: string, _state: ConversationState) {
    heldOf(chatId).forEach((entry) => {
      if (entry.status !== 'unmatched') return
      if (!release(chatId, entry)) {
        entry.status = 'dropped'
        entry.apply = []
      }
    })
  },
}
