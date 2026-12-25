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

import { listenPolicy } from '@/pages/chat/hooks/chatKindPolicy'
import { appInfoStore } from '@/store/appInfo'
import { codeMinionsEnabledNow, codeMinionsEnabledWhenReady } from '@/store/codeMinionsFlag'
import { conversationStateStore, nextStateOrder } from '@/store/conversationState'
import { withDeadline } from '@/store/utils/deadline'
import { TOOL_CALL_DECISION_STATES, ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Conversation, Thought } from '@/types/entity/conversation'
import type {
  ConversationEvent,
  ConversationFrame,
  ConversationState,
  ConversationStateItem,
  ConversationStopPhase,
  PendingDecision,
} from '@/types/entity/conversationStream'
import api from '@/utils/api'
import { backgroundTaskMeta } from '@/utils/codeminionSteps'
import { readSse, type SseEvent } from '@/utils/sse'
import { findThought, walkThoughts } from '@/utils/thoughtTree'

/** Scope of `POST …/stop`: `'session'` stops the whole session/sandbox; `'turn'` interrupts only the active reply. */
export type ConversationStopScope = 'session' | 'turn'

/**
 * The conversation's one listen, decide and stop endpoints, the same for every conversation. Errors
 * from `api` propagate untouched, so callers read `status` (422 on `events`: the cursor is refused).
 */
export interface ConversationStreamClient {
  /** `GET …/events`: resolves with the open SSE response; `lastEventId` resumes after it */
  events(conversationId: string, lastEventId: string | null, signal: AbortSignal): Promise<Response>
  /** `GET …/state`: the conversation's current state, read without opening the events stream */
  state(conversationId: string, signal?: AbortSignal): Promise<ConversationStateItem>
  /** `POST …/decisions`: the decision's own NDJSON stream, which carries the turn it resumes */
  decide(
    conversationId: string,
    itemId: string,
    action: ToolCallAction,
    abortController: AbortController
  ): Promise<ReadableStreamDefaultReader<string> | Response>
  /** `POST …/stop`: stops the conversation's turn (`'turn'`) or full session (`'session'` / default) */
  stop(conversationId: string, scope?: ConversationStopScope): Promise<unknown>
}

const conversationPath = (id: string) => `v1/conversations/${encodeURIComponent(id)}`
const options = { skipErrorHandling: true }

export const createConversationStreamClient = (): ConversationStreamClient => ({
  events: (conversationId, lastEventId, signal) =>
    api.get(`${conversationPath(conversationId)}/events`, {
      ...(lastEventId ? { headers: { 'Last-Event-ID': lastEventId } } : {}),
      signal,
      ...options,
    }),

  state: async (conversationId, signal) =>
    (await api.get(`${conversationPath(conversationId)}/state`, { ...options, signal })).json(),

  decide: (conversationId, itemId, action, abortController) =>
    api.stream(
      `${conversationPath(conversationId)}/decisions`,
      { item_id: itemId, action, scope: 'once' },
      abortController,
      'POST',
      { errorToast: false }
    ),

  stop: (conversationId, scope) =>
    scope
      ? api.post(`${conversationPath(conversationId)}/stop`, { scope })
      : api.post(`${conversationPath(conversationId)}/stop`),
})

/** Whether the conversation's reply is in flight, so its events stream is worth keeping open */
export const isLive = (state?: ConversationState): boolean =>
  state?.reply === 'running' || state?.reply === 'waiting'

export type StopPhase = ConversationStopPhase | null

const STOP_PHASES: ReadonlySet<ConversationStopPhase> = new Set(['after_step', 'stopping'])

/** The conversation's pending stop, as the backend merges it across sources; an unknown value is none */
export const stopPhase = (state?: ConversationState): StopPhase => {
  const phase = state?.stop_phase
  return phase && STOP_PHASES.has(phase) ? phase : null
}

/**
 * A session between turns still changes (it can be stopped, it fails or ends): its listener stays
 * attached while it can be stopped, though no reply runs, while a stop is under way, and while the
 * chat's listen policy asks for it
 */
const keepsListening = (state: ConversationState | undefined, chat: Conversation): boolean =>
  !!state?.can_stop ||
  stopPhase(state) !== null ||
  listenPolicy(chat.assistantData, codeMinionsEnabledNow()).listensWhileIdle(state)

let client: ConversationStreamClient = createConversationStreamClient()

/** The client every stream, decision and stop goes through; replaced in tests */
export const conversationStreamClient = (): ConversationStreamClient => client

/**
 * The value as JSON with every object's keys sorted, so two equal values compare equal whatever order
 * their keys came in: the item's `tool_args` are stored as JSONB, which reorders them.
 */
const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_key, nested: unknown) =>
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? Object.fromEntries(
          Object.entries(nested as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : Number(a > b)
          )
        )
      : nested
  )

const sameArgs = (step: Thought, args: Record<string, unknown>): boolean => {
  try {
    return canonicalJson(JSON.parse(step.input_text ?? '')) === canonicalJson(args)
  } catch {
    return false
  }
}

const isExact = (item: PendingDecision, step: Thought): boolean =>
  item.card.pending_tool_call_id === step.id

const isNameAndArgsMatch = (item: PendingDecision, step: Thought): boolean =>
  [item.card.display_name, item.card.tool_name].includes(step.author_name) &&
  sameArgs(step, item.card.tool_args)

/**
 * The decision of a waiting step. A step whose id is the item's `pending_tool_call_id` is its card.
 * A step that carries its run's own thought id, which the item does not hold, is matched by tool name
 * and arguments, in order, skipping the items `taken` by earlier steps.
 */
export const decisionForStep = (
  decisions: PendingDecision[],
  step: Thought,
  taken: Set<string> = new Set()
): PendingDecision | null => {
  const free = decisions.filter((item) => !taken.has(item.item_id))
  return (
    free.find((item) => isExact(item, step)) ??
    free.find((item) => isNameAndArgsMatch(item, step)) ??
    null
  )
}

/**
 * The open item of `step` among the waiting cards. Exact matches are reserved first; a card left
 * without one takes a leftover item only when the pairing is unambiguous both ways (the card fits
 * that item alone and the item fits that card alone), otherwise it gets no controls.
 */
