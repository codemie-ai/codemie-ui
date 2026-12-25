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

import type { ChatMessage, Conversation, HistoryRef, Thought } from '@/types/entity/conversation'
import type {
  ConversationState,
  FrameOrigin,
  TurnFramesItem,
} from '@/types/entity/conversationStream'
import { DEFAULT_ERROR_MESSAGE } from '@/utils/api'
import { codeminionLifecycle, isSessionSleeping, isSessionStopped } from '@/utils/codeminionChat'
import { isSessionTerminalFrame } from '@/utils/codeminionSteps'
import { collectDecidableSteps } from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'

import { refreshWorkspaceFor } from './agentWorkspace'
import {
  applyLocalStop,
  chatGenerationStore,
  clampStoppedFrames,
  closeProcessSteps,
} from './chatGeneration'
import { chatsStore } from './chats'
import { codeMinionsEnabledNow } from './codeMinionsFlag'
import { appliedFrames, conversationPlacement } from './conversationPlacement'
import { conversationStateStore } from './conversationState'
import {
  conversationEventsStore,
  cursorCovered,
  isLive,
  keptEntries,
  sendEnded,
  settleDecision,
  stopPhase,
} from './conversationStream'
import { clearOldRuntimeLock } from './oldRuntimeLock'
import { resetEpoch } from './resetEpoch'
import { DeadlineError } from './utils/deadline'

const refKey = (ref?: HistoryRef | null): string | null => (ref ? `${ref.kind}:${ref.ref}` : null)

/**
 * The chat's new state. Seam: a source that reacts to its own slice (`state.sources.<name>`) plugs
 * in here. A stopped session closes running background steps as stopped and engages the stop latch;
 * a sleeping session closes them as unknown; an open question keeps background steps open.
 */
const applyConversationState = (chat: Conversation, state: ConversationState) => {
  const previousKind = codeminionLifecycle(conversationStateStore.get(chat.id))?.kind
  conversationStateStore.apply(chat.id, state)
  if (codeMinionsEnabledNow()) resetEpoch.observeState(chat.id, state.reset_epoch)
  // Only a recovered session ends the old-runtime refusal the workspace may have set for this chat
  const kind = codeminionLifecycle(state)?.kind
  if (kind === 'recovered' && previousKind !== 'recovered') clearOldRuntimeLock(chat.id)

  const stopping = stopPhase(state) === 'stopping'
  const stopped = isSessionStopped(state)
  if (stopping || stopped) {
    conversationPlacement.closePreStopRefs(chat)
    conversationPlacement.purgeHeld(chat.id)
  }

  conversationPlacement.onState(chat.id, state)
  if (stopped) closeProcessSteps(chat.id)
  else if (isSessionSleeping(state)) closeProcessSteps(chat.id, 'idle')
  if (!isLive(state)) keptEntries.settle(chat)
}

/** Entries the current listen of each chat has applied frames to */
const seenEntries = new Map<string, WeakSet<ChatMessage>>()

const seenOf = (chatId: string): WeakSet<ChatMessage> => {
  if (!seenEntries.has(chatId)) seenEntries.set(chatId, new WeakSet())
  return seenEntries.get(chatId)!
}

/** Waiting steps the user decides: an agent (untrusted) cannot make the chat wait on the user */
const trustedWaiting = (entry: ChatMessage): Thought[] => collectDecidableSteps(entry.thoughts)

/** The turn the no-cursor stream replays from its start: still running, or paused on the user */
const isOpenTurn = (entry: ChatMessage): boolean =>
  !!entry.inProgress || trustedWaiting(entry).length > 0

/** The entry's frames are about to be applied again from the turn's start: empties what they built */
const clearEntry = (entry: ChatMessage) => {
  chatGenerationStore._clearFrames(entry)
  appliedFrames.forget(entry)
}

/**
 * A send or decide stream in this tab feeds the entry with frame_ids, or fed it and ended without
 * `last` (a kept entry): the replay is not applied over it, only its new frames are. An entry that
 * received a line without frame_id, or holds no frame_id yet (its content came from the history,
 * not from frames), is rebuilt.
 */
const isFedWithIds = (entry: ChatMessage): boolean =>
  (sendEnded.isFed(entry) || keptEntries.has(entry)) &&
  appliedFrames.hasAny(entry) &&
  !appliedFrames.sawIdless(entry)

/** The entry is live until its `last` frame, unless this tab's send stream already ended its turn */
const setLive = (entry: ChatMessage) => {
  if (!sendEnded.has(entry)) entry.inProgress = true
}

/** Entries this module finalized on their clean `last` frame */
const finalizedByEvents = new WeakSet<ChatMessage>()

/**
 * A clean turn end finishes the entry like the send path does (files, response ready), once. An
 * entry this tab's send or decide stream feeds, or has ended, is finalized by that stream.
 */
