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

import { AssistantType } from '@/constants/assistants'
import { appInfoStore } from '@/store/appInfo'
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationEventsStore } from '@/store/conversationEvents'
import { conversationStateStore } from '@/store/conversationState'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import api from '@/utils/api'
import Stream from '@/utils/stream'

import {
  conversationState,
  createEventsClient,
  frame,
  thought,
  turnFrames,
} from './fixtures/conversationFeed'
import { finishStreamsAfterEach } from './fixtures/streams'

const mockChatsStore = vi.hoisted(() => ({
  currentChat: null as any,
  openedChatsHistory: [] as any[],
  chats: [] as any[],
  getChat: vi.fn(),
  updateChatListItem: vi.fn(),
  refreshTurnFiles: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>()
  return {
    ...actual,
    default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), stream: vi.fn() },
  }
})
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), getObject: vi.fn(), remove: vi.fn() },
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))

const CHAT_ID = 'chat-1'
const ASSISTANT_ID = 'asst-1'

let client: ReturnType<typeof createEventsClient>

/** The entry this tab sent: live, its send stream open */
const sentEntry = (
  type: AssistantType = AssistantType.CODEMIE,
  { chatKnowsAssistant = true } = {}
): ChatMessage => {
  const message = {
    role: 'User',
    request: 'Go',
    createdAt: '2026-12-03T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Assistant', type },
    executionId: null,
    inProgress: true,
    stream: new Stream(),
  } as unknown as ChatMessage
  const chat = {
    id: CHAT_ID,
    history: [[message]],
    assistantIds: [ASSISTANT_ID],
    assistantData: chatKnowsAssistant ? [{ id: ASSISTANT_ID, name: 'Assistant', type }] : [],
  } as unknown as Conversation
  mockChatsStore.currentChat = chat
  mockChatsStore.openedChatsHistory = [chat]
  return chat.history[0][0]
}

/** The send stream's NDJSON delivering `frames` to the entry */
const send = (message: ChatMessage, frames: object[]) =>
  chatGenerationStore._handleChunk(message, frames.map((item) => JSON.stringify(item)).join('\n'))

const streamed = (message: ChatMessage) => {
  const stream = message.stream as Stream | null
  return (stream?.stream ?? '') + (stream?.streamBuffer ?? '')
}

const reader = (chunks: object[]) => {
  const queue = chunks.map((item) => JSON.stringify(item))
  return {
    read: vi.fn(async () =>
      queue.length ? { done: false, value: queue.shift() } : { done: true, value: undefined }
    ),
    cancel: vi.fn(),
  }
}

/** This tab sends on the entry; the send stream is what `api.stream` answers */
const sendRequest = async (message: ChatMessage = sentEntry()) => {
  await chatGenerationStore._sendRequest(mockChatsStore.currentChat, 0, 0, {
    text: 'Go',
  } as never)
  return message
}

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

finishStreamsAfterEach()