export const matchDecision = (
  items: PendingDecision[],
  waiting: Thought[],
  step: Thought
): PendingDecision | null => {
  const open = items.filter((item) => item.state === 'pending')
  const matched = new Map<Thought, PendingDecision>()
  const taken = new Set<string>()
  waiting.forEach((card) => {
    const exact = open.find((item) => !taken.has(item.item_id) && isExact(item, card))
    if (exact) {
      matched.set(card, exact)
      taken.add(exact.item_id)
    }
  })
  const exact = matched.get(step)
  if (exact) return exact
  const unmatched = waiting.filter((card) => !matched.has(card))
  const leftover = open.filter((item) => !taken.has(item.item_id))
  const candidates = leftover.filter((item) => isNameAndArgsMatch(item, step))
  if (candidates.length !== 1) return null
  const rivals = unmatched.filter((card) => isNameAndArgsMatch(candidates[0], card))
  return rivals.length === 1 ? candidates[0] : null
}

/** A CodeMinion approval that was allowed reads Allowed: its call runs in the sandbox, not here */
const MINION_ALLOWED = {
  aborted: false,
  interrupted: false,
  in_progress: false,
  message: 'Allowed',
}

/**
 * The step fields a decided item's state stands for; null while it is pending. Seam: a source whose
 * allowed call runs elsewhere (not in this turn) can map `approved` by `requested_by.kind` here.
 */
export const decisionStepState = (
  item: PendingDecision
): Pick<Thought, 'aborted' | 'interrupted' | 'in_progress' | 'message'> | null => {
  switch (item.state) {
    case 'approved':
      return item.requested_by.kind === 'codeminion'
        ? MINION_ALLOWED
        : TOOL_CALL_DECISION_STATES[ToolCallAction.ALLOW]
    case 'denied':
      return TOOL_CALL_DECISION_STATES[ToolCallAction.DENY]
    case 'expired':
      return { aborted: true, interrupted: false, in_progress: false, message: 'Expired.' }
    case 'closed':
      return { aborted: true, interrupted: false, in_progress: false, message: 'Closed.' }
    case 'cancelled':
      return { aborted: true, interrupted: false, in_progress: false, message: 'Cancelled.' }
    default:
      return null
  }
}

interface PendingDecisionsStore {
  /** The latest item per id, per conversation */
  byChat: Record<string, Record<string, PendingDecision>>
  put: (chatId: string, item: PendingDecision) => void
  list: (chatId: string) => PendingDecision[]
  clear: (chatId: string) => void
}

/** Called after every `put`: a click waiting for its step's item */
const decisionWaiters = new Set<() => void>()

/** The decisions the events stream reported, for the cards and the decide call */
export const pendingDecisionsStore = proxy<PendingDecisionsStore>({
  byChat: {},

  put(chatId, item) {
    pendingDecisionsStore.byChat[chatId] = {
      ...pendingDecisionsStore.byChat[chatId],
      [item.item_id]: item,
    }
    decisionWaiters.forEach((waiter) => waiter())
  },

  list(chatId) {
    return Object.values(pendingDecisionsStore.byChat[chatId] ?? {})
  },

  clear(chatId) {
    delete pendingDecisionsStore.byChat[chatId]
  },
})

/** The step a click matched to a decision item, by ids: item_id -> thought id, per chat. Survives attach. */
const decisionBindings = new Map<string, Map<string, string>>()

const bindDecision = (chatId: string, itemId: string, thoughtId: string) => {
  const byItem = decisionBindings.get(chatId) ?? new Map<string, string>()
  byItem.set(itemId, thoughtId)
  decisionBindings.set(chatId, byItem)
}

/** How long a click waits for its step's decision item to arrive on the events stream */
export const DECISION_WAIT_MS = 10_000

/**
 * The open decision of a waiting step: at once when the events stream already reported it, else the
 * first that arrives within `DECISION_WAIT_MS`; null when none does. The item found is bound to the
 * step, so its decision settles that step whatever ids the item carries.
 */
export const waitForDecision = (
  chatId: string,
  waiting: Thought[],
  step: Thought
): Promise<PendingDecision | null> => {
  const find = () => {
    const item = matchDecision(pendingDecisionsStore.list(chatId), waiting, step)
    if (item) bindDecision(chatId, item.item_id, step.id)
    return item
  }
  const found = find()
  if (found) return Promise.resolve(found)
  return new Promise((resolve) => {
    const waiter = () => {
      const item = find()
      if (item) done(item)
    }
    const done = (item: PendingDecision | null) => {
      decisionWaiters.delete(waiter)
      clearTimeout(timer)
      resolve(item)
    }
    decisionWaiters.add(waiter)
    const timer = setTimeout(() => done(null), DECISION_WAIT_MS)
  })
}

/** The step of the chat with this id, at any depth, newest turn first */
export const findStep = (
  chat: Conversation,
  id: string
): { turn: ChatMessage; step: Thought } | null => {
  const items = chat.history.flat()
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const step = findThought(items[index].thoughts, id)
    if (step) return { turn: items[index], step }
  }
  return null
}

/**
 * Records a decision and settles the waiting card it belongs to: the step whose id is the item's
 * `pending_tool_call_id`, whether a stored frame or a streamed run made it; failing that, the step a
 * click bound to the item in `waitForDecision`. True when a card was settled.
 */
export const settleDecision = (
  chat: Conversation | null | undefined,
  item: PendingDecision
): boolean => {
  if (!chat) return false
  pendingDecisionsStore.put(chat.id, item)
  const fields = decisionStepState(item)
  if (!fields) return false
  const byCard = findStep(chat, item.card.pending_tool_call_id)
  if (byCard?.step.interrupted) {
    Object.assign(byCard.step, fields)
    return true
  }
  const bindings = decisionBindings.get(chat.id)
  const boundId = bindings?.get(item.item_id)
  const bound = boundId ? findStep(chat, boundId) : null
  if (!bound?.step.interrupted) return false
  Object.assign(bound.step, fields)
  bindings?.delete(item.item_id)
  return true
}

/** A send-stream frame that carries nothing: a keep-alive */
const isKeepAlive = (frame: ConversationFrame): boolean =>
  !frame.thought && !frame.a2ui && !frame.generated_chunk && !frame.generated && !frame.last

