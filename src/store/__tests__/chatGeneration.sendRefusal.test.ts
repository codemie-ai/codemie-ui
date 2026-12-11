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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Conversation, ChatMessage } from '@/types/entity/conversation'

const mockStream = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockDelete = vi.fn()
const mockGetAssistant = vi.fn()
const mockUpdateRecentAssistants = vi.fn()
const mockToasterError = vi.fn()
const mockToasterInfo = vi.fn()

const mockChatsStore = {
  currentChat: null as Conversation | null,
  openedChatsHistory: [] as Conversation[],
  updateChatListItem: vi.fn(),
  updateChat: vi.fn(),
  getChat: vi.fn(),
  findChat: vi.fn(),
  getConversationName: vi.fn(),
  refreshWorkflowExecutionIds: vi.fn(),
}

vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: {
    stream: (...args: unknown[]) => mockStream(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    getAssistant: (...args: unknown[]) => mockGetAssistant(...args),
    updateRecentAssistants: (...args: unknown[]) => mockUpdateRecentAssistants(...args),
  },
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: {
    getExecutionStates: vi.fn(),
    updateWorkflowExecutionStateOutput: vi.fn(),
  },
}))

vi.mock('@/utils/helpers', () => ({
  fileToBase64: vi.fn(),
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: (...args: unknown[]) => mockToasterError(...args),
    info: (...args: unknown[]) => mockToasterInfo(...args),
  },
}))

const createHistoryItem = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  role: 'Assistant',
  request: 'Hello',
  requestRaw: 'Hello',
  response: undefined,
  createdAt: '2026-04-30T10:00:00.000Z',
  assistantId: 'assistant-1',
  assistant: {
    id: 'assistant-1',
    name: 'Assistant',
  },
  inProgress: true,
  executionId: null,
  ...overrides,
})

const createChat = (historyItem: ChatMessage, isWorkflow = false): Conversation =>
  ({
    id: 'chat-1',
    history: [[historyItem]],
    isWorkflow,
  } as unknown as Conversation)

describe('chatGenerationStore send refusals', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    mockChatsStore.currentChat = null
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.chatAbortControllers = {}
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    sendRefusalStore.byChat = {}
  })

  const setup = (extraGroup = false) => {
    const historyItem = createHistoryItem({ request: 'Hi there', requestRaw: 'Hi <b>there</b>' })
    const chat = createChat(historyItem)
    if (extraGroup) chat.history.unshift([createHistoryItem({ inProgress: false })])
    mockChatsStore.currentChat = chat
    return { historyItem, chat }
  }

  it('removes the optimistic turn, keeps the typed text and shows the inline message for unsupported', async () => {
    const { historyItem, chat } = setup(true)
    const { conversationEventsStore } = await import('@/store/conversationStream')
    const refreshState = vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue()
    mockStream.mockRejectedValue({
      status: 422,
      error: {
        message: 'Refused',
        details: { reason: 'unsupported', parts: ['attachments', 'model'] },
        help: null,
      },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    await chatGenerationStore._sendRequest(chat, 1, 0, {} as any)

    expect(chat.history).toHaveLength(1)
    expect(chat.history.flat()).not.toContain(historyItem)
    expect(historyItem.inProgress).toBe(false)
    expect(sendRefusalStore.byChat['chat-1']).toEqual({
      text: 'This assistant cannot take attached files and a model choice in a message. Change the message and send it again.',
      message: 'Hi there',
      messageRaw: 'Hi <b>there</b>',
    })
    // A refused send still reads the chat's state once
    expect(refreshState).toHaveBeenCalledTimes(1)
    expect(refreshState).toHaveBeenCalledWith(chat)
    expect(mockToasterError).not.toHaveBeenCalled()
  })

  it('removes the optimistic turn, keeps the typed text and shows the inline message for other_codeminion', async () => {
    const { historyItem, chat } = setup(true)
    const { conversationEventsStore } = await import('@/store/conversationStream')
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue()
    mockStream.mockRejectedValue({
      status: 422,
      error: { message: 'Refused', details: { reason: 'other_codeminion' }, help: null },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    await chatGenerationStore._sendRequest(chat, 1, 0, {} as any)

    expect(chat.history).toHaveLength(1)
    expect(chat.history.flat()).not.toContain(historyItem)
    expect(historyItem.inProgress).toBe(false)
    expect(sendRefusalStore.byChat['chat-1']).toEqual({
      text: 'This chat already has a CodeMinion. A chat can hold only one CodeMinion; start a new chat to talk to another one.',
      message: 'Hi there',
      messageRaw: 'Hi <b>there</b>',
    })
    expect(mockToasterError).not.toHaveBeenCalled()
  })

  it('removes the turn from the chat it was sent in after the user switched chats', async () => {
    const { historyItem, chat } = setup()
    mockChatsStore.currentChat = createChat(createHistoryItem(), false)
    mockStream.mockRejectedValue({
      status: 422,
      error: { message: 'Refused', details: { reason: 'unsupported', parts: ['text'] } },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(chat.history.flat()).not.toContain(historyItem)
  })

  it('names an unknown part by its field and falls back when no part is named', async () => {
    const { sendRefusalText } = await import('@/store/sendRefusal')

    expect(
      sendRefusalText({
        status: 422,
        error: { details: { reason: 'unsupported', parts: ['save_history'] } },
      })
    ).toBe(
      'This assistant cannot take save history in a message. Change the message and send it again.'
    )
    expect(sendRefusalText({ status: 422, error: { details: { reason: 'unsupported' } } })).toBe(
      'This assistant cannot take this message. Change it and send it again.'
    )
  })

  it('keeps the existing error path for an unlisted reason', async () => {
    const { historyItem, chat } = setup()
    mockStream.mockRejectedValue({
      status: 422,
      error: { message: 'Nope', details: { reason: 'something_else' } },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(chat.history[0]).toContain(historyItem)
    expect(historyItem.response).toContain('Oops! Something went wrong')
    expect(sendRefusalStore.byChat['chat-1']).toBeUndefined()
  })

  it('keeps the existing error path for a listed reason on another status', async () => {
    const { historyItem, chat } = setup()
    mockStream.mockRejectedValue({
      status: 500,
      error: { message: 'Nope', details: { reason: 'unsupported', parts: ['text'] } },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(chat.history[0]).toContain(historyItem)
    expect(historyItem.response).toContain('Oops! Something went wrong')
  })
})
