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

import type { ChatMessage, Conversation } from '@/types/entity/conversation'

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
  takeServerHistory: vi.fn(),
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

  // Sends the turn of `setup(true)` as the second group and has the backend refuse it
  const run = async (rejection: unknown, { a2ui = false, readFails = false } = {}) => {
    const { historyItem, chat } = setup(true)
    if (a2ui) historyItem.a2uiAction = { version: 'v0.9', action: {} } as any
    const { conversationEventsStore } = await import('@/store/conversationStream')
    const refreshState = vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue()
    const detach = vi.spyOn(conversationEventsStore, 'detach')
    mockChatsStore.takeServerHistory.mockImplementation(() =>
      readFails ? Promise.reject(new Error('down')) : Promise.resolve()
    )
    mockStream.mockRejectedValue(rejection)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    await chatGenerationStore._sendRequest(chat, 1, 0, {} as any)
    return { historyItem, chat, refreshState, detach, sendRefusalStore }
  }
  const refusal = (status: number, message: string, details: Record<string, unknown>) => ({
    status,
    error: { message, details, help: null },
  })

  it.each([
    [
      'unsupported',
      refusal(422, 'Refused', { reason: 'unsupported', parts: ['attachments', 'model'] }),
      'This assistant cannot take attached files and a model choice in a message. Change the message and send it again.',
    ],
    [
      'model_not_allowed',
      refusal(422, 'Model <b>x</b> is not allowed here.', { reason: 'model_not_allowed' }),
      'Model <b>x</b> is not allowed here.',
    ],
    [
      'other_codeminion',
      refusal(422, 'Refused', { reason: 'other_codeminion' }),
      'This chat already has a CodeMinion. A chat can hold only one CodeMinion; start a new chat to talk to another one.',
    ],
  ])(
    'removes the optimistic turn, keeps the typed text and shows the message for %s',
    async (_, rejection, text) => {
      const { historyItem, chat, refreshState, sendRefusalStore } = await run(rejection)

      expect(chat.history).toHaveLength(1)
      expect(chat.history.flat()).not.toContain(historyItem)
      expect(historyItem.inProgress).toBe(false)
      expect(sendRefusalStore.byChat['chat-1']).toEqual({
        text,
        message: 'Hi there',
        messageRaw: 'Hi <b>there</b>',
        fileNames: [],
      })
      // A refused send still reads the chat's state once
      expect(refreshState).toHaveBeenCalledTimes(1)
      expect(refreshState).toHaveBeenCalledWith(chat)
      expect(mockToasterError).not.toHaveBeenCalled()
      expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    }
  )

  it('a stale send removes the turn, gives the typed text back with the backend text and no toast, then takes the server history', async () => {
    const { historyItem, chat, sendRefusalStore } = await run(
      refusal(409, 'The chat was reset. Reloading it.', { reason: 'stale_after_reset' })
    )

    expect(mockToasterError).not.toHaveBeenCalled()
    expect(chat.history.flat()).not.toContain(historyItem)
    expect(sendRefusalStore.byChat['chat-1']).toMatchObject({
      text: 'The chat was reset. Reloading it.',
      message: 'Hi there',
      messageRaw: 'Hi <b>there</b>',
    })
    expect(mockChatsStore.takeServerHistory).toHaveBeenCalledWith('chat-1')
  })

  it('logs a failed read after a stale send and keeps the refusal', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { sendRefusalStore } = await run(
      { status: 409, error: { message: 'Reset.', details: { reason: 'stale_after_reset' } } },
      { readFails: true }
    )

    expect(log).toHaveBeenCalled()
    expect(sendRefusalStore.byChat['chat-1'].text).toBe('Reset.')
  })

  it.each([
    [
      'a stale-refused answer toasts the backend message, removes the turn, detaches, then reloads',
      refusal(409, 'The chat was reset. Reloading it.', { reason: 'stale_after_reset' }),
      'The chat was reset. Reloading it.',
      true,
    ],
    [
      'a question_not_open answer removes the turn and toasts, with no reload',
      refusal(422, 'No open question', { reason: 'question_not_open' }),
      expect.stringContaining('No open question'),
      false,
    ],
  ])('%s', async (_, rejection, message, reloads) => {
    const { historyItem, chat, detach } = await run(rejection, { a2ui: true })

    expect(mockToasterError).toHaveBeenCalledTimes(1)
    expect(mockToasterError).toHaveBeenCalledWith(message)
    expect(chat.history.flat()).not.toContain(historyItem)
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(detach).toHaveBeenCalledTimes(reloads ? 1 : 0)
    expect(mockChatsStore.takeServerHistory).toHaveBeenCalledTimes(reloads ? 1 : 0)
    if (reloads) {
      expect(detach).toHaveBeenCalledWith('chat-1')
      expect(mockChatsStore.takeServerHistory).toHaveBeenCalledWith('chat-1')
      expect(detach.mock.invocationCallOrder[0]).toBeLessThan(
        mockChatsStore.takeServerHistory.mock.invocationCallOrder[0]
      )
    }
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

  it.each([
    [
      'an unlisted reason',
      { status: 422, error: { message: 'Nope', details: { reason: 'something_else' } } },
    ],
    [
      'a listed reason on another status',
      {
        status: 500,
        error: { message: 'Nope', details: { reason: 'unsupported', parts: ['text'] } },
      },
    ],
  ])('keeps the existing error path for %s', async (_, rejection) => {
    const { historyItem, chat } = setup()
    mockStream.mockRejectedValue(rejection)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(chat.history[0]).toContain(historyItem)
    expect(historyItem.response).toContain('Oops! Something went wrong')
    expect(sendRefusalStore.byChat['chat-1']).toBeUndefined()
  })
})