const GATEWAY_THOUGHT_ID = /^(gw:|apr-|llm:)/
const GATEWAY_KINDS = new Set(['gateway_verified', 'codeminion_approval', 'llm_refused'])

/**
 * A frame shaped like the gateway's own (a record, an approval card, a refusal). The send and
 * decide streams carry no origin, so such a frame is left to the events stream, whose origin alone
 * gives a thought its gateway look.
 */
const isGatewayShaped = (frame: ConversationFrame): boolean =>
  !!frame.thought &&
  (GATEWAY_THOUGHT_ID.test(frame.thought.id ?? '') ||
    GATEWAY_KINDS.has(String(frame.thought.metadata?.kind)))

/**
 * The send or decide stream's lines that carry something: every line but a keep-alive (and, with
 * `withoutGateway`, a gateway-shaped one). A pure filter that records nothing; the frame_id dedup of these lines is the entry's
 * (`chatGenerationStore._takeLocalFrames`).
 */
export const takeSendFrames = (
  frames: ConversationFrame[],
  { withoutGateway = false } = {}
): ConversationFrame[] =>
  frames.filter(
    (frame) => !!frame && !isKeepAlive(frame) && !(withoutGateway && isGatewayShaped(frame))
  )

/**
 * The send/decide stream state of each entry:
 * - `fed`: a send or decide stream is feeding the entry now, from the start of its response
 *   dispatch until it settles, however it ends;
 * - `ended`: the stream reached the turn's last frame. The events stream's later frames of that turn
 *   do not reopen the entry; a decision that resumes the turn, or a new send, does;
 * - `keyed`: the stream feeding the entry now has keyed it (or found its ref held) from its first
 *   line, in this dispatch.
 */
const sendStates = new WeakMap<
  ChatMessage,
  { fed: boolean; ended: boolean; keyed?: boolean; firstLine?: number }
>()

/** Per chat, when the events stream last carried a conversation state (see `nextOrder`) */
const stateEventOrder = new Map<string, number>()

/** The order of events against a feed: a state read's issue, a stream's first line, a local stop */
export const nextOrder = nextStateOrder

const sendStateOf = (entry: ChatMessage) => {
  if (!sendStates.has(entry)) sendStates.set(entry, { fed: false, ended: false })
  return sendStates.get(entry)!
}

export const sendEnded = {
  mark: (entry: ChatMessage) => {
    sendStateOf(entry).ended = true
  },
  has: (entry: ChatMessage): boolean => !!sendStates.get(entry)?.ended,
  forget: (entry: ChatMessage) => {
    const state = sendStates.get(entry)
    if (state) state.ended = false
  },
  feed: (entry: ChatMessage) => {
    const state = sendStateOf(entry)
    state.fed = true
    state.keyed = false
    state.firstLine = undefined
    keptEntries.resetRecord(entry)
    entry.reading = true
  },
  /** A line of the feeding stream arrived: the first one orders the state reads issued after it */
  noteLine: (entry: ChatMessage) => {
    const state = sendStates.get(entry)
    if (state?.fed && state.firstLine === undefined) state.firstLine = nextOrder()
  },
  /** The feeding stream's first line came before the read of that issue order */
  isReadAfterFirstLine: (entry: ChatMessage, issued: number): boolean => {
    const firstLine = sendStates.get(entry)?.firstLine
    return firstLine !== undefined && issued > firstLine
  },
  unfeed: (entry: ChatMessage) => {
    const state = sendStates.get(entry)
    if (state) {
      state.fed = false
      state.keyed = false
    }
    entry.reading = false
  },
  isFed: (entry: ChatMessage): boolean => !!sendStates.get(entry)?.fed,
  /** The stream feeding the entry has settled its key from its first line's `history_ref` */
  markKeyed: (entry: ChatMessage) => {
    const state = sendStates.get(entry)
    if (state?.fed) state.keyed = true
  },
  isKeyed: (entry: ChatMessage): boolean => !!sendStates.get(entry)?.keyed,
}

/** Ends a kept entry as a stop; registered by `chatGeneration`, which owns the finaliser */
let settleKept: ((entry: ChatMessage, startTime: Date, chatId?: string) => void) | null = null

/** Kept entries (their send or decide stream ended without `last`) and when their turn started */
const keptStarts = new WeakMap<ChatMessage, Date>()

/**
 * What the chat's states said since the entry's feed began: `liveSeen` after a live events frame,
 * `nonLiveSeen` once a non-live state was ordered after the turn's start.
 */
const stateRecords = new WeakMap<ChatMessage, { liveSeen: boolean; nonLiveSeen: boolean }>()

/**
 * Entries whose send or decide stream ended without `last`: the turn goes on, or it was stopped, and
 * the chat's state tells which. The settle runs where state lands (applied state, failed read, detach).
 */
export const keptEntries = {
  /** The one function that ends a kept entry as a stop (registered by chatGeneration) */
  onSettle: (settle: (entry: ChatMessage, startTime: Date, chatId?: string) => void) => {
    settleKept = settle
  },
  /** A new feed (send or decide resume) starts the entry's record over */
  resetRecord: (entry: ChatMessage) => {
    stateRecords.set(entry, { liveSeen: false, nonLiveSeen: false })
  },
  /**
   * A state of the chat landed. An events frame (no `issued`) counts as non-live after a live frame
   * of the turn; a state read counts as non-live only when issued after the feeding stream's first
   * line, so a read from before the send never does.
   */
  noteState: (chat: Conversation, live: boolean, issued?: number) => {
    chat.history.flat().forEach((entry) => {
      const record = stateRecords.get(entry)
      if (!record || !sendEnded.isFed(entry)) return
      if (issued === undefined) {
        if (live) record.liveSeen = true
        else if (record.liveSeen) record.nonLiveSeen = true
      } else if (!live && sendEnded.isReadAfterFirstLine(entry, issued)) {
        record.nonLiveSeen = true
      }
    })
  },
  /** The entry's send or decide stream ended without `last` and its turn is not settled yet */
  has: (entry: ChatMessage) => keptStarts.has(entry),
  mark: (entry: ChatMessage, startTime: Date, chatId?: string) => {
    if (stateRecords.get(entry)?.nonLiveSeen && entry.inProgress) {
      keptStarts.delete(entry)
      settleKept?.(entry, startTime, chatId)
      return
    }
    keptStarts.set(entry, startTime)
  },
  /** Ends every kept entry of the chat that is still in progress, then forgets it */
  settle: (chat: Conversation) => {
    chat.history.flat().forEach((entry) => {
      const startTime = keptStarts.get(entry)
      if (!startTime) return
      keptStarts.delete(entry)
      if (entry.inProgress) settleKept?.(entry, startTime, chat.id)
    })
  },
}