describe('send stream is the whole turn', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.isConfigFetched = true
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
  })

  afterEach(() => {
    vi.useRealTimers()
    conversationEventsStore.detach(CHAT_ID)
  })

  it('applies every line, thoughts included, though no line carries a frame_id', async () => {
    const message = sentEntry()

    await send(message, [
      frame({ thought: thought('t-1', { message: 'Searching' }) }),
      frame({ generated_chunk: 'Hel' }),
      frame({ generated_chunk: 'lo' }),
    ])

    expect(message.thoughts?.[0]).toMatchObject({ id: 't-1', message: 'Searching' })
    expect(streamed(message)).toBe('Hello')
  })

  it('a keep-alive frame changes nothing', async () => {
    const message = sentEntry()

    const { finalChunk } = await send(message, [{}])

    expect(finalChunk).toBeNull()
    expect(streamed(message)).toBe('')
    expect(message.thoughts).toBeUndefined()
    expect(message.response).toBeUndefined()
    expect(message.inProgress).toBe(true)
  })

  it('ends the turn on last, opens no events stream and reads the state once', async () => {
    vi.mocked(api.stream).mockResolvedValue(
      reader([
        frame({ thought: thought('t-1', { message: 'Searching' }) }),
        frame({ generated_chunk: 'Hi' }),
        frame({ last: true, generated: 'Hi' }),
      ]) as never
    )
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState')

    const message = await sendRequest()
    await flush()

    expect(message.inProgress).toBe(false)
    expect(message.response).toBe('Hi')
    expect(message.thoughts?.[0]).toMatchObject({ id: 't-1', in_progress: false })
    expect(client.events).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh.mock.calls[0][0].id).toBe(CHAT_ID)
    expect(client.state).toHaveBeenCalledTimes(1)
  })

  it('reads the state once after the send request fails', async () => {
    vi.mocked(api.stream).mockRejectedValue(new Error('offline'))
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState')

    await sendRequest()
    await flush()

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(client.events).not.toHaveBeenCalled()
  })

  it('reads the state once after the send is aborted', async () => {
    const aborted = reader([])
    aborted.read.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    vi.mocked(api.stream).mockResolvedValue(aborted as never)
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState')

    await sendRequest().catch(() => undefined)
    await flush()

    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('ends the turn when the stream closes without last (a stop) and reads the state once', async () => {
    vi.mocked(api.stream).mockResolvedValue(reader([frame({ generated_chunk: 'Hal' })]) as never)

    const message = await sendRequest()
    await flush()

    expect(message.inProgress).toBe(false)
    expect(client.state).toHaveBeenCalledTimes(1)
    expect(client.events).not.toHaveBeenCalled()
  })

  it('opens no events stream when the send ends after the user left the chat', async () => {
    client.state.mockResolvedValue(conversationState('running'))
    const message = sentEntry()
    const pending = reader([frame({ last: true, generated: 'Hi' })])
    const read = pending.read.getMockImplementation()!
    pending.read.mockImplementationOnce(async () => {
      // The user opens another chat while the turn runs
      mockChatsStore.currentChat = { id: 'chat-2', history: [] }
      return read()
    })
    vi.mocked(api.stream).mockResolvedValue(pending as never)

    await sendRequest(message)
    await flush()

    expect(client.state).toHaveBeenCalledTimes(1)
    expect(client.events).not.toHaveBeenCalled()
  })

  describe.each([
    ['an assistant', AssistantType.CODEMIE],
    ['a CodeMinion', AssistantType.CODEMINION],
  ])('a send stream of %s that ends without last', (_name, type) => {
    const REF = { kind: type === AssistantType.CODEMINION ? 'codeminion' : 'assistant', ref: 't-1' }
    const thoughtLine = () => reader([{ ...frame({ thought: thought('t-1') }), history_ref: REF }])

    beforeEach(() => {
      // The turn goes on: the state read after the send attaches the events listener
      client.state.mockResolvedValue(conversationState('running'))
    })

    it('keeps the turn in progress and releases its empty live buffer', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)

      const message = await sendRequest(sentEntry(type))
      await flush()

      expect(message.inProgress).toBe(true)
      expect(message.stream).toBeNull()
      expect(message.thoughts?.[0]).toMatchObject({ id: 't-1' })
    })

    it('stops typing into the empty live buffer', async () => {
      vi.useFakeTimers()
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)

      await sendRequest(sentEntry(type))
      // The attached events listener keeps its own silence timer
      conversationEventsStore.detach(CHAT_ID)
      await vi.advanceTimersByTimeAsync(60_000)

      expect(vi.getTimerCount()).toBe(0)
    })

    it('keeps a live buffer that holds text', async () => {
      vi.mocked(api.stream).mockResolvedValue(
        reader([{ ...frame({ generated_chunk: 'Wor' }), history_ref: REF }]) as never
      )

      const message = await sendRequest(sentEntry(type))
      await flush()

      expect(message.inProgress).toBe(true)
      expect(streamed(message)).toBe('Wor')
    })

    it('lets a later events frame go on with the turn', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()
      expect(message.inProgress).toBe(true)

      conversationEventsStore.attach(mockChatsStore.currentChat)
      conversationEventsStore._dispatch(
        CHAT_ID,
        turnFrames(REF, 2, [frame({ last: true, generated: 'Done' })], 'agent')
      )

      expect(message.response).toBe('Done')
      expect(message.inProgress).toBe(false)
    })

    it('ends as a stop, labelled with its time, when the first send finds no live state', async () => {
      client.state.mockResolvedValue(conversationState('idle'))
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)

      const message = await sendRequest(sentEntry(type, { chatKnowsAssistant: false }))
      await flush()

      expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
      expect(message.inProgress).toBe(false)
      expect(message.processingTime).toBeGreaterThanOrEqual(0)
    })

    it('ends when the state read fails', async () => {
      client.state.mockRejectedValue(new Error('offline'))
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)

      const message = await sendRequest(sentEntry(type))
      await flush()

      expect(message.inProgress).toBe(false)
    })

    it('ends when the chat detaches while its last reply is not live', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()
      expect(message.inProgress).toBe(true)
      expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true)

      conversationStateStore.apply(CHAT_ID, conversationState('idle').state)
      conversationEventsStore.detach(CHAT_ID)

      expect(message.inProgress).toBe(false)
    })

    it('stays in progress when the chat detaches while its last reply is live', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()

      conversationEventsStore.detach(CHAT_ID)

      expect(message.inProgress).toBe(true)
    })

    it('ends when a later idle state arrives on the events stream (mixed chat)', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()
      expect(message.inProgress).toBe(true)

      conversationEventsStore._dispatch(CHAT_ID, conversationState('idle'))

      expect(message.inProgress).toBe(false)
      expect(message.stream).toBeNull()
      expect(message.processingTime).toBeGreaterThanOrEqual(0)
    })

    it('stays in progress through a stopping state with a live reply, ends on the idle one', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()

      conversationEventsStore._dispatch(
        CHAT_ID,
        conversationState('running', {
          can_stop: false,
          sources: {
            assistant: { reply: 'running', can_stop: false, input: null, status: 'stopping' },
          },
        })
      )
      expect(message.inProgress).toBe(true)

      conversationEventsStore._dispatch(CHAT_ID, conversationState('idle'))
      expect(message.inProgress).toBe(false)
    })

    describe('a stopped turn settles in either order', () => {
      /** A send stream that delivers its first line, then waits for `release` before it closes */
      const heldReader = (lines: object[]) => {
        let release!: () => void
        const gate = new Promise<void>((resolve) => {
          release = resolve
        })
        const queue = lines.map((item) => JSON.stringify(item))
        return {
          release,
          read: vi.fn(async () => {
            if (queue.length) return { done: false, value: queue.shift() }
            await gate
            return { done: true, value: undefined }
          }),
          cancel: vi.fn(),
        }
      }

      it('settles when the mark arrives before the non-live state', async () => {
        const held = heldReader([{ ...frame({ thought: thought('t-1') }), history_ref: REF }])
        vi.mocked(api.stream).mockResolvedValue(held as never)
        const message = sentEntry(type)
        const sending = sendRequest(message)
        await flush()
        conversationEventsStore.attach(mockChatsStore.currentChat)
        conversationEventsStore._dispatch(CHAT_ID, conversationState('running'))
        held.release()
        await sending
        await flush()
        expect(message.inProgress).toBe(true)

        conversationEventsStore._dispatch(CHAT_ID, conversationState('idle'))

        expect(message.inProgress).toBe(false)
      })

      it('settles at the mark when the non-live state arrived before it', async () => {
        const held = heldReader([{ ...frame({ thought: thought('t-1') }), history_ref: REF }])
        vi.mocked(api.stream).mockResolvedValue(held as never)
        const message = sentEntry(type)
        const sending = sendRequest(message)
        await flush()
        conversationEventsStore.attach(mockChatsStore.currentChat)
        conversationEventsStore._dispatch(CHAT_ID, conversationState('running'))
        conversationEventsStore._dispatch(CHAT_ID, conversationState('idle'))
        expect(message.inProgress).toBe(true)

        held.release()
        await sending
        await flush()

        expect(message.inProgress).toBe(false)
        expect(message.processingTime).toBeGreaterThanOrEqual(0)
      })

      it('does not count a state read issued before the send that resolves idle after it starts', async () => {
        let resolveEarly!: (value: unknown) => void
        client.state.mockReset()
        client.state
          .mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                resolveEarly = resolve
              })
          )
          .mockResolvedValue(conversationState('running'))
        const message = sentEntry(type)
        const early = conversationEventsStore.refreshState(mockChatsStore.currentChat)
        const held = heldReader([{ ...frame({ thought: thought('t-1') }), history_ref: REF }])
        vi.mocked(api.stream).mockResolvedValue(held as never)
        const sending = sendRequest(message)
        await flush()

        resolveEarly(conversationState('idle'))
        await early
        held.release()
        await sending
        await flush()

        expect(message.inProgress).toBe(true)
      })
    })

    it('does not end an entry whose last frame arrived on the events stream first', async () => {
      vi.mocked(api.stream).mockResolvedValue(thoughtLine() as never)
      const message = await sendRequest(sentEntry(type))
      await flush()
      conversationEventsStore._dispatch(
        CHAT_ID,
        turnFrames(REF, 2, [frame({ last: true, generated: 'Done' })], 'agent')
      )

      conversationEventsStore._dispatch(CHAT_ID, conversationState('idle'))

      expect(message.response).toBe('Done')
    })
  })

  it('keeps the assistant type of the send on the entry', () => {
    const entry = chatGenerationStore._createHistoryItem('Go', 'Go', ASSISTANT_ID, null, {
      id: ASSISTANT_ID,
      name: 'Minion',
      type: AssistantType.CODEMINION,
    } as never)

    expect(entry.assistant.type).toBe(AssistantType.CODEMINION)
  })
})