describe('chatGenerationStore workspace refusals of a send', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    mockChatsStore.currentChat = null
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.chatAbortControllers = {}
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    sendRefusalStore.byChat = {}
    const { oldRuntimeLockStore } = await import('@/store/oldRuntimeLock')
    oldRuntimeLockStore.byChat = {}
  })

  const sendRefused = async (error: unknown, overrides: Partial<ChatMessage> = {}) => {
    const historyItem = createHistoryItem({
      request: 'Hi there',
      requestRaw: 'Hi <b>there</b>',
      ...overrides,
    })
    const chat = createChat(historyItem)
    chat.history.unshift([createHistoryItem({ inProgress: false })])
    mockChatsStore.currentChat = chat
    mockStream.mockRejectedValue(error)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 1, 0, {} as any)
    return { historyItem, chat }
  }

  it('restarts an old runtime: keeps the typed text and the attachments, shows the restart text and locks this chat', async () => {
    const { historyItem, chat } = await sendRefused(
      { status: 422, parsedError: { details: { reason: 'unsupported', refusal: 'old_runtime' } } },
      { fileNames: ['id-a.txt'] }
    )
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    const { WORKSPACE_OLD_RUNTIME_TEXT } = await import('@/constants/workspaceRefusals')

    expect(chat.history.flat()).not.toContain(historyItem)
    expect(sendRefusalStore.byChat['chat-1']).toEqual({
      text: WORKSPACE_OLD_RUNTIME_TEXT,
      message: 'Hi there',
      messageRaw: 'Hi <b>there</b>',
      fileNames: ['id-a.txt'],
    })
    const { isOldRuntimeLocked } = await import('@/store/oldRuntimeLock')
    expect(isOldRuntimeLocked('chat-1')).toBe(true)
  })

  it.each([
    [
      'clears the lock of its chat when a send with files is accepted, and of no other chat',
      ['a.txt'],
      false,
    ],
    ['keeps the lock of its chat when a send without files is accepted', [], true],
  ])('%s', async (_, fileNames, stillLocked) => {
    const { conversationEventsStore } = await import('@/store/conversationStream')
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue()
    mockStream.mockResolvedValue({
      read: vi.fn().mockResolvedValue({ done: true, value: undefined }),
    })
    const { isOldRuntimeLocked, setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    setOldRuntimeLock('chat-1')
    setOldRuntimeLock('chat-2')
    const historyItem = createHistoryItem({ request: 'Hi', requestRaw: 'Hi' })
    const chat = createChat(historyItem)
    chat.history.unshift([createHistoryItem({ inProgress: false })])
    mockChatsStore.currentChat = chat

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 1, 0, { file_names: fileNames } as any)

    expect(isOldRuntimeLocked('chat-1')).toBe(stillLocked)
    expect(isOldRuntimeLocked('chat-2')).toBe(true)
  })

  it('keeps the lock of its chat until the first stream response of a send with files is read', async () => {
    const { conversationEventsStore } = await import('@/store/conversationStream')
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue()
    mockStream.mockResolvedValue({
      read: vi.fn().mockResolvedValue({ done: false, value: 'refused' }),
    })
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { isOldRuntimeLocked, setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    const lockWhenFirstChunkRead: boolean[] = []
    // The first stream response is a refusal: the send is not accepted, so the lock must still hold
    vi.spyOn(chatGenerationStore, '_processStreamChunk').mockImplementation(async () => {
      lockWhenFirstChunkRead.push(isOldRuntimeLocked('chat-1'))
      throw Object.assign(new Error('Refused'), {
        status: 422,
        parsedError: { details: { reason: 'unsupported', refusal: 'old_runtime' } },
      })
    })
    setOldRuntimeLock('chat-1')
    const historyItem = createHistoryItem({ request: 'Hi', requestRaw: 'Hi' })
    const chat = createChat(historyItem)
    chat.history.unshift([createHistoryItem({ inProgress: false })])
    mockChatsStore.currentChat = chat

    await chatGenerationStore._sendRequest(chat, 1, 0, { file_names: ['a.txt'] } as any)

    expect(lockWhenFirstChunkRead).toEqual([true])
    expect(isOldRuntimeLocked('chat-1')).toBe(true)
  })

  it('names the file and the limit of a sync refusal, without locking the workspace', async () => {
    await sendRefused({
      status: 422,
      parsedError: {
        details: { reason: 'sync_limit', limit_bytes: 1048576, file_path: 'big.bin' },
      },
    })
    const { sendRefusalStore } = await import('@/store/sendRefusal')
    const { workspaceSyncLimitText } = await import('@/constants/workspaceRefusals')

    expect(sendRefusalStore.byChat['chat-1']?.text).toBe(workspaceSyncLimitText(1048576, 'big.bin'))
    const { isOldRuntimeLocked } = await import('@/store/oldRuntimeLock')
    expect(isOldRuntimeLocked('chat-1')).toBe(false)
  })
})
