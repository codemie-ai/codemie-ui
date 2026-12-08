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

import { MessageStatus, type Conversation, type ChatMessage } from '@/types/entity/conversation'
import api from '@/utils/api'

import { chatGenerationStore } from '../chatGeneration'
import { chatsStore } from '../chats'

const mockStream = vi.hoisted(() => vi.fn())

vi.mock('valtio', () => ({
  proxy: vi.fn((obj) => obj),
  ref: vi.fn((obj) => obj),
  snapshot: vi.fn((obj) => obj),
  subscribe: vi.fn(),
}))
vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: {
    delete: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    stream: (...args: unknown[]) => mockStream(...args),
  },
}))
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), getObject: vi.fn(), remove: vi.fn() },
}))
const mockRouter = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/hooks/useVueRouter', () => ({
  router: mockRouter,
  useVueRouter: () => ({ ...mockRouter, currentRoute: { value: { params: {} } } }),
}))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))

const createHistoryItem = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  role: 'Assistant',
  request: 'Hello',
  requestRaw: 'Hello',
  response: undefined,
  createdAt: '2026-04-30T10:00:00.000Z',
  assistantId: 'assistant-1',
  assistant: { id: 'assistant-1', name: 'Assistant' },
  inProgress: true,
  executionId: null,
  ...overrides,
})

const createChat = (historyItem: ChatMessage, isWorkflow = false): Conversation =>
  ({
    id: 'chat-1',
    name: 'Local name',
    history: [[historyItem]],
    isWorkflow,
  } as unknown as Conversation)

const serverChat = (history: unknown[] = [], name = 'Server name'): Conversation =>
  ({
    id: 'chat-1',
    name,
    folder: '',
    history,
    assistantIds: [],
    assistantData: [],
    isWorkflow: false,
  } as unknown as Conversation)