/** Who receives the events of the open conversations */
export interface ConversationEventHandlers {
  /** The chat is listened to from scratch: its history was (re)loaded */
  reset: (chat: Conversation) => void
  /** One event, as it came: each entry applies a `turn_frames` frame_id once (conversationPlacement) */
  dispatch: (chat: Conversation, event: ConversationEvent) => void
  /** The server refused the cursor: the chat is loaded again, which listens again */
  reload: (chat: Conversation) => Promise<void>
  /** The chat is the one shown now: only it gets an events stream */
  isShown: (chatId: string) => boolean
  /** The chat object shown now for the id, if it is shown */
  currentChat: (chatId: string) => Conversation | null | undefined
  /** A recovery state read found the reply idle: the shown transcript is fetched again */
  reconcile: (chat: Conversation) => void
  /** A send or decide stream of this tab feeds the chat now */
  ownedLocally: (chatId: string) => boolean
  /** The events stream or a send stream follows the chat's turn: reloading it would replace it */
  isTranscriptFollowed?: (chatId: string) => boolean
}

/** What a history read with `include_live` says about the chat's open turn */
export interface LiveSeed {
  /** Where the events stream resumes: the history already holds everything up to it */
  cursor: string | null
  /** The approvals and questions the open turn waits on */
  approvals: PendingDecision[]
}

/** Per chat, the approvals a seed put itself: a live event that put the same id earlier is not the seed's */
const seededByRead = new Map<string, Set<string>>()

/** Per chat, the steps `reopenPendingCards` reopened, with the closed state they had before */
const reopenedSteps = new Map<string, { step: Thought; prior: Partial<Thought> }[]>()

/** Per chat, the seed of a call that joined a state read in flight: that read attaches with it */
const joinedSeeds = new Map<string, LiveSeed>()

/**
 * The seed is superseded (a read returned idle): its approvals go, and the steps it reopened
 * return to their closed state unless a decision already moved them
 */
const dropSeededApprovals = (chatId: string) => {
  const items = pendingDecisionsStore.byChat[chatId]
  const own = seededByRead.get(chatId)
  if (items && own) own.forEach((itemId) => delete items[itemId])
  seededByRead.delete(chatId)
  reopenedSteps.get(chatId)?.forEach(({ step, prior }) => {
    if (step.interrupted) Object.assign(step, prior)
  })
  reopenedSteps.delete(chatId)
}

const seedApprovals = (chatId: string, seed: LiveSeed) => {
  const own = seededByRead.get(chatId) ?? new Set<string>()
  seed.approvals.forEach((item) => {
    if (!pendingDecisionsStore.byChat[chatId]?.[item.item_id]) own.add(item.item_id)
    pendingDecisionsStore.put(chatId, item)
  })
  seededByRead.set(chatId, own)
}

/**
 * A step the history stored as closed while its item is still open is the waiting card of that
 * item: the item is the authority on the pause, so the step waits again
 */
const reopenPendingCards = (chat: Conversation, seed: LiveSeed) => {
  seed.approvals
    .filter((item) => item.state === 'pending')
    .forEach((item) => {
      const step = findStep(chat, item.card.pending_tool_call_id)?.step
      if (!step || step.interrupted) return
      const { interrupted, aborted, in_progress, message } = step
      const reopened = reopenedSteps.get(chat.id) ?? []
      reopened.push({ step, prior: { interrupted, aborted, in_progress, message } })
      reopenedSteps.set(chat.id, reopened)
      Object.assign(step, { interrupted: true, aborted: false, in_progress: false, message: '' })
    })
}

/** Entries of each chat that a history with a cursor loaded: their content is not rebuilt from a replay */
const coveredEntries = new Map<string, WeakSet<ChatMessage>>()

export const cursorCovered = {
  mark(chat: Conversation) {
    coveredEntries.set(chat.id, new WeakSet(chat.history.flat()))
  },
  has(chatId: string, entry: ChatMessage): boolean {
    return !!coveredEntries.get(chatId)?.has(entry)
  },
  drop(chatId: string) {
    coveredEntries.delete(chatId)
  },
}

interface Listener {
  chat: Conversation
  controller: AbortController
  /** The last SSE `id` seen: the cursor after the batch it ended; first the history's cursor */
  lastEventId: string | null
  /** The history's cursor this listen opened with, until an event moves past it or it is refused */
  seededCursor: string | null
  retryMs: number
  /** A turn's frame landed on an entry: the turn runs on this stream, not on a reply replay */
  carriesTurns: boolean
}

const DEFAULT_RETRY_MS = 3_000
/** The conversation is gone or not readable: listening stops */
const FATAL_STATUSES = new Set([403, 404])
/** The cursor is malformed, of another conversation or too old */
const CURSOR_REFUSED = 422
/** The server cannot serve the stream now: the state is read once instead */
const UNAVAILABLE = 503
/** The first wait before a chat's events reopen after a resync or a 503 */
const RESYNC_BASE_MS = 1_000
/** The share of a reopen wait added at random, so chats do not reopen in step */
const JITTER_RATIO = 0.2
/** How many times in a row a refused cursor reloads the chat before the poll takes over */
const MAX_CURSOR_RESTARTS = 3
/** How long a chat whose cursor was refused past the cap waits before it is loaded again */
const REFUSED_COOLDOWN_MS = 60_000
/** How long an open events body may deliver no byte, keep-alive comments included, before it is resynced */
const STREAM_SILENCE_MS = 45_000
/** The longest wait between two watchdog reloads of a chat whose history stays the same */
const WATCHDOG_RELOAD_MAX_MS = 300_000
/** How long a state read may take, through its JSON body, before it counts as failed */
const STATE_READ_TIMEOUT_MS = 10_000

