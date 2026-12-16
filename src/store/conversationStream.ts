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

import { conversationStateStore } from '@/store/conversationState'
import { withDeadline } from '@/store/utils/deadline'
import { TOOL_CALL_DECISION_STATES, ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Conversation, Thought } from '@/types/entity/conversation'
import type {
  ConversationEvent,
  ConversationFrame,
  ConversationState,
  ConversationStopPhase,
  ConversationStateItem,
  PendingDecision,
} from '@/types/entity/conversationStream'
import api from '@/utils/api'
import { readSse, type SseEvent } from '@/utils/sse'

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
  /** `POST …/stop`: stops whatever runs the conversation's turn */
  stop(conversationId: string): Promise<unknown>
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

  stop: (conversationId) => api.post(`${conversationPath(conversationId)}/stop`),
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
 * attached while it can be stopped, though no reply runs, and while a stop is under way
 */
const keepsListening = (state?: ConversationState): boolean =>
  !!state?.can_stop || stopPhase(state) !== null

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
  const find = (thoughts: Thought[] | undefined): Thought | null => {
    for (const thought of thoughts ?? []) {
      if (thought.id === id) return thought
      const child = find(thought.children)
      if (child) return child
    }
    return null
  }
  const items = chat.history.flat()
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const step = find(items[index].thoughts)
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

/** The order of events against a feed: a state read's issue, a stream's first line */
let orderClock = 0
export const nextOrder = (): number => {
  orderClock += 1
  return orderClock
}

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
}

interface Listener {
  chat: Conversation
  controller: AbortController
  /** The last SSE `id` seen: the cursor after the batch it ended */
  lastEventId: string | null
  retryMs: number
  /** A turn's frame landed on an entry: the turn runs on this stream, not on a reply replay */
  carriesTurns: boolean
}

const DEFAULT_RETRY_MS = 3_000
const BACKOFF_MAX_MS = 30_000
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
/** How long a state read may take, through its JSON body, before it counts as failed */
const STATE_READ_TIMEOUT_MS = 10_000

const listeners = new Map<string, Listener>()
/** The state GET in flight per chat: a second caller reuses it */
const stateRequests = new Map<string, Promise<{ error: unknown } | null>>()
/** The delay a resync or 503 set before the chat's next events request */
const reopens = new Map<string, { backoff: number; notBefore: number }>()
/**
 * How many frames landed on an entry per chat: the single "frames landed" signal. It outlives the
 * listener, so a poll that started before a detach still sees the frames that came in meanwhile.
 */
const framesLanded = new Map<string, number>()
let handlers: ConversationEventHandlers | null = null

/** Whether each chat's events stream is open now: Send waits for a running reply only while it is */
export const conversationConnectionStore = proxy<{ connected: Record<string, boolean> }>({
  connected: {},
})

