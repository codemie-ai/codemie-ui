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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  conversationEventsStore,
  createConversationStreamClient,
  decisionStepState,
  isLive,
  sendEnded,
  stopPhase,
  type ConversationEventHandlers,
  type ConversationStreamClient,
} from '@/store/conversationStream'
import { ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import type {
  ConversationEvent,
  PendingDecision,
  TurnFramesItem,
} from '@/types/entity/conversationStream'
import api from '@/utils/api'

vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>()
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), stream: vi.fn() } }
})

const CHAT_ID = 'chat-1'
const chat = { id: CHAT_ID, history: [], assistantIds: [], assistantData: [] } as Conversation

const frames = (seq: number, count = 1): TurnFramesItem => ({
  type: 'turn_frames',
  source: 'assistant',
  history_ref: { kind: 'assistant', ref: 'req-1' },
  seq,
  time: '2026-12-02T10:00:00Z',
  kind: 'frames',
  origin: 'assistant',
  chat: Array.from({ length: count }, (_, index) => ({
    frame_id: `assistant:${seq}:${index}`,
    generated_chunk: `${seq}.${index} `,
    generated: null,
    thought: null,
    last: false,
  })),
})

/** One SSE event per item; the batch's cursor on its last event, as the backend writes it */
const batch = (cursor: string | null, ...items: ConversationEvent[]) =>
  items
    .map((item, index) => {
      const id = cursor && index === items.length - 1 ? `id: ${cursor}\n` : ''
      return `event: ${item.type}\ndata: ${JSON.stringify(item)}\n${id}\n`
    })
    .join('')

/** An open SSE response that sends this text and closes, as the server does after its lifetime */
const sse = (text: string) => new Response(`retry: 0\n\n: keep-alive\n\n${text}`)

/** A connection that stays open until it is aborted */
const held = (_id: string, _cursor: string | null, signal: AbortSignal) =>
  new Promise<Response>((_resolve, reject) => {
    signal.addEventListener('abort', () =>
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    )
  })

/** A request that never settles */
const neverSettles = () =>
  new Promise<never>(() => {
    // Held open for good
  })

const createClient = () => ({
  events: vi.fn<ConversationStreamClient['events']>(held),
  state: vi.fn(),
  decide: vi.fn(),
  stop: vi.fn(async () => undefined),
})

const createHandlers = () => ({
  reset: vi.fn<ConversationEventHandlers['reset']>(),
  dispatch: vi.fn<ConversationEventHandlers['dispatch']>(),
  reload: vi.fn<ConversationEventHandlers['reload']>(async () => undefined),
  isShown: vi.fn<ConversationEventHandlers['isShown']>(() => true),
  currentChat: vi.fn<ConversationEventHandlers['currentChat']>(() => chat),
  reconcile: vi.fn<ConversationEventHandlers['reconcile']>(),
  ownedLocally: vi.fn<ConversationEventHandlers['ownedLocally']>(() => false),
})

const stateItem = (reply: string) =>
  ({
    type: 'conversation_state',
    state: { reply, can_stop: reply === 'running', input: '', sources: {} },
  } as ConversationEvent)

/** A session between turns: idle, with the session still stoppable or not (merged fields only) */
const minionIdle = (canStop: boolean) =>
  ({
    type: 'conversation_state',
    state: {
      reply: 'idle',
      can_stop: canStop,
      input: 'message',
      sources: { other: { reply: 'idle', can_stop: false, input: null, status: null } },
    },
  } as ConversationEvent)

/** A stopping session: no reply live, `can_stop` false, the merged stop phase set */
const stoppingState = (stop_phase: string = 'stopping') =>
  ({
    type: 'conversation_state',
    state: {
      reply: 'idle',
      can_stop: false,
      input: 'continue',
      stop_phase,
      sources: {
        any: { reply: 'idle', can_stop: false, input: null, status: 'stopping', stop_phase },
      },
    },
  } as ConversationEvent)

const decision = (kind: string, state: PendingDecision['state']): PendingDecision => ({
  item_id: 'item-1',
  requested_by: { kind, id: 'src-1', name: 'Source' },
  card: { pending_tool_call_id: 'call-1', tool_name: 'tool', tool_args: {} },
  state,
  updated_at: '2026-12-08T00:00:00Z',
})

/** The generated text of every frame the handlers received, in order */
const appliedText = (handlers: ReturnType<typeof createHandlers>) =>
  handlers.dispatch.mock.calls.flatMap(([, event]) =>
    event.type === 'turn_frames' ? event.chat.map((frame) => frame.generated_chunk) : []
  )