const listeners = new Map<string, Listener>()
/** The state GET in flight per chat: a second caller reuses it */
const stateRequests = new Map<string, Promise<{ error: unknown } | null>>()
/** Chats with a state read retry waiting on its timer: a second failure does not add a second timer */
const retryScheduled = new Map<string, ReturnType<typeof setTimeout>>()
/** Chats waiting out the cooldown after the refused-cursor cap, one timer each */
const refusedCooldowns = new Map<string, ReturnType<typeof setTimeout>>()
/** The delay a resync or 503 set before the chat's next events request */
const reopens = new Map<string, { backoff: number; notBefore: number }>()
/** Per chat, the refused cursors in a row since the stream last accepted one */
const restarts = new Map<string, number>()
/**
 * How many frames landed on an entry per chat: the single "frames landed" signal. It outlives the
 * listener, so a poll that started before a detach still sees the frames that came in meanwhile.
 */
const framesLanded = new Map<string, number>()
/**
 * Per chat, the last reload the silence watchdog made: when, how long until the next one is
 * allowed, and whether it changed what the chat shows. Gone once the events stream answers.
 */
interface WatchdogReload {
  at: number
  interval: number
  changed: boolean
}
const watchdogs = new Map<string, WatchdogReload>()
/** Chats an events response or an event arrived for since the watchdog last reloaded them */
const progressed = new Set<string>()
let handlers: ConversationEventHandlers | null = null

/** Whether each chat's events stream is open now: Send waits for a running reply only while it is */
export const conversationConnectionStore = proxy<{ connected: Record<string, boolean> }>({
  connected: {},
})

/** The chat object of the id: the shown one, else the one its listener holds */
const chatOf = (chatId: string): Conversation | null | undefined =>
  handlers?.currentChat(chatId) ?? listeners.get(chatId)?.chat

const backoffMax = (chat: Conversation | null | undefined): number =>
  listenPolicy(chat?.assistantData, codeMinionsEnabledNow()).backoffMaxMs

const collectBackgroundSteps = (
  thoughts: Thought[] | undefined,
  out: Array<[string, boolean, string]>
) => {
  walkThoughts(thoughts, (thought) => {
    const meta = backgroundTaskMeta(thought)
    if (meta) {
      out.push([thought.id ?? '', Boolean(thought.in_progress), meta.state])
    }
  })
}

/** What the shown chat displays of its turns: it differs once a reload brought something new */
const transcriptSignature = (chatId: string): string => {
  const entries = handlers?.currentChat(chatId)?.history.flat() ?? []
  const last = entries.at(-1)
  const backgroundSteps: Array<[string, boolean, string]> = []
  for (const entry of entries) {
    collectBackgroundSteps(entry.thoughts, backgroundSteps)
  }
  return JSON.stringify([
    entries.length,
    last?.response ?? '',
    !!last?.inProgress,
    last?.thoughts?.length ?? 0,
    conversationEventsStore.lastEventId(chatId),
    backgroundSteps,
  ])
}

const isCurrent = (listener: Listener): boolean => listeners.get(listener.chat.id) === listener

const setConnected = (listener: Listener, connected: boolean) => {
  if (listeners.get(listener.chat.id) !== listener) return
  conversationConnectionStore.connected[listener.chat.id] = connected
}

const errorStatus = (error: unknown): number | undefined =>
  (error as { status?: number } | null)?.status

/**
 * A failed request's Retry-After in ms, or 0 when it has none that is valid: `retry_after` of the
 * body first, as the browser hides the header when the UI and the API are on different origins,
 * then the header, in seconds or as an HTTP date
 */
const retryAfterMs = (error: unknown): number => {
  const failed = error as {
    parsedError?: { retry_after?: number | string }
    headers?: Headers
  } | null
  const raw = failed?.parsedError?.retry_after ?? failed?.headers?.get('Retry-After')
  if (raw === null || raw === undefined || raw === '') return 0
  const seconds = Number(raw)
  if (Number.isFinite(seconds)) return seconds > 0 ? seconds * 1_000 : 0
  const date = Date.parse(String(raw))
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0
}

/** The wait plus up to JITTER_RATIO of it, at random */
const withJitter = (ms: number): number =>
  ms + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * ms * JITTER_RATIO)

/**
 * Sets the chat's next events request no sooner than `retryAfter`, else after its own backoff, which
 * doubles on each repeat; returns the wait. The grown backoff stays within the cap with its jitter,
 * a server's Retry-After is never cut short.
 */
const delayReopen = (chatId: string, retryAfter = 0): number => {
  const max = backoffMax(chatOf(chatId))
  const backoff = reopens.get(chatId)?.backoff ?? RESYNC_BASE_MS
  const grown = Math.min(backoff, max / (1 + JITTER_RATIO))
  const wait = withJitter(Math.max(grown, retryAfter))
  reopens.set(chatId, {
    backoff: Math.min(Math.max(backoff, retryAfter) * 2, max),
    notBefore: Date.now() + wait,
  })
  return wait
}

/** The DOM's name for an aborted fetch */
const ABORT_ERROR = 'AbortError'

const isAbort = (error: unknown, signal: AbortSignal): boolean =>
  signal.aborted || (error as { name?: string } | null)?.name === ABORT_ERROR

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
  })

const parseEvent = (event: string, data: string): ConversationEvent | null => {
  try {
    const parsed = JSON.parse(data)
    if (!parsed || typeof parsed !== 'object') return null
    return { ...parsed, type: parsed.type ?? event }
  } catch {
    return null
  }
}

/**
 * One events stream per open conversation, whatever runs its turns. Each event goes to the handlers
 * as it came: a `turn_frames` repeated by a reconnect or by the chat's history is deduplicated by the
 * entry it lands on. The stream reconnects with the last event id after the server closes it, and
 * after a failure with a growing delay.
 */
const detachListeners: Array<(chatId: string) => void> = []

/** Registers a per-chat cleanup callback invoked when `conversationEventsStore.detach` runs. */
export const onConversationDetach = (listener: (chatId: string) => void): void => {
  detachListeners.push(listener)
}

