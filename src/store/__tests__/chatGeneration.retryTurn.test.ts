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

import { MessageStatus, type ChatMessage, type Conversation } from '@/types/entity/conversation'
import { isEmptyAnswerTurn } from '@/utils/chatEmptyAnswer'

const mockDelete = vi.fn()

const mockChatsStore = {
  currentChat: null as Conversation | null,
  openedChatsHistory: [] as Conversation[],
  updateChatListItem: vi.fn(),
  updateChat: vi.fn(),
  getChat: vi.fn(),
  findChat: vi.fn(),
  getConversationName: vi.fn(),
  refreshWorkflowExecutionIds: vi.fn(),
  refreshTurnFiles: vi.fn(),
}

vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: {
    stream: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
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
  default: { error: vi.fn(), info: vi.fn() },
}))

const createHistoryItem = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    request: 'Hello',
    requestRaw: 'Hello',
    response: undefined,
    createdAt: '2026-04-30T10:00:00.000Z',
    assistantId: 'assistant-1',
    inProgress: true,
    executionId: null,
    ...overrides,
  } as ChatMessage)

const createChat = (historyItem: ChatMessage): Conversation =>
  ({ id: 'chat-1', history: [[historyItem]], isWorkflow: false } as unknown as Conversation)

describe('chatGenerationStore.retryChatTurn', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat = null
  })

  it('resends the request after a successful delete refreshed the history', async () => {
    const chat = createChat(createHistoryItem({ inProgress: false, status: MessageStatus.Error }))
    mockChatsStore.currentChat = chat
    mockDelete.mockResolvedValue(undefined)
    mockChatsStore.getChat.mockImplementation(async () => {
      chat.history.length = 0
      return chat
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const spy = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockResolvedValue(undefined as never)

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toMatchObject({ message: 'Hello', assistantId: 'assistant-1' })
    spy.mockRestore()
  })

  it('removes the stale group and resends when the delete returns 404', async () => {
    const chat = createChat(createHistoryItem({ inProgress: false, status: MessageStatus.Error }))
    mockChatsStore.currentChat = chat
    mockDelete.mockRejectedValue({ status: 404 })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const spy = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockResolvedValue(undefined as never)

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(chat.history).toHaveLength(0)
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('still resends when the refresh after a successful delete fails', async () => {
    const chat = createChat(createHistoryItem({ inProgress: false, status: MessageStatus.Error }))
    mockChatsStore.currentChat = chat
    mockDelete.mockResolvedValue(undefined)
    mockChatsStore.getChat.mockRejectedValue(new Error('network'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const spy = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockResolvedValue(undefined as never)

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(chat.history).toHaveLength(0)
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
    errorSpy.mockRestore()
  })

  it('does not swallow a 404 from the refresh as a missing turn', async () => {
    const chat = createChat(createHistoryItem({ inProgress: false, status: MessageStatus.Error }))
    mockChatsStore.currentChat = chat
    mockDelete.mockResolvedValue(undefined)
    mockChatsStore.getChat.mockRejectedValue({ status: 404 })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const spy = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockResolvedValue(undefined as never)

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(mockChatsStore.getChat).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalled()
    spy.mockRestore()
    errorSpy.mockRestore()
  })
})

describe('chatGenerationStore.retryChatTurn in place (EPMCDME-17960)', () => {
  const failedItem = (overrides: Partial<ChatMessage> = {}) =>
    createHistoryItem({ inProgress: false, status: MessageStatus.Error, ...overrides })
  const healthyItem = () =>
    createHistoryItem({ inProgress: false, response: 'ok', request: 'Earlier' })

  const setup = (history: ChatMessage[][], overrides: Partial<Conversation> = {}) => {
    const chat = {
      id: 'chat-1',
      history,
      isWorkflow: false,
      ...overrides,
    } as unknown as Conversation
    mockChatsStore.currentChat = chat
    return chat
  }

  const spyCreate = async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const spy = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockResolvedValue(undefined as never)
    return { chatGenerationStore, spy }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat = null
  })

  it('adds a variant in place for a failed variant of a multi-variant turn', async () => {
    const chat = setup([
      [
        healthyItem(),
        failedItem({
          request: 'Q',
          requestRaw: 'Q raw',
          fileNames: ['f.txt'],
          assistantId: 'assistant-2',
        }),
      ],
    ])
    const { chatGenerationStore, spy } = await spyCreate()
    const dynamicToolsConfig = { enableWebSearch: true } as never

    await chatGenerationStore.retryChatTurn('chat-1', 0, {
      messageIndex: 1,
      skillIds: ['s1'],
      dynamicToolsConfig,
    })

    expect(spy).toHaveBeenCalledTimes(1)
    const call = spy.mock.calls[0][0]
    expect(call).toMatchObject({
      message: 'Q',
      messageRaw: 'Q raw',
      files: ['f.txt'],
      assistantId: 'assistant-2',
      skillIds: ['s1'],
      dynamicToolsConfig,
      historyIndex: 0,
    })
    expect(call).not.toHaveProperty('messageIndex')
    expect(mockDelete).not.toHaveBeenCalled()
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(chat.history[0]).toHaveLength(2)
    spy.mockRestore()
  })

  it('adds a variant in place for a failed single-variant earlier turn', async () => {
    const chat = setup([[failedItem({ request: 'First' })], [healthyItem()]])
    const { chatGenerationStore, spy } = await spyCreate()

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toMatchObject({
      message: 'First',
      historyIndex: 0,
      keepAssistantOrder: true,
    })
    expect(spy.mock.calls[0][0]).not.toHaveProperty('messageIndex')
    expect(mockDelete).not.toHaveBeenCalled()
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(chat.history).toHaveLength(2)
    expect(chat.history[0]).toHaveLength(1)
    spy.mockRestore()
  })

  it('adds a variant in place for an earlier turn sent with attachments only', async () => {
    setup([
      [failedItem({ request: undefined, requestRaw: undefined, fileNames: ['f.txt'] })],
      [healthyItem()],
    ])
    const { chatGenerationStore, spy } = await spyCreate()

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toMatchObject({
      message: '',
      messageRaw: '',
      files: ['f.txt'],
      historyIndex: 0,
    })
    spy.mockRestore()
  })

  it('forwards the data source selection to the in-place generation', async () => {
    setup([[failedItem({ request: 'First' })], [healthyItem()]])
    const { chatGenerationStore, spy } = await spyCreate()
    const contextOverride = [{ id: 'ds-1' }] as never

    await chatGenerationStore.retryChatTurn('chat-1', 0, { contextOverride })

    expect(spy.mock.calls[0][0]).toMatchObject({ contextOverride, historyIndex: 0 })
    spy.mockRestore()
  })

  it('replays a failed form submission with its action and data model', async () => {
    const a2uiAction = { version: 'v1', action: { name: 'submit', surfaceId: 's1' } } as never
    const a2uiDataModel = { field: 'value' } as never
    setup([[failedItem({ request: 'Submitted', a2uiAction, a2uiDataModel })], [healthyItem()]])
    const { chatGenerationStore, spy } = await spyCreate()

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(spy.mock.calls[0][0]).toMatchObject({
      message: 'Submitted',
      a2uiAction,
      a2uiDataModel,
      historyIndex: 0,
    })
    spy.mockRestore()
  })

  it('sends no form action for a plain text turn', async () => {
    setup([[failedItem({ request: 'First' })], [healthyItem()]])
    const { chatGenerationStore, spy } = await spyCreate()

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(spy.mock.calls[0][0]).not.toHaveProperty('a2uiAction')
    spy.mockRestore()
  })

  it('falls back to the first assistant of the chat when the variant has none', async () => {
    setup([[failedItem({ assistantId: undefined }), healthyItem()]], {
      assistantIds: ['chat-assistant'],
    })
    const { chatGenerationStore, spy } = await spyCreate()

    await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 0 })

    expect(spy.mock.calls[0][0]).toMatchObject({ assistantId: 'chat-assistant' })
    spy.mockRestore()
  })

  describe('guards', () => {
    const multi = () => setup([[healthyItem(), failedItem()]])

    it('does nothing for another chat', async () => {
      multi()
      const { chatGenerationStore, spy } = await spyCreate()
      await chatGenerationStore.retryChatTurn('other', 0, { messageIndex: 1 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('does nothing while the lock is held', async () => {
      multi()
      const { chatGenerationStore, spy } = await spyCreate()
      chatGenerationStore.retryingChats['chat-1'] = true
      await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 1 })
      expect(spy).not.toHaveBeenCalled()
      delete chatGenerationStore.retryingChats['chat-1']
      spy.mockRestore()
    })

    it('does nothing when the group or variant is missing', async () => {
      multi()
      const { chatGenerationStore, spy } = await spyCreate()
      await chatGenerationStore.retryChatTurn('chat-1', 5, { messageIndex: 0 })
      await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 7 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('does nothing when the variant is no longer failed', async () => {
      multi()
      const { chatGenerationStore, spy } = await spyCreate()
      await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 0 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('does nothing when the variant has neither a request nor files', async () => {
      setup([[healthyItem(), failedItem({ request: undefined })]])
      const { chatGenerationStore, spy } = await spyCreate()
      await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 1 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('does nothing in a workflow chat', async () => {
      setup([[healthyItem(), failedItem()]], { isWorkflow: true })
      const { chatGenerationStore, spy } = await spyCreate()
      await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 1 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })
  })

  it('releases the lock after success', async () => {
    setup([[healthyItem(), failedItem()]])
    const { chatGenerationStore, spy } = await spyCreate()
    await chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 1 })
    expect(chatGenerationStore.retryingChats['chat-1']).toBeUndefined()
    spy.mockRestore()
  })

  it('holds the lock during the call and releases it after a rejected generation', async () => {
    setup([[healthyItem(), failedItem()]])
    const { chatGenerationStore, spy } = await spyCreate()
    spy.mockImplementation(async () => {
      expect(chatGenerationStore.retryingChats['chat-1']).toBe(true)
      throw new Error('boom')
    })

    await expect(
      chatGenerationStore.retryChatTurn('chat-1', 0, { messageIndex: 1 })
    ).rejects.toThrow('boom')

    expect(chatGenerationStore.retryingChats['chat-1']).toBeUndefined()
    spy.mockRestore()
  })
})

describe('chatGenerationStore._handleNonStreamResponse status', () => {
  const startTime = new Date()

  it('marks an HTTP error as a failed turn that can be retried', async () => {
    const item = createHistoryItem()
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      { ok: false } as unknown as Response,
      item,
      createChat(item),
      startTime
    )

    expect(item.status).toBe(MessageStatus.Error)
    expect(item.response).toBe('Oops! Something went wrong')
    expect(item.inProgress).toBe(false)
    expect(isEmptyAnswerTurn(item)).toBe(true)
  })

  it('marks an empty successful body as Error', async () => {
    const item = createHistoryItem()
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      { ok: true, json: async () => ({}) } as unknown as Response,
      item,
      createChat(item),
      startTime
    )

    expect(item.status).toBe(MessageStatus.Error)
    expect(item.response).toBe('Oops! Something went wrong')
    expect(item.inProgress).toBe(false)
  })

  it('marks a body without text but with thoughts as failed', async () => {
    const item = createHistoryItem({
      thoughts: [{ id: 't1' }] as unknown as ChatMessage['thoughts'],
    })
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      { ok: true, json: async () => ({}) } as unknown as Response,
      item,
      createChat(item),
      startTime
    )

    expect(item.status).toBe(MessageStatus.Error)
  })
})

describe('chatGenerationStore._completeCleanTurn', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const finishedTurn = () => createHistoryItem({ inProgress: false })

  it('does not mark a file-only answer as Error once its files are fetched', async () => {
    const item = finishedTurn()
    mockChatsStore.refreshTurnFiles.mockImplementation(async () => {
      item.generatedFileNames = ['report.pdf']
    })
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._completeCleanTurn(createChat(item), item)

    expect(item.status).toBeUndefined()
    expect(item.generatedFileNames).toEqual(['report.pdf'])
  })

  it('marks a turn with no text and no files as Error', async () => {
    const item = finishedTurn()
    mockChatsStore.refreshTurnFiles.mockResolvedValue(undefined)
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._completeCleanTurn(createChat(item), item)

    expect(item.status).toBe(MessageStatus.Error)
  })

  it('does not call the turn empty or retryable while the file check is pending', async () => {
    const item = finishedTurn()
    let release: () => void = () => undefined
    mockChatsStore.refreshTurnFiles.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    const done = chatGenerationStore._completeCleanTurn(createChat(item), item)

    expect(item.filesCheck).toBe('pending')
    expect(isEmptyAnswerTurn(item)).toBe(false)
    release()
    await done
    expect(item.filesCheck).toBeUndefined()
    expect(isEmptyAnswerTurn(item)).toBe(true)
  })

  it('leaves the turn unverified, not empty, when the file refresh fails', async () => {
    const item = finishedTurn()
    mockChatsStore.refreshTurnFiles.mockRejectedValue(new Error('network'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._completeCleanTurn(createChat(item), item)

    expect(item.status).toBeUndefined()
    expect(item.filesCheck).toBe('failed')
    expect(isEmptyAnswerTurn(item)).toBe(false)
    errorSpy.mockRestore()
  })
})

describe('chatGenerationStore._handleNonStreamResponse agent_empty_answer', () => {
  it('marks a non-stream body that reports agent_empty_answer as a failed turn', async () => {
    const item = createHistoryItem()
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      {
        ok: true,
        json: async () => ({
          generated: 'The assistant finished without producing an answer.',
          success: false,
          execution_error: 'agent_empty_answer',
        }),
      } as unknown as Response,
      item,
      createChat(item),
      new Date()
    )

    expect(item.status).toBe(MessageStatus.Error)
    expect(item.response).toBe('The assistant finished without producing an answer.')
    expect(isEmptyAnswerTurn(item)).toBe(true)
  })

  it('treats a whitespace-only non-stream answer as an empty answer, like the stream path', async () => {
    const item = createHistoryItem()
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      { ok: true, json: async () => ({ generated: '  \n ' }) } as unknown as Response,
      item,
      createChat(item),
      new Date()
    )

    expect(item.status).toBe(MessageStatus.Error)
    expect(item.response).toBe('Oops! Something went wrong')
    expect(item.inProgress).toBe(false)
  })

  it('does not mark an ordinary non-stream answer', async () => {
    const item = createHistoryItem()
    const { chatGenerationStore } = await import('@/store/chatGeneration')

    await chatGenerationStore._handleNonStreamResponse(
      { ok: true, json: async () => ({ generated: 'hi' }) } as unknown as Response,
      item,
      createChat(item),
      new Date()
    )

    expect(item.status).toBeUndefined()
  })
})