describe('conversation stream client', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens the events stream with no cursor first, then resumes with Last-Event-ID', async () => {
    const client = createConversationStreamClient()
    const { signal } = new AbortController()

    await client.events('c 1', null, signal)
    await client.events('c 1', 'cur-7', signal)

    expect(api.get).toHaveBeenNthCalledWith(1, 'v1/conversations/c%201/events', {
      signal,
      skipErrorHandling: true,
    })
    expect(api.get).toHaveBeenNthCalledWith(2, 'v1/conversations/c%201/events', {
      headers: { 'Last-Event-ID': 'cur-7' },
      signal,
      skipErrorHandling: true,
    })
  })

  it('stops through the one conversation stop', async () => {
    const client = createConversationStreamClient()

    await client.stop('c 1')

    expect(api.post).toHaveBeenCalledWith('v1/conversations/c%201/stop')
  })

  it('reads the conversation state through the state endpoint', async () => {
    const item = { type: 'conversation_state', state: { reply: 'idle' } }
    vi.mocked(api.get).mockResolvedValue({ json: async () => item } as never)

    const { signal } = new AbortController()

    const result = await createConversationStreamClient().state('c 1', signal)

    expect(api.get).toHaveBeenCalledWith('v1/conversations/c%201/state', {
      skipErrorHandling: true,
      signal: expect.any(AbortSignal),
    })
    expect(result).toEqual(item)
  })

  it('decides through a streamed request and returns its reader', async () => {
    const reader = { read: vi.fn() }
    vi.mocked(api.stream).mockResolvedValue(reader as never)
    const controller = new AbortController()

    const result = await createConversationStreamClient().decide(
      'c 1',
      'item-1',
      ToolCallAction.ALLOW,
      controller
    )

    expect(api.stream).toHaveBeenCalledWith(
      'v1/conversations/c%201/decisions',
      { item_id: 'item-1', action: ToolCallAction.ALLOW, scope: 'once' },
      controller,
      'POST',
      { errorToast: false }
    )
    expect(result).toBe(reader)
  })
})

describe('sendEnded', () => {
  it('tracks a fed entry apart from its end', () => {
    const entry = {} as ChatMessage

    sendEnded.feed(entry)
    expect(sendEnded.isFed(entry)).toBe(true)
    expect(sendEnded.has(entry)).toBe(false)

    sendEnded.mark(entry)
    expect(sendEnded.has(entry)).toBe(true)

    sendEnded.unfeed(entry)
    expect(sendEnded.isFed(entry)).toBe(false)
    expect(sendEnded.has(entry)).toBe(true)

    sendEnded.forget(entry)
    expect(sendEnded.has(entry)).toBe(false)
  })
})

describe('isLive', () => {
  const stateOf = (reply: string) => ({ reply, can_stop: false, input: '', sources: {} })

  it.each([
    ['running', true],
    ['waiting', true],
    ['idle', false],
    ['failed', false],
  ])('%s reply is live: %s', (reply, expected) => {
    expect(isLive(stateOf(reply))).toBe(expected)
  })

  it('is not live without a state', () => {
    expect(isLive()).toBe(false)
  })
})

describe('stopPhase', () => {
  const state = (stop_phase: unknown, sources: Record<string, object> = {}) =>
    ({ reply: 'idle', can_stop: false, input: 'continue', stop_phase, sources } as never)
  const source = (overrides: object) => ({
    reply: 'idle',
    can_stop: false,
    input: null,
    status: null,
    ...overrides,
  })

  it('is none without a state or a merged stop phase', () => {
    expect(stopPhase(undefined)).toBeNull()
    expect(stopPhase(state(null))).toBeNull()
    expect(stopPhase(state(undefined))).toBeNull()
  })

  it('reads the merged stop phase the backend sends', () => {
    expect(stopPhase(state('stopping'))).toBe('stopping')
    expect(stopPhase(state('after_step'))).toBe('after_step')
  })

  it('reads no source: a stopping status or the private detail key is not a stop phase', () => {
    const sources = {
      a: source({ status: 'stopping', stop_phase: 'stopping' }),
      b: source({ detail: { stop_requested: true } }),
    }
    expect(stopPhase(state(null, sources))).toBeNull()
  })

  it('treats an unknown value as none', () => {
    expect(stopPhase(state('later'))).toBeNull()
  })
})