const finalizeOnce = (chat: Conversation, entry: ChatMessage, terminal: unknown) => {
  if (finalizedByEvents.has(entry) || sendEnded.isFed(entry) || sendEnded.has(entry)) return
  if (!chatGenerationStore._isCleanTerminal(terminal, entry, chat)) {
    // A failed, stopped, aborted or paused end: the turn may have written files
    refreshWorkspaceFor(chat.id, { throttled: false })
    return
  }
  finalizedByEvents.add(entry)
  chatGenerationStore._completeCleanTurn(chat, entry)
}

/** Entries whose turn ended on a pause the user decides: a later resume reopens them */
const pausedEnds = new WeakSet<ChatMessage>()

/** Records whether an ended entry's turn stopped on a pause or finished */
const notePause = (entry: ChatMessage) => {
  if (entry.inProgress) return
  if (trustedWaiting(entry).length) pausedEnds.add(entry)
  else pausedEnds.delete(entry)
}

/**
 * Fresh frames on a turn that ended on a pause, which no stream of this tab feeds, are its resume by
 * another tab's decision: the entry goes live again, so its next clean end is finalized once. A late
 * thought while a step still waits is not a resume.
 */
const resumeIfPaused = (entry: ChatMessage, fresh: TurnFramesItem['chat']) => {
  if (!pausedEnds.has(entry) || entry.inProgress || sendEnded.isFed(entry)) return
  if (trustedWaiting(entry).length && fresh.every((frame) => frame.thought)) return
  pausedEnds.delete(entry)
  sendEnded.forget(entry)
  finalizedByEvents.delete(entry)
  entry.inProgress = true
}

/**
 * A turn's frames on its entry, whatever assistant kind made them; provenance is the item's origin.
 * Each frame_id applies once per entry, whichever stream (this one or a send/decide stream) brought
 * it first; a repeated thought still takes the item's origin. A send stream open on the entry stays
 * open. The turn's end closes it; a turn the send stream ended gets its late thoughts finished.
 * A clean end of an entry that was live when it landed finalizes the turn once; a turn another
 * tab's decision resumed after its pause goes live again for its own end.
 */
const isEntryStopped = (chatId: string, refStr: string | null, entry: ChatMessage): boolean =>
  conversationStateStore.isStopped(chatId) ||
  conversationPlacement.isClosedPreStop(chatId, refStr) ||
  conversationPlacement.isClosedPreStop(chatId, entry.entryKey)

const applyToEntry = (
  chat: Conversation,
  entry: ChatMessage,
  frames: TurnFramesItem['chat'],
  origin: FrameOrigin,
  stopped = false
) => {
  const entryStopped =
    stopped ||
    conversationStateStore.isStopped(chat.id) ||
    conversationPlacement.isClosedPreStop(chat.id, entry.entryKey)
  conversationEventsStore.noteTurnCarried(chat.id)
  frames.forEach((frame) => {
    if (frame.thought && appliedFrames.has(entry, frame.frame_id)) {
      chatGenerationStore._stampProvenance(entry, frame.thought, origin)
    }
  })
  const fresh = appliedFrames.take(entry, frames, { requireId: true })
  if (!fresh.length) {
    notePause(entry)
    return
  }
  const effectiveFrames = entryStopped ? clampStoppedFrames(fresh) : fresh
  if (!effectiveFrames.length) {
    notePause(entry)
    return
  }
  if (!entryStopped) resumeIfPaused(entry, effectiveFrames)
  const wasLive = !!entry.inProgress
  const terminal = chatGenerationStore._applyFrames(entry, effectiveFrames, origin)
  if (terminal) entry.stream = null
  if (terminal || sendEnded.has(entry)) chatGenerationStore._finishThoughts(entry)
  // The turn's end refetches the workspace itself; any other fresh batch is throttled
  if (terminal && wasLive) finalizeOnce(chat, entry, terminal)
  else refreshWorkspaceFor(chat.id, { throttled: true })
  notePause(entry)
}

const handleSessionTerminalItem = (chat: Conversation, item: TurnFramesItem) => {
  if (item.origin !== 'gateway' || !item.chat.some(isSessionTerminalFrame)) return
  applyLocalStop(chat.id, chat)
}

const applyHeldEntry = (
  chat: Conversation,
  entry: ChatMessage,
  frames: TurnFramesItem['chat'],
  origin: FrameOrigin,
  refStr: string | null,
  seen: WeakSet<ChatMessage>
) => {
  const stopped = isEntryStopped(chat.id, refStr, entry)
  if (!seen.has(entry)) {
    // A freshly appended entry created after the stream's initial load cursor carries backend-
    // materialized thoughts/text without frame_ids; clear it before applying its held frames
    // (which start from the beginning of the turn) so content is never duplicated.
    const shouldClear =
      conversationPlacement.wasAppended(entry) &&
      !cursorCovered.has(chat.id, entry) &&
      isOpenTurn(entry)
    if (shouldClear) clearEntry(entry)
    if (!stopped && isOpenTurn(entry)) setLive(entry)
  }
  seen.add(entry)
  applyToEntry(chat, entry, frames, origin, stopped)
}

