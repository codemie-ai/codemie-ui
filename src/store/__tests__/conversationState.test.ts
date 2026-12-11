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

import { closeProcessSteps } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { conversationEventsStore } from '@/store/conversationEvents'
import { conversationStateStore } from '@/store/conversationState'
import {
  conversationConnectionStore,
  type ConversationStreamClient,
} from '@/store/conversationStream'
import type { Conversation } from '@/types/entity/conversation'
import type { ConversationState } from '@/types/entity/conversationStream'

vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: {}, closeProcessSteps: vi.fn() }))
vi.mock('@/store/chats', () => ({ chatsStore: { currentChat: null, getChat: vi.fn() } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn() } }))

const CHAT_ID = 'chat-1'
const chat = { id: CHAT_ID, history: [], assistantIds: [], assistantData: [] } as Conversation

const state = (overrides: Partial<ConversationState> = {}): ConversationState => ({
  reply: 'running',
  can_stop: true,
  input: 'message',
  sources: {},
  ...overrides,
})

/** A session's state, between turns: it can be stopped unless it has ended (stopped or failed) */
const minion = (status: string): ConversationState => {
  const canStop = !['stopped', 'failed'].includes(status)
  return state({
    reply: 'idle',
    can_stop: canStop,
    input: 'continue',
    sources: {
      codeminion: { reply: 'idle', can_stop: canStop, input: 'continue', status, detail: {} },
    },
  })
}

/** A connection that stays open until it is aborted */
const held: ConversationStreamClient['events'] = (_id, _cursor, signal) =>
  new Promise<Response>((_resolve, reject) => {
    signal.addEventListener('abort', () =>
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    )
  })

/** An open SSE response that sends nothing more until aborted */
const openStream = () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('retry: 0\n\n'))
      },
    })
  )

const createClient = () => ({
  events: vi.fn<ConversationStreamClient['events']>(held),
  state: vi.fn(),
  decide: vi.fn(),
  stop: vi.fn(async () => undefined),
})

describe('conversationStateStore', () => {
  afterEach(() => {
    delete conversationStateStore.byChat[CHAT_ID]
  })

  it('keeps the latest state per chat', () => {
    conversationStateStore.apply(CHAT_ID, state({ reply: 'running' }))
    conversationStateStore.apply(CHAT_ID, state({ reply: 'idle', can_stop: false }))

    expect(conversationStateStore.get(CHAT_ID)).toMatchObject({ reply: 'idle', can_stop: false })
    expect(conversationStateStore.get('other')).toBeUndefined()
  })
})

describe('the conversation_state item on the events stream', () => {
  let client: ReturnType<typeof createClient>

  beforeEach(() => {
    vi.clearAllMocks()
    client = createClient()
    conversationEventsStore.setClient(client)
    conversationEventsStore.attach(chat)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    delete conversationStateStore.byChat[CHAT_ID]
  })

  it('becomes the chat state', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({ reply: 'running', can_stop: true }),
    })

    expect(conversationStateStore.get(CHAT_ID)).toMatchObject({ reply: 'running', can_stop: true })
  })

  it('keeps every source slice of the state as it came', () => {
    const sources = {
      assistant: { reply: 'running', can_stop: true, input: null, status: 'running' },
    }
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({ sources }),
    })

    expect(conversationStateStore.get(CHAT_ID)?.sources).toEqual(sources)
  })

  it('replaces the previous state: the latest one wins', () => {
    conversationEventsStore._dispatch(CHAT_ID, { type: 'conversation_state', state: state() })
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({ reply: 'idle', can_stop: false }),
    })

    expect(conversationStateStore.get(CHAT_ID)).toMatchObject({ reply: 'idle', can_stop: false })
  })

  it.each(['stopped', 'failed'])('closes the process steps when the session is %s', (status) => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: minion(status),
    })

    expect(closeProcessSteps).toHaveBeenCalledWith(CHAT_ID)
  })

  it('closes the process steps when the conversation is closed, whatever the session status', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: { ...minion('revoked'), input: 'closed' },
    })

    expect(closeProcessSteps).toHaveBeenCalledWith(CHAT_ID)
  })

  it('closes the open steps when the session sleeps with no reply running', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: minion('sleeping'),
    })

    expect(closeProcessSteps).toHaveBeenCalledWith(CHAT_ID, 'idle')
  })

  it('closes the open steps while a question waits on the user, though the reply is live', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({
        reply: 'waiting',
        input: 'answer',
        sources: {
          codeminion: {
            reply: 'waiting',
            can_stop: true,
            input: 'answer',
            status: 'running',
            detail: {},
          },
        },
      }),
    })

    expect(closeProcessSteps).toHaveBeenCalledWith(CHAT_ID, 'idle')
  })

  it('leaves the steps open while the agent works with no question open', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({
        reply: 'running',
        input: 'message',
        sources: {
          codeminion: {
            reply: 'running',
            can_stop: true,
            input: 'message',
            status: 'running',
            detail: {},
          },
        },
      }),
    })

    expect(closeProcessSteps).not.toHaveBeenCalled()
  })

  it('leaves the steps open while a reply runs, asleep or not', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: { ...minion('sleeping'), reply: 'running' },
    })
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: minion('waking'),
    })

    expect(closeProcessSteps).not.toHaveBeenCalledWith(CHAT_ID, 'idle')
  })

  it('leaves the process steps open while the session works', () => {
    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: minion('working'),
    })
    conversationEventsStore._dispatch(CHAT_ID, { type: 'conversation_state', state: state() })

    expect(closeProcessSteps).not.toHaveBeenCalled()
  })
})