describe('conversationEventsStore', () => {
  let client: ReturnType<typeof createClient>
  let handlers: ReturnType<typeof createHandlers>

  beforeEach(() => {
    client = createClient()
    handlers = createHandlers()
    conversationEventsStore.setClient(client)
    conversationEventsStore.setHandlers(handlers)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    vi.useRealTimers()
  })

  it('listens from the open turn with a fresh start, then reconnects with the last event id', async () => {
    client.events.mockResolvedValueOnce(sse(batch('cur-1', frames(1), frames(2))))

    conversationEventsStore.attach(chat)

    expect(handlers.reset).toHaveBeenCalledWith(chat)
    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))
    expect(client.events.mock.calls[0][1]).toBeNull()
    expect(client.events.mock.calls[1][1]).toBe('cur-1')
    expect(conversationEventsStore.lastEventId(CHAT_ID)).toBe('cur-1')
    expect(appliedText(handlers)).toEqual(['1.0 ', '2.0 '])
  })

  it('keeps the cursor of the last batch that ended: an event with no id does not move it', async () => {
    client.events
      .mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
      .mockResolvedValueOnce(sse(batch(null, frames(2))))

    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(3))
    expect(client.events.mock.calls[2][1]).toBe('cur-1')
  })

  it('hands every turn_frames item on as it comes: the entries apply each frame_id once', async () => {
    client.events
      // The connection drops in the middle of a batch: its frames came, its id did not
      .mockResolvedValueOnce(sse(batch('cur-1', frames(1)) + batch(null, frames(2, 2))))
      // The next one resumes from cur-1 and replays the whole batch, then goes on
      .mockResolvedValueOnce(sse(batch('cur-2', frames(2, 2), frames(3))))

    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(3))
    expect(appliedText(handlers)).toEqual(['1.0 ', '2.0 ', '2.1 ', '2.0 ', '2.1 ', '3.0 '])
  })

  it('passes a frame without a frame_id and decisions on as they come', async () => {
    const assistantFrames = {
      ...frames(5),
      chat: [{ ...frames(5).chat[0], frame_id: undefined }],
    }
    const decision = {
      type: 'decision',
      item: { item_id: 'i-1', state: 'pending' },
    } as unknown as ConversationEvent
    client.events.mockResolvedValueOnce(sse(batch('cur-1', assistantFrames, decision, decision)))

    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))
    expect(appliedText(handlers)).toEqual(['5.0 '])
    expect(
      handlers.dispatch.mock.calls.filter(([, event]) => event.type === 'decision')
    ).toHaveLength(2)
  })

  it('a re-attach (a reloaded chat) starts with no cursor and a fresh frame set', async () => {
    client.events.mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
    conversationEventsStore.attach(chat)
    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))

    client.events.mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
    conversationEventsStore.attach(chat)
    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(4))

    expect(client.events.mock.calls[2][1]).toBeNull()
    expect(appliedText(handlers)).toEqual(['1.0 ', '1.0 '])
  })

  it('carries turns once a frame landed on an entry, not when a turn arrives', async () => {
    client.events.mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))
    expect(conversationEventsStore.carriesTurns(CHAT_ID)).toBe(false)

    conversationEventsStore.noteTurnCarried(CHAT_ID)
    expect(conversationEventsStore.carriesTurns(CHAT_ID)).toBe(true)
  })

  it('counts the frames landed per chat, with no listener and across a re-attach', async () => {
    const before = conversationEventsStore.framesLanded(CHAT_ID)
    conversationEventsStore.noteTurnCarried(CHAT_ID)
    expect(conversationEventsStore.framesLanded(CHAT_ID)).toBe(before + 1)

    client.events.mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
    conversationEventsStore.attach(chat)
    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))
    conversationEventsStore.noteTurnCarried(CHAT_ID)
    conversationEventsStore.detach(CHAT_ID)
    conversationEventsStore.attach(chat)

    expect(conversationEventsStore.framesLanded(CHAT_ID)).toBe(before + 2)
    expect(conversationEventsStore.framesLanded('other-chat')).toBe(0)
  })

  it('a refused cursor (422) drops it and reloads the chat, which listens again', async () => {
    client.events
      .mockResolvedValueOnce(sse(batch('cur-1', frames(1))))
      .mockRejectedValueOnce({ status: 422, parsedError: { message: 'Invalid cursor' } })
    // The state read after the restart succeeds: a failed one is retried on a timer that outlives the test
    client.state.mockResolvedValue(stateItem('idle'))

    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(handlers.reload).toHaveBeenCalledWith(chat))
    expect(client.events).toHaveBeenCalledTimes(2)
  })

  it.each([403, 404])('stops listening on %s', async (status) => {
    vi.useFakeTimers()
    client.events.mockRejectedValueOnce({ status })

    conversationEventsStore.attach(chat)
    await vi.advanceTimersByTimeAsync(60_000)

    expect(client.events).toHaveBeenCalledTimes(1)
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('reconnects after the server retry delay and backs off on failures, with the same cursor', async () => {
    vi.useFakeTimers()
    client.events
      .mockResolvedValueOnce(new Response(`retry: 3000\n\n${batch('cur-1', frames(1))}`))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockRejectedValueOnce({ status: 500 })

    conversationEventsStore.attach(chat)
    await vi.advanceTimersByTimeAsync(0)
    expect(client.events).toHaveBeenCalledTimes(1)

    // The server closed the stream: reconnect after its retry delay
    await vi.advanceTimersByTimeAsync(3_000)
    expect(client.events).toHaveBeenCalledTimes(2)
    // A network failure: the same delay
    await vi.advanceTimersByTimeAsync(2_999)
    expect(client.events).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(client.events).toHaveBeenCalledTimes(3)
    // A 500 after it: twice the delay
    await vi.advanceTimersByTimeAsync(5_999)
    expect(client.events).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(client.events).toHaveBeenCalledTimes(4)
    expect(client.events.mock.calls.slice(1).map((call) => call[1])).toEqual([
      'cur-1',
      'cur-1',
      'cur-1',
    ])
  })

  it('detach aborts the open connection and drops what it still sends', async () => {
    conversationEventsStore.attach(chat)
    const signal = client.events.mock.calls[0][2]

    conversationEventsStore.detach(CHAT_ID)
    conversationEventsStore._dispatch(CHAT_ID, frames(1))

    expect(signal.aborted).toBe(true)
    expect(handlers.dispatch).not.toHaveBeenCalled()
  })

  it('an idle conversation_state on the stream detaches it, and nothing re-opens it', async () => {
    vi.useFakeTimers()
    client.events.mockResolvedValueOnce(
      new Response(`retry: 3000\n\n${batch('cur-1', stateItem('idle'))}`)
    )

    conversationEventsStore.attach(chat)
    await vi.advanceTimersByTimeAsync(60_000)

    expect(handlers.dispatch).toHaveBeenCalledWith(chat, stateItem('idle'))
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
    expect(client.events).toHaveBeenCalledTimes(1)
  })

  it('an idle state during a backoff wait stops the retry', async () => {
    vi.useFakeTimers()
    client.events.mockRejectedValueOnce({ status: 500 })

    conversationEventsStore.attach(chat)
    await vi.advanceTimersByTimeAsync(0)
    conversationEventsStore._dispatch(CHAT_ID, stateItem('idle'))
    await vi.advanceTimersByTimeAsync(60_000)

    expect(client.events).toHaveBeenCalledTimes(1)
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('a 422 restart drops its own listener before the reload', async () => {
    let attachedDuringReload: boolean | undefined
    handlers.reload.mockImplementationOnce(async () => {
      attachedDuringReload = conversationEventsStore.isAttached(CHAT_ID)
    })
    client.events.mockRejectedValueOnce({ status: 422 })
    client.state.mockResolvedValue(stateItem('idle'))

    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(handlers.reload).toHaveBeenCalledWith(chat))
    expect(attachedDuringReload).toBe(false)
    expect(client.events).toHaveBeenCalledTimes(1)
  })
})

describe('decisionStepState', () => {
  it('reads an approved CodeMinion approval as Allowed: its call runs in the sandbox', () => {
    expect(decisionStepState(decision('codeminion', 'approved'))).toEqual({
      aborted: false,
      interrupted: false,
      in_progress: false,
      message: 'Allowed',
    })
  })

  it('keeps the assistant approval state for an assistant approval', () => {
    expect(decisionStepState(decision('assistant', 'approved'))?.message).not.toBe('Allowed')
  })
})

describe('a CodeMinion session between turns', () => {
  let client: ReturnType<typeof createClient>
  let handlers: ReturnType<typeof createHandlers>

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    client = createClient()
    handlers = createHandlers()
    conversationEventsStore.setClient(client)
    conversationEventsStore.setHandlers(handlers)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    vi.restoreAllMocks()
  })

  it('attaches on a state read while the session can still be stopped', async () => {
    client.state.mockResolvedValue(minionIdle(true))

    await conversationEventsStore._readState(chat)

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
  })

  it('stays attached when an idle state of a stoppable session comes on the stream', () => {
    conversationEventsStore.attach(chat)

    conversationEventsStore._dispatch(CHAT_ID, minionIdle(true))

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
  })

  it('stays attached while the merged stop phase is stopping, though can_stop is already false', () => {
    conversationEventsStore.attach(chat)

    conversationEventsStore._dispatch(CHAT_ID, stoppingState())

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
  })

  it('stays attached while a stop waits for the current step', () => {
    conversationEventsStore.attach(chat)

    conversationEventsStore._dispatch(CHAT_ID, stoppingState('after_step'))

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
  })

  it('detaches when only a source says stopping and the merged state has no stop phase', () => {
    conversationEventsStore.attach(chat)

    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: {
        reply: 'idle',
        can_stop: false,
        input: 'continue',
        stop_phase: null,
        sources: {
          any: {
            reply: 'idle',
            can_stop: false,
            input: null,
            status: 'stopping',
            detail: { stop_requested: true },
          },
        },
      },
    } as ConversationEvent)

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('detaches as for any chat once the session can no longer be stopped', async () => {
    conversationEventsStore.attach(chat)
    conversationEventsStore._dispatch(CHAT_ID, minionIdle(false))
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)

    client.state.mockResolvedValue(minionIdle(false))
    await conversationEventsStore._readState(chat)
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })
})