const preparePlacedEntry = (
  chat: Conversation,
  entry: ChatMessage,
  loaded: ChatMessage | null,
  seen: WeakSet<ChatMessage>,
  stopped: boolean
) => {
  if (entry !== loaded) {
    if (!stopped && isOpenTurn(entry)) setLive(entry)
    return
  }
  if (seen.has(entry) || !isOpenTurn(entry)) return
  if (!isFedWithIds(entry) && !cursorCovered.has(chat.id, entry)) clearEntry(entry)
  if (!stopped) setLive(entry)
}

/**
 * A turn's frames go to the entry the placement unit finds for their `history_ref`. The first time
 * this listen sees an entry:
 * - one the history loaded is rebuilt from its frames when it is the open turn (no cursor: the
 *   stream replays it from its start) and goes live, unless a send or decide stream in this tab
 *   feeds it with frame_ids, or fed it and was kept: then it only goes live; an earlier, finished entry only merges a late
 *   frame, keeping its content and staying finished;
 * - one a refresh appended (a turn another tab started or a background follow-up) is rebuilt from
 *   its held frames when not covered by the initial load cursor, and goes live;
 * - one that took the key from a refresh goes live.
 * Live lasts until the `last` frame, unless this tab's send stream already ended the turn or the
 * chat/entry is stopped.
 */
const applyTurnFrames = (chat: Conversation, item: TurnFramesItem) => {
  if (!item.chat?.length) return
  handleSessionTerminalItem(chat, item)
  const ref = item.history_ref
  if (!ref) return
  const origin = item.origin as FrameOrigin
  const seen = seenOf(chat.id)
  const loaded = conversationPlacement.findEntry(chat, ref)
  const refStr = refKey(ref)
  if (
    !loaded &&
    (conversationStateStore.isStopped(chat.id) ||
      conversationPlacement.isClosedPreStop(chat.id, refStr))
  ) {
    return
  }

  const placed = conversationPlacement.place(chat.id, ref, (entry) =>
    applyHeldEntry(chat, entry, item.chat, origin, refStr, seen)
  )
  if (placed.status !== 'placed') return
  const { entry } = placed
  const stopped = isEntryStopped(chat.id, refStr, entry)
  preparePlacedEntry(chat, entry, loaded, seen, stopped)
  seen.add(entry)
  applyToEntry(chat, entry, item.chat, origin, stopped)
}

/** The chat is the one on screen */
const isShown = (chatId: string): boolean => chatsStore.currentChat?.id === chatId

/**
 * Where the events of every open conversation go, by item type: a turn's frames to the entry of
 * their `history_ref`, the conversation state to its store and the placement unit, a decision to
 * its card. Registered once, when the chat stores load.
 */
conversationEventsStore.setHandlers({
  reset: (chat) => {
    seenEntries.delete(chat.id)
  },

  dispatch: (chat, event) => {
    if (event.type === 'turn_frames') applyTurnFrames(chat, event)
    else if (event.type === 'conversation_state') applyConversationState(chat, event.state)
    else if (event.type === 'decision') settleDecision(chat, event.item)
  },

  reload: async (chat) => {
    if (!isShown(chat.id)) return
    try {
      // The reload opens the chat again, which listens again with no cursor. It selects nothing when
      // the user left the chat while it was read: `_restart` then stops on `isShown`
      await chatsStore.getChat(chat.id, { onlyIfStillShown: true })
    } catch (error) {
      // Only a read that hit its deadline stays silent: the recovery that follows retries it
      if (error instanceof DeadlineError) return
      toaster.error(
        [(error as { parsedError?: { message?: string } } | null)?.parsedError?.message].find(
          Boolean
        ) ?? DEFAULT_ERROR_MESSAGE
      )
    }
  },

  isShown,

  currentChat: (chatId) => (isShown(chatId) ? chatsStore.currentChat : null),

  /**
   * A recovery read found the reply idle while the shown chat still holds a partial entry: its
   * history is fetched again. A failed transcript request is retried by the poll (bounded) while the
   * chat is shown and no live reply carries it.
   * Not while a send or decide stream of this tab feeds the chat, nor for a workflow chat.
   */
  ownedLocally: (chatId) => Boolean(chatGenerationStore.chatAbortControllers[chatId]),

  isTranscriptFollowed: (chatId) =>
    conversationEventsStore.carriesTurns(chatId) || conversationEventsStore.ownedLocally(chatId),

  reconcile: (chat) => {
    const shown = isShown(chat.id) ? chatsStore.currentChat : null
    if (!shown || shown.isWorkflow || conversationEventsStore.ownedLocally(chat.id)) return
    if (shown.history.flat().some((message) => message.inProgress)) {
      chatsStore.pollIncompleteChat(chat.id, true)
    }
  },
})

export { conversationEventsStore }
