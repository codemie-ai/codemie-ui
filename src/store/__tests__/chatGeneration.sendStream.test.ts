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
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationEventsStore } from '@/store/conversationEvents'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import api from '@/utils/api'
import Stream from '@/utils/stream'

import { conversationState, createEventsClient, frame, thought } from './fixtures/conversationFeed'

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
const sentEntry = (): ChatMessage => {
  const message = {
    role: 'User',
    request: 'Go',
    createdAt: '2026-12-03T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Assistant' },
    executionId: null,
    inProgress: true,
    stream: new Stream(),
  } as unknown as ChatMessage
  const chat = {
    id: CHAT_ID,
    history: [[message]],
    assistantIds: [ASSISTANT_ID],
    assistantData: [{ id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMIE }],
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

describe('send stream is the whole turn', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
  })

  afterEach(() => {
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
})