describe('conversationEventsStore.refreshState', () => {
  let client: ReturnType<typeof createClient>
  let handlers: ReturnType<typeof createHandlers>

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    client = createClient()
    handlers = createHandlers()
    conversationEventsStore.setClient(client)
    conversationEventsStore.setHandlers(handlers)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    vi.restoreAllMocks()
  })

  it('applies an idle state from one GET and opens no events stream', async () => {
    client.state.mockResolvedValue(stateItem('idle'))

    await conversationEventsStore.refreshState(chat)

    expect(client.state).toHaveBeenCalledTimes(1)
    expect(client.state).toHaveBeenCalledWith(CHAT_ID, expect.any(AbortSignal))
    expect(handlers.dispatch).toHaveBeenCalledWith(chat, stateItem('idle'))
    expect(client.events).not.toHaveBeenCalled()
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it.each(['running', 'waiting'])('opens the events stream for a %s reply', async (reply) => {
    client.state.mockResolvedValue(stateItem(reply))

    await conversationEventsStore.refreshState(chat)

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
    expect(client.events).toHaveBeenCalledTimes(1)
  })

  it('attaches the displayed chat object', async () => {
    const shown = { ...chat }
    handlers.currentChat.mockReturnValue(shown)
    client.state.mockResolvedValue(stateItem('running'))

    await conversationEventsStore.refreshState(chat)

    expect(handlers.reset).toHaveBeenCalledWith(shown)
  })

  it('two overlapping calls make one GET and one attach', async () => {
    client.state.mockResolvedValue(stateItem('running'))

    await Promise.all([
      conversationEventsStore.refreshState(chat),
      conversationEventsStore.refreshState(chat),
    ])

    expect(client.state).toHaveBeenCalledTimes(1)
    expect(handlers.reset).toHaveBeenCalledTimes(1)
    expect(client.events).toHaveBeenCalledTimes(1)
  })

  it('makes no GET while the events stream is open', async () => {
    conversationEventsStore.attach(chat)

    await conversationEventsStore.refreshState(chat)

    expect(client.state).not.toHaveBeenCalled()
  })

  it('attaches nothing when the chat is no longer shown once the GET resolves', async () => {
    handlers.isShown.mockReturnValue(false)
    client.state.mockResolvedValue(stateItem('running'))

    await conversationEventsStore.refreshState(chat)

    expect(handlers.dispatch).toHaveBeenCalledWith(chat, stateItem('running'))
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
    expect(client.events).not.toHaveBeenCalled()
  })

  it('a failed GET leaves the stream closed and only logs', async () => {
    client.state.mockRejectedValue({ status: 404 })

    await expect(conversationEventsStore.refreshState(chat)).resolves.toBeUndefined()

    expect(handlers.dispatch).not.toHaveBeenCalled()
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
    expect(console.error).toHaveBeenCalled()
  })

  it('a later call makes a new GET once the first settled', async () => {
    client.state.mockResolvedValue(stateItem('idle'))

    await conversationEventsStore.refreshState(chat)
    await conversationEventsStore.refreshState(chat)

    expect(client.state).toHaveBeenCalledTimes(2)
  })
})

