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

const createChat = (historyItem: ChatMessage): Conversation =>
  ({
    id: 'chat-1',
    history: [[historyItem]],
    isWorkflow: false,
  } as unknown as Conversation)

describe('chatGenerationStore accepts a send only once the backend took it', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    mockChatsStore.currentChat = null
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.chatAbortControllers = {}
  })

  it('does not accept a send whose HTTP response is an error', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat
    const onAccepted = vi.fn()

    await chatGenerationStore._dispatchResponse(
      new Response('{}', { status: 500 }),
      historyItem,
      chat,
      new Date(),
      0,
      0,
      onAccepted
    )

    expect(onAccepted).not.toHaveBeenCalled()
  })

  it('accepts a send whose HTTP response carries the generated text', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat
    const onAccepted = vi.fn()

    await chatGenerationStore._dispatchResponse(
      new Response(JSON.stringify({ generated: 'done' }), { status: 200 }),
      historyItem,
      chat,
      new Date(),
      0,
      0,
      onAccepted
    )

    expect(onAccepted).toHaveBeenCalledTimes(1)
  })
})

describe('chatGenerationStore.updateCurrentChatAssistants supports_files', () => {
  const twoGroupChat = () =>
    ({
      id: 'chat-1',
      history: [[createHistoryItem()], [createHistoryItem()]],
      assistantIds: [],
      assistantData: [],
    } as unknown as Conversation)

  const minion = (extra: Record<string, unknown> = {}) =>
    ({ id: 'minion-1', name: 'Minion', type: 'codeminion', ...extra } as never)

  it('records supportsFiles of a minion assistant added to the chat', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const chat = twoGroupChat()

    chatGenerationStore.updateCurrentChatAssistants(chat, minion({ supports_files: true }))

    expect(chat.assistantData[0].supportsFiles).toBe(true)
  })

  it('refreshes supportsFiles of a minion assistant already in the chat', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const chat = twoGroupChat()
    chatGenerationStore.updateCurrentChatAssistants(chat, minion())
    expect(chat.assistantData[0].supportsFiles).toBeUndefined()

    chatGenerationStore.updateCurrentChatAssistants(chat, minion({ supports_files: true }))

    expect(chat.assistantData[0].supportsFiles).toBe(true)
  })
})