describe('the listener connection', () => {
  let client: ReturnType<typeof createClient>

  beforeEach(() => {
    client = createClient()
    conversationEventsStore.setClient(client)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
  })

  it('is connected while the events stream is open and not after detach', async () => {
    client.events.mockImplementationOnce(async () => openStream())
    conversationEventsStore.attach(chat)

    await vi.waitFor(() => expect(conversationConnectionStore.connected[CHAT_ID]).toBe(true))
    expect(conversationEventsStore.isConnected(CHAT_ID)).toBe(true)

    conversationEventsStore.detach(CHAT_ID)

    expect(conversationEventsStore.isConnected(CHAT_ID)).toBe(false)
  })

  it('is not connected before the stream opens or after it closes', async () => {
    client.events.mockImplementationOnce(async () => new Response('retry: 0\n\n'))
    conversationEventsStore.attach(chat)

    expect(conversationEventsStore.isConnected(CHAT_ID)).toBe(false)
    await vi.waitFor(() => expect(client.events).toHaveBeenCalledTimes(2))
    expect(conversationEventsStore.isConnected(CHAT_ID)).toBe(false)
  })
})

describe('refreshState through the registered handlers', () => {
  let client: ReturnType<typeof createClient>

  beforeEach(() => {
    client = createClient()
    conversationEventsStore.setClient(client)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    delete conversationStateStore.byChat[CHAT_ID]
    chatsStore.currentChat = null
  })

  it('applies the GET state to the chat state and opens no stream when idle', async () => {
    chatsStore.currentChat = chat
    client.state.mockResolvedValue({
      type: 'conversation_state',
      state: state({ reply: 'idle', can_stop: false }),
    })

    await conversationEventsStore.refreshState(chat)

    expect(conversationStateStore.get(CHAT_ID)).toMatchObject({ reply: 'idle' })
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('closes the process steps when the state read finds the session stopped', async () => {
    vi.mocked(closeProcessSteps).mockClear()
    client.state.mockResolvedValue({ type: 'conversation_state', state: minion('stopped') })

    await conversationEventsStore.refreshState(chat)

    expect(closeProcessSteps).toHaveBeenCalledWith(CHAT_ID)
  })

  it('opens the stream for the shown chat when running', async () => {
    chatsStore.currentChat = chat
    client.state.mockResolvedValue({ type: 'conversation_state', state: state() })

    await conversationEventsStore.refreshState(chat)

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)
  })

  it('opens no stream for a chat that is not shown', async () => {
    client.state.mockResolvedValue({ type: 'conversation_state', state: state() })

    await conversationEventsStore.refreshState(chat)

    expect(conversationStateStore.get(CHAT_ID)).toMatchObject({ reply: 'running' })
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('an idle state on the events stream closes it', () => {
    conversationEventsStore.attach(chat)

    conversationEventsStore._dispatch(CHAT_ID, {
      type: 'conversation_state',
      state: state({ reply: 'idle', can_stop: false }),
    })

    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })
})