/** The chat object of the id: the shown one, else the one its listener holds */
const chatOf = (chatId: string): Conversation | null | undefined =>
  handlers?.currentChat(chatId) ?? listeners.get(chatId)?.chat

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
  const backoff = reopens.get(chatId)?.backoff ?? RESYNC_BASE_MS
  const grown = Math.min(backoff, BACKOFF_MAX_MS / (1 + JITTER_RATIO))
  const wait = withJitter(Math.max(grown, retryAfter))
  reopens.set(chatId, {
    backoff: Math.min(Math.max(backoff, retryAfter) * 2, BACKOFF_MAX_MS),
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
export const conversationEventsStore = {
  setHandlers(next: ConversationEventHandlers) {
    handlers = next
  },

  setClient(next: ConversationStreamClient) {
    client = next
  },

  /** Listens to the chat from its open turn, with no cursor */
  attach(chat: Conversation) {
    conversationEventsStore.detach(chat.id)
    pendingDecisionsStore.clear(chat.id)
    handlers?.reset(chat)
    const listener: Listener = {
      chat,
      controller: new AbortController(),
      lastEventId: null,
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
   * the reply runs or waits and the chat is still the shown one. A failure only logs.
   */
  refreshState(chat: Conversation): Promise<void> {
    return conversationEventsStore._readState(chat).then(() => undefined)
  },

  /** refreshState, resolving to its failure, or null when the state was read or not needed */
  _readState(chat: Conversation): Promise<{ error: unknown } | null> {
    if (conversationEventsStore.isAttached(chat.id)) return Promise.resolve(null)
    const inFlight = stateRequests.get(chat.id)
    if (inFlight) return inFlight
    const issued = nextOrder()
    const read = async (): Promise<{ error: unknown } | null> => {
      try {
        // A result after the deadline settles a promise already rejected: it is never dispatched
        const item = await withDeadline(
          (signal) => client.state(chat.id, signal),
          STATE_READ_TIMEOUT_MS,
          `State read timed out after ${STATE_READ_TIMEOUT_MS} ms`
        )
        handlers?.dispatch(chat, item)
        keptEntries.noteState(chat, isLive(item.state), issued)
        if (
          (isLive(item.state) || keepsListening(item.state)) &&
          handlers?.isShown(chat.id) &&
          !conversationEventsStore.isAttached(chat.id)
        ) {
          conversationEventsStore.attach(handlers.currentChat(chat.id) ?? chat)
        }
        return null
      } catch (error) {
        console.error('Conversation state not read:', error)
        keptEntries.settle(chat)
        return { error }
      } finally {
        // A read that timed out leaves a newer read's entry in place
        if (stateRequests.get(chat.id) === request) stateRequests.delete(chat.id)
      }
    }
    const request = read()
    stateRequests.set(chat.id, request)
    return request
  },

  detach(chatId: string) {
    const chat = chatOf(chatId)
    const state = conversationStateStore.get(chatId)
    if (chat && state && !isLive(state)) keptEntries.settle(chat)
    listeners.get(chatId)?.controller.abort()
    listeners.delete(chatId)
    delete conversationConnectionStore.connected[chatId]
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
    // A detached or replaced listener makes no further request
    while (!signal.aborted && isCurrent(listener)) {
      try {
        // Sequential by design: each connection resumes after the previous one's last id
        // eslint-disable-next-line no-await-in-loop
        const response = await client.events(listener.chat.id, listener.lastEventId, signal)
        // The stream opened: the next resync or 503 waits from the base again
        reopens.delete(listener.chat.id)
        setConnected(listener, true)
        // eslint-disable-next-line no-await-in-loop
        await readSse(response.body!, {
          onRetry: (ms) => {
            listener.retryMs = ms
          },
          onEvent: (message) => conversationEventsStore._onEvent(listener, message),
        })
        if (signal.aborted) return
        setConnected(listener, false)
        backoff = listener.retryMs
        // The server closed the stream (its lifetime, a shutdown): reconnect after `retry`
        // eslint-disable-next-line no-await-in-loop
        await sleep(listener.retryMs, signal)
      } catch (error) {
        if (isAbort(error, signal)) return
        setConnected(listener, false)
        if (conversationEventsStore._endsOn(listener, error)) return
        // eslint-disable-next-line no-await-in-loop
        await sleep(Math.max(backoff, listener.retryMs), signal)
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS)
      }
    }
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
    // The server lost its place: the state is read once, and the stream reopens only if live
    if (event === 'resync') {
      conversationEventsStore._resync(listener)
      return
    }
    const parsed = parseEvent(event, data)
    if (parsed) conversationEventsStore._dispatch(listener.chat.id, parsed)
    if (id) listener.lastEventId = id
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
    conversationEventsStore.detach(id)
    // _recover handles its own failures, so nothing waits on it
    conversationEventsStore._recover(listener.chat)
  },

  /**
   * The state read after a resync or 503. A failed read is tried again after the grown reopen delay
   * while the chat is shown and not listened to, so a live reply is not left without its stream; a
   * conversation gone or not readable is not.
   */
  async _recover(chat: Conversation) {
    const { id } = chat
    const failure = await conversationEventsStore._readState(handlers?.currentChat(id) ?? chat)
    if (!failure) {
      conversationEventsStore._reconcileIfIdle(chat)
      return
    }
    const status = errorStatus(failure.error)
    if (status && FATAL_STATUSES.has(status)) return
    const retry = () => handlers?.isShown(id) && !conversationEventsStore.isAttached(id)
    if (!retry()) return
    setTimeout(() => {
      if (retry()) conversationEventsStore._recover(chat)
    }, delayReopen(id))
  },

  /** The cursor was refused: the chat is loaded again with no cursor */
  async _restart(listener: Listener) {
    // A detached or replaced listener reloads nothing
    if (!isCurrent(listener)) return
    listener.lastEventId = null
    const { chat } = listener
    listeners.delete(chat.id)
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
   * Called after a successful recovery read only. Not attached after that read means idle, because a
   * live state attaches inside `_readState`.
   */
  _reconcileIfIdle(chat: Conversation) {
    const { id } = chat
    if (handlers?.isShown(id) && !conversationEventsStore.isAttached(id)) {
      handlers.reconcile(handlers.currentChat(id) ?? chat)
    }
  },

  /** One event of the chat's stream; dropped once the chat is no longer listened to */
  _dispatch(chatId: string, event: ConversationEvent) {
    const listener = listeners.get(chatId)
    if (!listener) return
    const { chat } = listener
    handlers?.dispatch(chat, event)
    if (event.type === 'conversation_state') keptEntries.noteState(chat, isLive(event.state))
    if (
      event.type === 'conversation_state' &&
      !isLive(event.state) &&
      !keepsListening(event.state)
    ) {
      conversationEventsStore.detach(chatId)
    }
  },
}