describe('EPMCDME-16141 first-turn failure survives refetch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
    chatGenerationStore.chatAbortControllers = {}
  })

  it('keeps the failed first turn when the server copy lacks it', async () => {
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    chatsStore.openedChatsHistory = [chat]
    chatsStore.currentChat = chat

    mockStream.mockResolvedValue({
      read: vi.fn().mockRejectedValue(new Error('network error')),
      cancel: vi.fn(),
    })

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    expect(historyItem.inProgress).toBe(false)

    chatsStore.setOpenChat(serverChat())

    const kept = chatsStore.currentChat?.history ?? []
    expect(kept).toHaveLength(1)
    expect(kept[0][0].request).toBe('Hello')
    expect(kept[0][0].response).toContain('Oops! Something went wrong')
    expect(kept[0][0].inProgress).toBe(false)
  })

  const failRead = () =>
    mockStream.mockResolvedValue({
      read: vi.fn().mockRejectedValue(new Error('network error')),
      cancel: vi.fn(),
    })

  const seed = (historyItem: ChatMessage, isWorkflow = false) => {
    const chat = createChat(historyItem, isWorkflow)
    chatsStore.openedChatsHistory = [chat]
    chatsStore.currentChat = chat
    return chat
  }

  it.each([
    ['non-OK response', () => new Response(null, { status: 500 })],
    ['OK response without generated', () => new Response('{}', { status: 200 })],
  ])('keeps the first turn after an unusable response (%s)', async (_name, makeResponse) => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    mockStream.mockResolvedValue(makeResponse())

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    chatsStore.setOpenChat(serverChat())

    const kept = chatsStore.currentChat?.history ?? []
    expect(kept).toHaveLength(1)
    expect(kept[0][0].response).toBe('Oops! Something went wrong')
    expect(kept[0][0].inProgress).toBe(false)
  })

  it('keeps the user message and the default error for a non-A2UI first turn with an HTTP 500', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    mockStream.mockResolvedValue(new Response(null, { status: 500 }))

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    chatsStore.setOpenChat(serverChat())

    const kept = chatsStore.currentChat?.history ?? []
    expect(kept).toHaveLength(1)
    expect(kept[0][0].request).toBe('Hello')
    expect(kept[0][0].response).toBe('Oops! Something went wrong')
    expect(kept[0][0].inProgress).toBe(false)
  })

  it('lets the server copy win once it has the turn (equal length)', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    failRead()

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    const serverTurn = { request: 'Hello', response: 'from server', inProgress: false }
    chatsStore.setOpenChat(serverChat([[serverTurn]]))

    expect(chatsStore.currentChat?.history).toEqual([[serverTurn]])
  })

  it('lets the server copy win after a later successful turn', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    failRead()
    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    const second = createHistoryItem({ request: 'Again', response: 'ok', inProgress: false })
    chat.history.push([second])

    const serverHistory = [
      [{ request: 'Hello', response: 'srv1', inProgress: false }],
      [{ request: 'Again', response: 'srv2', inProgress: false }],
    ]
    chatsStore.setOpenChat(serverChat(serverHistory))

    expect(chatsStore.currentChat?.history).toEqual(serverHistory)
  })

  it('does not keep a failed A2UI turn', async () => {
    const historyItem = createHistoryItem({ a2uiAction: { surfaceId: 's1' } as any })
    const chat = seed(historyItem)
    failRead()

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    expect(historyItem.status).not.toBe(MessageStatus.Error)
    chatsStore.setOpenChat(serverChat())

    expect(chatsStore.currentChat?.history).toEqual([])
  })

  it('does not flag an A2UI turn on an unusable response', async () => {
    const historyItem = createHistoryItem({ a2uiAction: { surfaceId: 's1' } as any })
    const chat = seed(historyItem)
    mockStream.mockResolvedValue(new Response(null, { status: 500 }))

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(historyItem.status).not.toBe(MessageStatus.Error)
  })

  it('leaves workflow chats to the server copy', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem, true)
    failRead()

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    chatsStore.setOpenChat({ ...serverChat(), isWorkflow: true } as Conversation)

    expect(chatsStore.currentChat?.history).toEqual([])
  })

  it('still updates server metadata while keeping local history', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    failRead()

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)
    chatsStore.setOpenChat(serverChat([], 'Renamed by server'))

    expect(chatsStore.currentChat?.name).toBe('Renamed by server')
    expect(chatsStore.currentChat?.history).toHaveLength(1)
  })

  const refetchReturns = (history: unknown[]) => {
    vi.mocked(api.delete).mockResolvedValue({ json: async () => ({}) } as any)
    vi.spyOn(chatsStore, 'getChat').mockImplementation(async () =>
      chatsStore.setOpenChat(serverChat(history))
    )
    vi.spyOn(chatsStore, 'updateChatListItem').mockImplementation(() => {})
  }

  const failedTurn = () =>
    createHistoryItem({ status: MessageStatus.Error, response: 'failed', inProgress: false })

  it('marks a failed turn with the error status', async () => {
    const historyItem = createHistoryItem()
    const chat = seed(historyItem)
    failRead()

    await chatGenerationStore._sendRequest(chat, 0, 0, {} as any)

    expect(historyItem.status).toBe(MessageStatus.Error)
  })

  it('removes a failed last turn when the user deletes it', async () => {
    seed(failedTurn())
    refetchReturns([])

    await chatGenerationStore.deleteChatMessage('chat-1', 0)

    expect(chatsStore.currentChat?.history).toEqual([])
  })

  it('applies the deletion of an earlier turn when the saved last turn is failed', async () => {
    const chat = seed(createHistoryItem({ request: 'First', inProgress: false }))
    chat.history.push([failedTurn()])
    const remaining = [[{ request: 'Hello', response: 'failed', status: 'error' }]]
    refetchReturns(remaining)

    await chatGenerationStore.deleteChatMessage('chat-1', 0)

    expect(chatsStore.currentChat?.history).toEqual(remaining)
  })

  it('keeps an unsaved failed turn when the user deletes an earlier one', async () => {
    const chat = seed(createHistoryItem({ request: 'First', inProgress: false }))
    chat.history.push([failedTurn()])
    refetchReturns([])

    await chatGenerationStore.deleteChatMessage('chat-1', 0)

    expect(chatsStore.currentChat?.history).toHaveLength(1)
    expect(chatsStore.currentChat?.history[0][0].response).toBe('failed')
  })

  it('clears a chat whose last turn is failed', async () => {
    seed(failedTurn())
    refetchReturns([])

    await chatsStore.clearChatHistory('chat-1')

    expect(chatsStore.currentChat?.history).toEqual([])
  })

  it('retries a failed turn that was never saved, resending the same request once', async () => {
    seed(failedTurn())
    refetchReturns([])
    const resend = vi
      .spyOn(chatGenerationStore, 'createChatGeneration')
      .mockImplementation(async () => {})

    await chatGenerationStore.retryChatTurn('chat-1', 0)

    expect(chatsStore.currentChat?.history).toEqual([])
    expect(resend).toHaveBeenCalledTimes(1)
    expect(resend).toHaveBeenCalledWith(expect.objectContaining({ message: 'Hello' }))
  })
})