describe('conversationEventsStore resync and 503', () => {
  const RESYNC_BASE_MS = 1_000
  const STATE_READ_TIMEOUT_MS = 10_000
  const resyncEvent = 'event: resync\ndata: {"reason":"listener_down"}\n\n'
  let client: ReturnType<typeof createClient>
  let handlers: ReturnType<typeof createHandlers>
  let count = 0
  let current: Conversation
  /** The jitter's random value, fixed */
  const randomAt = (value: number) =>
    vi
      .spyOn(crypto, 'getRandomValues')
      .mockImplementation(<T extends ArrayBufferView | null>(array: T) => {
        ;(array as unknown as Uint32Array)[0] = value
        return array
      })

  beforeEach(() => {
    vi.useFakeTimers()
    // Each test its own chat: the reopen delay is kept per chat across tests
    count += 1
    current = { ...chat, id: `resync-${count}` }
    client = createClient()
    handlers = createHandlers()
    handlers.currentChat.mockImplementation(() => current)
    conversationEventsStore.setClient(client)
    conversationEventsStore.setHandlers(handlers)
  })

  afterEach(() => {
    conversationEventsStore.detach(current.id)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const resyncs = {
    'a resync event': () => client.events.mockResolvedValueOnce(sse(resyncEvent)),
    'a 503': () => client.events.mockRejectedValueOnce({ status: 503 }),
  }

  it.each(Object.keys(resyncs) as (keyof typeof resyncs)[])(
    '%s reads the state once and reopens with no cursor while the reply runs',
    async (name) => {
      randomAt(0)
      resyncs[name]()
      client.state.mockResolvedValue(stateItem('running'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)

      expect(client.state).toHaveBeenCalledTimes(1)
      expect(client.state).toHaveBeenCalledWith(current.id, expect.any(AbortSignal))
      expect(
        handlers.dispatch.mock.calls.filter(([, event]) => (event.type as string) === 'resync')
      ).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(RESYNC_BASE_MS - 1)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(2)
      expect(client.events.mock.calls[1][1]).toBeNull()
      expect(client.state).toHaveBeenCalledTimes(1)
    }
  )

  it.each(Object.keys(resyncs) as (keyof typeof resyncs)[])(
    '%s with an idle reply keeps the events stream closed',
    async (name) => {
      resyncs[name]()
      client.state.mockResolvedValue(stateItem('idle'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(60_000)

      expect(client.state).toHaveBeenCalledTimes(1)
      expect(handlers.dispatch).toHaveBeenCalledWith(current, stateItem('idle'))
      expect(client.events).toHaveBeenCalledTimes(1)
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)
      expect(conversationEventsStore.isConnected(current.id)).toBe(false)
    }
  )

  describe('reconcile after a recovery read', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    it.each(Object.keys(resyncs) as (keyof typeof resyncs)[])(
      '%s with an idle reply reconciles the shown chat once',
      async (name) => {
        resyncs[name]()
        client.state.mockResolvedValue(stateItem('idle'))

        conversationEventsStore.attach(current)
        await vi.advanceTimersByTimeAsync(60_000)

        expect(handlers.reconcile).toHaveBeenCalledTimes(1)
        expect(handlers.reconcile).toHaveBeenCalledWith(current)
      }
    )

    it('a 422 reload with an idle reply reconciles once, on the read the reload started', async () => {
      client.events.mockRejectedValueOnce({ status: 422 })
      client.state.mockResolvedValue(stateItem('idle'))
      handlers.reload.mockImplementationOnce(async (reloaded) => {
        conversationEventsStore.refreshState(reloaded).catch(() => undefined)
      })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)

      expect(handlers.reconcile).toHaveBeenCalledTimes(1)
      expect(handlers.reconcile).toHaveBeenCalledWith(current)
      expect(client.state).toHaveBeenCalledTimes(1)
    })

    it('a live reply reattaches and does not reconcile', async () => {
      resyncs['a resync event']()
      client.state.mockResolvedValue(stateItem('running'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)

      expect(conversationEventsStore.isAttached(current.id)).toBe(true)
      expect(handlers.reconcile).not.toHaveBeenCalled()
    })

    it('a chat no longer shown is not reconciled', async () => {
      resyncs['a resync event']()
      client.state.mockResolvedValue(stateItem('idle'))
      handlers.isShown.mockReturnValue(false)

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)

      expect(client.state).toHaveBeenCalledTimes(1)
      expect(handlers.reconcile).not.toHaveBeenCalled()
    })

    it('a plain refreshState that reads idle does not reconcile', async () => {
      client.state.mockResolvedValue(stateItem('idle'))

      await conversationEventsStore.refreshState(current)

      expect(handlers.dispatch).toHaveBeenCalledWith(current, stateItem('idle'))
      expect(handlers.reconcile).not.toHaveBeenCalled()
    })

    it('a failed recovery read retries instead of reconciling', async () => {
      randomAt(0)
      resyncs['a 503']()
      client.state.mockRejectedValueOnce({ status: 500 }).mockResolvedValue(stateItem('running'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      expect(handlers.reconcile).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(2_000)
      expect(client.state).toHaveBeenCalledTimes(2)
      expect(handlers.reconcile).not.toHaveBeenCalled()
    })
  })

  describe('a 422 restart with a failed state read', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      randomAt(0)
    })

    it('reads the state again later and reconnects without the refused cursor', async () => {
      client.events.mockRejectedValueOnce({ status: 422 })
      client.state.mockRejectedValueOnce({ status: 500 }).mockResolvedValue(stateItem('running'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      expect(client.state).toHaveBeenCalledTimes(1)
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)

      await vi.advanceTimersByTimeAsync(2_000)
      expect(client.state).toHaveBeenCalledTimes(2)
      expect(conversationEventsStore.isAttached(current.id)).toBe(true)
      await vi.advanceTimersByTimeAsync(10)
      expect(client.events).toHaveBeenCalledTimes(2)
      expect(client.events.mock.calls[1][1]).toBeNull()
    })

    it('schedules no further read once the chat is no longer shown', async () => {
      client.events.mockRejectedValueOnce({ status: 422 })
      client.state.mockRejectedValueOnce({ status: 500 })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      handlers.isShown.mockReturnValue(false)
      await vi.advanceTimersByTimeAsync(60_000)

      expect(client.state).toHaveBeenCalledTimes(1)
    })
  })

  describe('state read deadline', () => {
    /** A state read that never settles; its signal is kept */
    const stalled = () => {
      const signals: AbortSignal[] = []
      client.state.mockImplementationOnce((_id: string, signal: AbortSignal) => {
        signals.push(signal)
        return neverSettles()
      })
      return signals
    }

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    it('a read that never settles fails without a status at the deadline and aborts its request', async () => {
      const signals = stalled()
      let failure: { error: unknown } | null | undefined
      conversationEventsStore._readState(current).then((result) => {
        failure = result
      })

      await vi.advanceTimersByTimeAsync(STATE_READ_TIMEOUT_MS - 1)
      expect(failure).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)

      expect(failure).toEqual({ error: expect.any(Error) })
      expect((failure?.error as { status?: number }).status).toBeUndefined()
      expect(signals[0].aborted).toBe(true)
    })

    it('a result after the deadline dispatches nothing and leaves the newer read in place', async () => {
      let resolveFirst!: (item: ConversationEvent) => void
      client.state
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve
            })
        )
        .mockImplementationOnce(() => neverSettles())

      conversationEventsStore._readState(current)
      await vi.advanceTimersByTimeAsync(STATE_READ_TIMEOUT_MS)
      conversationEventsStore._readState(current)
      expect(client.state).toHaveBeenCalledTimes(2)

      resolveFirst(stateItem('running'))
      await vi.advanceTimersByTimeAsync(0)
      conversationEventsStore._readState(current)

      expect(handlers.dispatch).not.toHaveBeenCalled()
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)
      expect(client.state).toHaveBeenCalledTimes(2)
    })

    it('a read that settles in time leaves no timer and no aborted request', async () => {
      client.state.mockResolvedValue(stateItem('idle'))
      const timers = vi.getTimerCount()

      await conversationEventsStore._readState(current)

      expect(vi.getTimerCount()).toBe(timers)
      const signal = client.state.mock.calls[0][1] as AbortSignal
      expect(signal).toBeInstanceOf(AbortSignal)
      expect(signal.aborted).toBe(false)
    })
  })

  describe('reopen backoff', () => {
    const BACKOFF_MAX_MS = 30_000
    const unavailable = (retryAfter?: string) => ({
      status: 503,
      ...(retryAfter ? { headers: new Headers({ 'Retry-After': retryAfter }) } : {}),
    })

    beforeEach(() => {
      client.state.mockResolvedValue(stateItem('running'))
    })

    it('waits at least Retry-After, then twice as long on the next 503', async () => {
      randomAt(0)
      client.events.mockRejectedValueOnce(unavailable('2')).mockRejectedValueOnce(unavailable())

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(1_999)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(3_999)
      expect(client.events).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(3)
    })

    /** The waits between events requests when every request is a 503 */
    const waitsOnRepeated503s = async () => {
      const times: number[] = []
      client.events.mockImplementation(async () => {
        times.push(Date.now())
        throw unavailable()
      })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(300_000)

      return times.slice(1).map((time, index) => time - times[index])
    }

    it('never waits more than the cap on repeated 503s, jitter included', async () => {
      randomAt(2 ** 32 - 1)

      const waits = await waitsOnRepeated503s()

      expect(Math.max(...waits)).toBeLessThanOrEqual(BACKOFF_MAX_MS)
      expect(waits.at(-1)).toBeGreaterThan(BACKOFF_MAX_MS - 1_000)
    })

    it('keeps jitter at the cap: two random values give two waits', async () => {
      let call = 0
      vi.spyOn(crypto, 'getRandomValues').mockImplementation(
        <T extends ArrayBufferView | null>(array: T) => {
          call += 1
          ;(array as unknown as Uint32Array)[0] = call % 2 ? 0 : 2 ** 32 - 1
          return array
        }
      )

      const waits = await waitsOnRepeated503s()

      expect(Math.max(...waits)).toBeLessThanOrEqual(BACKOFF_MAX_MS)
      expect(waits.at(-1)).not.toBe(waits.at(-2))
    })

    it('waits a Retry-After above the cap in full', async () => {
      randomAt(0)
      client.events.mockRejectedValueOnce(unavailable('120'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(119_999)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(2)
    })

    it('waits until a Retry-After given as an HTTP date', async () => {
      randomAt(0)
      vi.setSystemTime(new Date('2026-12-04T10:00:00Z'))
      client.events.mockRejectedValueOnce(unavailable('Fri, 04 Dec 2026 10:00:05 GMT'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(4_999)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(2)
    })

    it('reads retry_after from the error body when the header is hidden', async () => {
      randomAt(0)
      client.events.mockRejectedValueOnce({ status: 503, parsedError: { retry_after: 3 } })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(2_999)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(2)
    })

    it('a failed state read after a 503 is read again later, and a live reply reopens', async () => {
      randomAt(0)
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      client.events.mockRejectedValueOnce(unavailable())
      client.state.mockRejectedValueOnce({ status: 500 })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      expect(client.state).toHaveBeenCalledTimes(1)
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)

      await vi.advanceTimersByTimeAsync(2_000)
      expect(client.state).toHaveBeenCalledTimes(2)
      expect(conversationEventsStore.isAttached(current.id)).toBe(true)
      // The reopen follows at once: the failed read settled a tick after the clock started
      await vi.advanceTimersByTimeAsync(10)
      expect(client.events).toHaveBeenCalledTimes(2)
    })

    it('a stalled state read after a 503 times out into the backoff, and a live reply reopens', async () => {
      randomAt(0)
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      client.events.mockRejectedValueOnce(unavailable())
      client.state.mockImplementationOnce(() => neverSettles())

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      expect(client.state).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(STATE_READ_TIMEOUT_MS)
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)

      await vi.advanceTimersByTimeAsync(2_000)
      expect(client.state).toHaveBeenCalledTimes(2)
      expect(conversationEventsStore.isAttached(current.id)).toBe(true)
      await vi.advanceTimersByTimeAsync(10)
      expect(client.events).toHaveBeenCalledTimes(2)
    })

    it('a failed state read is not retried once the chat is not shown', async () => {
      randomAt(0)
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      client.events.mockRejectedValueOnce(unavailable())
      client.state.mockRejectedValueOnce({ status: 500 })

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(0)
      handlers.isShown.mockReturnValue(false)
      await vi.advanceTimersByTimeAsync(60_000)

      expect(client.state).toHaveBeenCalledTimes(1)
      expect(conversationEventsStore.isAttached(current.id)).toBe(false)
    })

    it('a successful open resets the wait to the base', async () => {
      randomAt(0)
      client.events.mockRejectedValueOnce(unavailable('2')).mockResolvedValueOnce(sse(resyncEvent))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(client.events).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(RESYNC_BASE_MS - 1)
      expect(client.events).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(client.events).toHaveBeenCalledTimes(3)
    })

    it('adds at most a fifth of the wait as jitter', async () => {
      randomAt(2 ** 32 - 1)
      client.events.mockRejectedValueOnce(unavailable('10'))

      conversationEventsStore.attach(current)
      await vi.advanceTimersByTimeAsync(11_000)
      expect(client.events).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(client.events).toHaveBeenCalledTimes(2)
    })
  })
})