export const conversationEventsStore = {
  setHandlers(next: ConversationEventHandlers) {
    handlers = next
  },

  setClient(next: ConversationStreamClient) {
    client = next
  },

  /**
   * Listens to the chat: from its open turn with no cursor, or after the history's `cursor`, whose
   * entries then keep the content the history gave them
   */
  attach(chat: Conversation, cursor: string | null = null) {
    conversationEventsStore._release(chat.id)
    pendingDecisionsStore.clear(chat.id)
    if (!cursor) cursorCovered.drop(chat.id)
    handlers?.reset(chat)
    if (cursor) cursorCovered.mark(chat)
    const listener: Listener = {
      chat,
      controller: new AbortController(),
      lastEventId: cursor,
      seededCursor: cursor,
      retryMs: DEFAULT_RETRY_MS,
      carriesTurns: false,
    }
    listeners.set(chat.id, listener)
    // The loop handles its own failures; anything else ends this listen, never as an unhandled rejection
    conversationEventsStore._listen(listener).catch((error) => {
      if (listeners.get(chat.id) === listener) listeners.delete(chat.id)
      console.error('Conversation events stopped:', error)
    })
  },

  /**
   * The chat's state from one GET when its events stream is not open; the stream opens only while
   * the reply runs or waits and the chat is still the shown one. A non-fatal failure is read
   * again after the reopen delay.
   */
  refreshState(chat: Conversation, seed?: LiveSeed): Promise<void> {
    if (seed?.cursor) cursorCovered.mark(chat)
    // The first render shows the pending approvals: they do not wait for the state read
    if (seed) {
      seedApprovals(chat.id, seed)
      reopenPendingCards(chat, seed)
    }
    return conversationEventsStore._readState(chat, seed).then((failure) => {
      if (failure) conversationEventsStore._retryRead(chat, seed, failure)
    })
  },

  /**
   * The state after a send or decide stream ended. With no events stream open it is the plain state
   * read. An open stream may have been silent since it opened (a stream opened while the session was
   * still being set up carries none of the later states), so one read settles what it did not
   * carry; an event of the stream that lands while the read is out is newer and wins.
   */
  async settleState(chat: Conversation): Promise<void> {
    if (!conversationEventsStore.isAttached(chat.id)) {
      await conversationEventsStore.refreshState(chat)
      return
    }
    const issued = nextOrder()
    try {
      const item = await withDeadline(
        (signal) => client.state(chat.id, signal),
        STATE_READ_TIMEOUT_MS,
        `State read timed out after ${STATE_READ_TIMEOUT_MS} ms`
      )
      if (
        (stateEventOrder.get(chat.id) ?? 0) > issued ||
        conversationStateStore.isStaleBeforeStop(chat.id, issued) ||
        !conversationEventsStore.isAttached(chat.id)
      ) {
        return
      }
      conversationEventsStore._dispatch(chat.id, item)
    } catch (error) {
      console.error('Conversation state not read:', error)
    }
  },

  /** refreshState, resolving to its failure, or null when the state was read or not needed */
  _readState(chat: Conversation, seed?: LiveSeed): Promise<{ error: unknown } | null> {
    if (conversationEventsStore.isAttached(chat.id)) return Promise.resolve(null)
    const inFlight = stateRequests.get(chat.id)
    if (inFlight) {
      if (seed) joinedSeeds.set(chat.id, seed)
      return inFlight
    }
    const issued = nextOrder()
    const read = async (): Promise<{ error: unknown } | null> => {
      try {
        // The flag the state and the stream's events are read by is known first: an unfetched config
        // is unknown, not off (bounded; off on timeout)
        if (!appInfoStore.isConfigFetched) await codeMinionsEnabledWhenReady()
        // A result after the deadline settles a promise already rejected: it is never dispatched
        const item = await withDeadline(
          (signal) => client.state(chat.id, signal),
          STATE_READ_TIMEOUT_MS,
          `State read timed out after ${STATE_READ_TIMEOUT_MS} ms`
        )
        if (
          (stateEventOrder.get(chat.id) ?? 0) > issued ||
          conversationStateStore.isStaleBeforeStop(chat.id, issued)
        ) {
          return null
        }
        handlers?.dispatch(chat, item)
        keptEntries.noteState(chat, isLive(item.state), issued)
        if (!isLive(item.state)) {
          // An idle state supersedes what an earlier history seeded, and ends this open's waits
          dropSeededApprovals(chat.id)
          reopens.delete(chat.id)
          restarts.delete(chat.id)
        }
        if (
          (isLive(item.state) || keepsListening(item.state, chat)) &&
          handlers?.isShown(chat.id) &&
          !conversationEventsStore.isAttached(chat.id)
        ) {
          const used = joinedSeeds.get(chat.id) ?? seed
          conversationEventsStore.attach(handlers.currentChat(chat.id) ?? chat, used?.cursor)
          // attach cleared the decisions: the history's are still the open ones
          if (used) seedApprovals(chat.id, used)
        } else if (!handlers?.isShown(chat.id)) {
          // Nothing listens for a chat that is not shown: its seed ends with this read
          dropSeededApprovals(chat.id)
        }
        return null
      } catch (error) {
        console.error('Conversation state not read:', error)
        keptEntries.settle(chat)
        return { error }
      } finally {
        // A read that timed out leaves a newer read's entry in place
        if (stateRequests.get(chat.id) === request) {
          stateRequests.delete(chat.id)
          joinedSeeds.delete(chat.id)
        }
      }
    }
    const request = read()
    stateRequests.set(chat.id, request)
    return request
  },

  /**
   * The chat's listener and connected flag go; what the next listen carries over (the reopen delay,
   * the refused-cursor count, the seed's approvals and reopened steps) stays. `attach` and a resync
   * release this way, since they listen again at once.
   */
  _release(chatId: string) {
    const chat = chatOf(chatId)
    const state = conversationStateStore.get(chatId)
    if (chat && state && !isLive(state)) keptEntries.settle(chat)
    listeners.get(chatId)?.controller.abort()
    listeners.delete(chatId)
    delete conversationConnectionStore.connected[chatId]
  },

  /** The chat is no longer listened to: its per-chat stream bookkeeping goes with the listener */
  detach(chatId: string) {
    conversationEventsStore._release(chatId)
    restarts.delete(chatId)
    reopens.delete(chatId)
    watchdogs.delete(chatId)
    progressed.delete(chatId)
    clearTimeout(retryScheduled.get(chatId))
    retryScheduled.delete(chatId)
    clearTimeout(refusedCooldowns.get(chatId))
    refusedCooldowns.delete(chatId)
    seededByRead.delete(chatId)
    reopenedSteps.delete(chatId)
    detachListeners.forEach((listener) => listener(chatId))
  },

  isAttached(chatId: string): boolean {
    return listeners.has(chatId)
  },

  /** True once a frame of the chat's events stream landed on an entry: the turn is followed there */
  carriesTurns(chatId: string): boolean {
    return !!listeners.get(chatId)?.carriesTurns
  },

  /** A frame of the chat's events stream landed on an entry */
  noteTurnCarried(chatId: string): void {
    framesLanded.set(chatId, (framesLanded.get(chatId) ?? 0) + 1)
    const listener = listeners.get(chatId)
    if (listener) listener.carriesTurns = true
  },

  /** How many frames of the chat's events landed on an entry so far; it moves only when one lands */
  framesLanded(chatId: string): number {
    return framesLanded.get(chatId) ?? 0
  },

  /**
   * True while a send or decide stream of this tab feeds the chat. The only reader of
   * `chatAbortControllers` outside `chatGeneration`.
   */
  ownedLocally(chatId: string): boolean {
    return !!handlers?.ownedLocally(chatId)
  },

  /** True while the chat's events stream is open */
  isConnected(chatId: string): boolean {
    return !!conversationConnectionStore.connected[chatId]
  },

  lastEventId(chatId: string): string | null {
    return listeners.get(chatId)?.lastEventId ?? null
  },

  async _listen(listener: Listener) {
    const { signal } = listener.controller
    let backoff = DEFAULT_RETRY_MS
    const reopen = reopens.get(listener.chat.id)
    // A resync or 503 asked for a pause before the next request
    if (reopen) await sleep(Math.max(0, reopen.notBefore - Date.now()), signal)
    // A body that stays open with no byte is resynced, as a resync event would: a bare abort would end this listen
    let silence: ReturnType<typeof setTimeout> | undefined
    const stopSilence = () => clearTimeout(silence)
    const watchSilence = () => {
      stopSilence()
      silence = setTimeout(() => conversationEventsStore._watchdog(listener), STREAM_SILENCE_MS)
    }
    signal.addEventListener('abort', stopSilence, { once: true })
    // A detached or replaced listener makes no further request
    while (!signal.aborted && isCurrent(listener)) {
      try {
        // Sequential by design: each connection resumes after the previous one's last id
        // The connect is bounded too: a request that never answers is resynced
        watchSilence()
        // biome-ignore lint/performance/noAwaitInLoops: stream events must be read in order
        const response = await client.events(listener.chat.id, listener.lastEventId, signal)
        // The stream opened: the next resync or 503 waits from the base again
        watchSilence()
        reopens.delete(listener.chat.id)
        restarts.delete(listener.chat.id)
        // The cursor was accepted
        listener.seededCursor = null
        setConnected(listener, true)
        await readSse(response.body!, {
          onActivity: watchSilence,
          onRetry: (ms) => {
            listener.retryMs = ms
          },
          onEvent: (message) => conversationEventsStore._onEvent(listener, message),
        })
        stopSilence()
        if (signal.aborted) return
        setConnected(listener, false)
        backoff = listener.retryMs
        // The server closed the stream (its lifetime, a shutdown): reconnect after `retry`
        await sleep(listener.retryMs, signal)
      } catch (error) {
        stopSilence()
        if (isAbort(error, signal)) return
        setConnected(listener, false)
        const next = await conversationEventsStore._afterFailure(listener, error, backoff)
        if (next === null) return
        backoff = next
      }
    }
  },

  /** The wait after a failed request and the next backoff, or null when the failure ends this listen */
  async _afterFailure(listener: Listener, error: unknown, backoff: number): Promise<number | null> {
    if (conversationEventsStore._endsOn(listener, error)) return null
    await sleep(Math.max(backoff, listener.retryMs), listener.controller.signal)
    return Math.min(backoff * 2, backoffMax(listener.chat))
  },

  /** Whether a failed request's status ends this listen, after doing what the status asks */
  _endsOn(listener: Listener, error: unknown): boolean {
    const status = errorStatus(error)
    if (status === CURSOR_REFUSED) {
      conversationEventsStore._restart(listener)
      return true
    }
    if (status === UNAVAILABLE) {
      conversationEventsStore._resync(listener, retryAfterMs(error))
      return true
    }
    if (status && FATAL_STATUSES.has(status)) {
      listeners.delete(listener.chat.id)
      return true
    }
    return false
  },

  /** One SSE message of the listener's stream; nothing once it is detached */
  _onEvent(listener: Listener, { event, data, id }: SseEvent) {
    if (listener.controller.signal.aborted) return
    // The stream delivered something: the watchdog backoff starts over, an open silent one does not
    watchdogs.delete(listener.chat.id)
    progressed.add(listener.chat.id)
    // The server lost its place: the state is read once, and the stream reopens only if live
    if (event === 'resync') {
      conversationEventsStore._resync(listener)
      return
    }
    const parsed = parseEvent(event, data)
    if (parsed) conversationEventsStore._dispatch(listener.chat.id, parsed)
    if (id) {
      listener.lastEventId = id
      listener.seededCursor = null
    }
  },

  /**
   * The silence window passed. An idle shown chat that no stream of this tab follows is loaded
   * again, so a turn another tab finished shows up, then recovered like after a refused cursor.
   * An unchanged reload waits twice as long for the next one, up to the cap; a changed one, or
   * progress of the stream, lets the next window reload. Any other chat is resynced.
   */
  async _watchdog(listener: Listener) {
    if (!isCurrent(listener)) return
    const { chat } = listener
    const { id } = chat
    const state = conversationStateStore.get(id)
    const idle = !!state && !isLive(state)
    if (
      !handlers ||
      !idle ||
      !handlers.isShown(id) ||
      handlers.ownedLocally(id) ||
      handlers.isTranscriptFollowed?.(id)
    ) {
      conversationEventsStore._resync(listener)
      return
    }
    const previous = watchdogs.get(id)
    const due =
      !previous ||
      previous.changed ||
      progressed.has(id) ||
      Date.now() - previous.at >= previous.interval
    if (!due) {
      conversationEventsStore._resync(listener)
      return
    }
    const record: WatchdogReload = {
      at: Date.now(),
      interval: previous?.interval ?? STREAM_SILENCE_MS,
      changed: false,
    }
    watchdogs.set(id, record)
    progressed.delete(id)
    delayReopen(id)
    conversationEventsStore._release(id)
    const before = transcriptSignature(id)
    await handlers.reload(chat)
    // Detached, or the stream answered, while the chat loaded
    if (watchdogs.get(id) !== record || !handlers.isShown(id)) return
    record.changed = transcriptSignature(id) !== before
    record.interval = record.changed
      ? STREAM_SILENCE_MS
      : Math.min(record.interval * 2, WATCHDOG_RELOAD_MAX_MS)
    progressed.delete(id)
    await conversationEventsStore._recover(chat)
  },

  /**
   * A resync or 503: the stream closes quietly and the state read decides whether it reopens. The
   * reopen waits at least `retryAfter`, twice as long on each repeat up to the cap, with jitter.
   */
  _resync(listener: Listener, retryAfter = 0) {
    // A detached or replaced listener reads nothing
    if (!isCurrent(listener)) return
    const { id } = listener.chat
    delayReopen(id, retryAfter)
    conversationEventsStore._release(id)
    // The stream reopens after the last cursor it accepted, with the approvals it still holds: the
    // replay from the start would clear the loaded open turn, and attach drops the approvals
    // _recover handles its own failures, so nothing waits on it
    const approvals = pendingDecisionsStore.list(id)
    // They are the seed's from here on: a read that finds the reply idle drops them with it
    const own = seededByRead.get(id) ?? new Set<string>()
    approvals.forEach((item) => own.add(item.item_id))
    seededByRead.set(id, own)
    conversationEventsStore._recover(listener.chat, { cursor: listener.lastEventId, approvals })
  },

  /**
   * The state read after a resync or 503. A failed read is tried again after the grown reopen delay
   * while the chat is shown and not listened to, so a live reply is not left without its stream; a
   * conversation gone or not readable is not.
   * After a good read, a shown chat whose reply is not running is reconciled, attached or not.
   */
  async _recover(chat: Conversation, seed?: LiveSeed) {
    const { id } = chat
    const failure = await conversationEventsStore._readState(
      handlers?.currentChat(id) ?? chat,
      seed
    )
    if (!failure) {
      conversationEventsStore._reconcileIfIdle(chat)
      return
    }
    conversationEventsStore._retryRead(chat, seed, failure)
  },

  /**
   * Reads the state again after the grown reopen delay while the chat is shown and not listened to;
   * a conversation gone or not readable is not read again. One timer per chat.
   */
  _retryRead(chat: Conversation, seed: LiveSeed | undefined, failure: { error: unknown }) {
    const { id } = chat
    const status = errorStatus(failure.error)
    if (status && FATAL_STATUSES.has(status)) return
    const retry = () => handlers?.isShown(id) && !conversationEventsStore.isAttached(id)
    if (!retry() || retryScheduled.has(id)) return
    const timer = setTimeout(() => {
      retryScheduled.delete(id)
      // The approvals decided since the failed read are not put back
      const fresh = seed && { cursor: seed.cursor, approvals: pendingDecisionsStore.list(id) }
      if (retry()) conversationEventsStore._recover(chat, fresh)
    }, delayReopen(id))
    retryScheduled.set(id, timer)
  },

  /**
   * The cursor was refused: the chat is loaded again, which listens again with a fresh cursor. Each
   * refusal in a row waits longer; past the cap the stream stays closed, the poll takes over, and
   * the chat is loaded once more after a cooldown.
   */
  async _restart(listener: Listener) {
    // A detached or replaced listener reloads nothing
    if (!isCurrent(listener)) return
    const { chat } = listener
    listeners.delete(chat.id)
    const refused = (restarts.get(chat.id) ?? 0) + 1
    restarts.set(chat.id, refused)
    if (refused > MAX_CURSOR_RESTARTS) {
      conversationEventsStore._scheduleRefusedRetry(chat)
      return
    }
    delayReopen(chat.id)
    if (!handlers) {
      conversationEventsStore.attach(chat)
      return
    }
    await handlers.reload(chat)
    if (!handlers.isShown(chat.id)) return
    // Joins the read the reload started; a failed read is retried by `_recover`
    await conversationEventsStore._recover(chat)
  },

  /**
   * One timer per chat. When it fires, a chat still shown and not listened to is loaded again; the
   * refusal count is not reset here, only a stream that accepts a cursor resets it.
   */
  _scheduleRefusedRetry(chat: Conversation) {
    const { id } = chat
    if (refusedCooldowns.has(id)) return
    const timer = setTimeout(async () => {
      refusedCooldowns.delete(id)
      if (!handlers?.isShown(id) || conversationEventsStore.isAttached(id)) return
      await handlers.reload(chat)
      if (handlers.isShown(id)) await conversationEventsStore._recover(chat)
    }, REFUSED_COOLDOWN_MS)
    refusedCooldowns.set(id, timer)
  },

  /**
   * Called after a successful recovery read only. The state just read decides: no reply running means
   * idle, whether or not the chat stays attached (an idle CodeMinion session keeps its listener).
   */
  _reconcileIfIdle(chat: Conversation) {
    const { id } = chat
    if (handlers?.isShown(id) && !isLive(conversationStateStore.get(id))) {
      handlers.reconcile(handlers.currentChat(id) ?? chat)
    }
  },

  /** One event of the chat's stream; dropped once the chat is no longer listened to */
  _dispatch(chatId: string, event: ConversationEvent) {
    const listener = listeners.get(chatId)
    if (!listener) return
    const { chat } = listener
    handlers?.dispatch(chat, event)
    if (event.type === 'conversation_state') stateEventOrder.set(chatId, nextOrder())
    if (event.type === 'conversation_state') keptEntries.noteState(chat, isLive(event.state))
    if (
      event.type === 'conversation_state' &&
      !isLive(event.state) &&
      !keepsListening(event.state, chat)
    ) {
      conversationEventsStore.detach(chatId)
    }
  },
}
