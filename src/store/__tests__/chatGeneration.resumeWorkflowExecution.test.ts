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

import { WORKFLOW_STATUSES } from '@/constants/workflows'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import api, { formatErrorMessage } from '@/utils/api'
import toaster from '@/utils/toaster'

const mockSendRequest = vi.fn().mockResolvedValue(undefined)

const mockChatsStore = {
  currentChat: null as Conversation | null,
}

vi.mock('valtio', () => ({
  proxy: vi.fn((obj) => obj),
  ref: vi.fn((v) => v),
}))
vi.mock('@/utils/api', async (importOriginal) => ({
  formatErrorMessage: (await importOriginal<typeof import('@/utils/api')>()).formatErrorMessage,
  default: { stream: vi.fn(), put: vi.fn(), get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Error',
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/user', () => ({ userStore: { user: null } }))
vi.mock('@/store/workflowExecutions', () => ({ workflowExecutionsStore: {} }))
vi.mock('@/utils/storage', () => ({ default: { put: vi.fn(), get: vi.fn() } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/utils/stream', () => ({ default: vi.fn(), streamChunkToObject: vi.fn() }))
vi.mock('@/utils/chatHelpers', () => ({ transformChatHistoryFEtoBE: vi.fn(() => []) }))
vi.mock('@/utils/helpers', () => ({ fileToBase64: vi.fn() }))
vi.mock('@/utils/mcpAuth', () => ({ parseMCPAuthRequiredErrorPayload: vi.fn() }))
vi.mock('@/constants', () => ({ ROLE_USER: 'User', workspaceSendRefusalText: vi.fn(() => null) }))

const makeLastItem = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'User',
    request: 'prev',
    requestRaw: 'prev',
    createdAt: '2026-01-01T00:00:00.000Z',
    inProgress: false,
    assistantId: 'wf-1',
    executionId: 'exec-1',
    assistant: { id: 'wf-1', name: 'WF', iconUrl: '' } as any,
    thoughts: [],
    ...overrides,
  } as ChatMessage)

const makeChat = (lastItem: ChatMessage): Conversation =>
  ({
    id: 'chat-1',
    isWorkflow: true,
    isInterrupted: true,
    history: [[lastItem]],
    assistantIds: [],
    assistantData: [],
  } as unknown as Conversation)

describe('chatGenerationStore.resumeWorkflowExecution — chat history fileNames', () => {
  let chatGenerationStore: any

  beforeEach(async () => {
    vi.resetModules()
    const mod = await import('../chatGeneration')
    chatGenerationStore = mod.chatGenerationStore
    chatGenerationStore._sendRequest = mockSendRequest
    mockSendRequest.mockClear()
  })

  it('adds fileNames to the new history item when userInput and files are both provided', async () => {
    const lastItem = makeLastItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat

    await chatGenerationStore.resumeWorkflowExecution('hello', ['url-1', 'url-2'])

    const newItem = chat.history[1][0]
    expect(newItem.fileNames).toEqual(['url-1', 'url-2'])
    expect(newItem.request).toBe('hello')
  })

  it('omits fileNames from the new history item when no files provided with userInput', async () => {
    const lastItem = makeLastItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat

    await chatGenerationStore.resumeWorkflowExecution('hello', [])

    const newItem = chat.history[1][0]
    expect(newItem).not.toHaveProperty('fileNames')
  })

  it('attaches fileNames to lastHistoryItem when only files provided (no userInput)', async () => {
    const lastItem = makeLastItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat

    await chatGenerationStore.resumeWorkflowExecution(undefined, ['url-1'])

    expect(lastItem.fileNames).toEqual(['url-1'])
    expect(chat.history).toHaveLength(1)
  })

  it('does not set fileNames on lastHistoryItem when files array is empty', async () => {
    const lastItem = makeLastItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat

    await chatGenerationStore.resumeWorkflowExecution(undefined, [])

    expect(lastItem.fileNames).toBeUndefined()
  })
})

describe('chatGenerationStore.resumeWorkflowExecution — stop state and refusal', () => {
  let chatGenerationStore: any
  const parsedError = { message: 'Forbidden', details: 'Not your run', help: 'Ask the owner' }
  const refusal = () => Object.assign(new Error('refused'), { status: 403, parsedError })

  beforeEach(async () => {
    vi.resetModules()
    vi.mocked(toaster.error).mockClear()
    const mod = await import('../chatGeneration')
    chatGenerationStore = mod.chatGenerationStore
    mockSendRequest.mockReset()
    mockSendRequest.mockResolvedValue(undefined)
    chatGenerationStore._sendRequest = mockSendRequest
  })

  const stoppedItem = () =>
    makeLastItem({
      executionStatus: WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED,
      stopKind: 'user_token',
    })

  it('clears stopKind and leaves AUTHENTICATION_REQUIRED on start', async () => {
    const lastItem = stoppedItem()
    mockChatsStore.currentChat = makeChat(lastItem)

    await chatGenerationStore.resumeWorkflowExecution()

    expect(lastItem.stopKind).toBeNull()
    expect(lastItem.executionStatus).not.toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
  })

  it('shows one toast, restores state and keeps the response on a 403 refusal', async () => {
    const lastItem = stoppedItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat
    mockSendRequest.mockRejectedValueOnce(refusal())

    await chatGenerationStore.resumeWorkflowExecution()

    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith(
      formatErrorMessage({ error: parsedError }, true, true)
    )
    expect(toaster.error).not.toHaveBeenCalledWith('Failed to generate answer')
    expect(lastItem.response).toBeUndefined()
    expect(lastItem.inProgress).toBe(false)
    expect(lastItem.stopKind).toBe('user_token')
    expect(lastItem.executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
  })

  it('removes the optimistic user turn when input was sent', async () => {
    const lastItem = stoppedItem()
    const chat = makeChat(lastItem)
    mockChatsStore.currentChat = chat
    mockSendRequest.mockRejectedValueOnce(refusal())

    await chatGenerationStore.resumeWorkflowExecution('hello')

    expect(chat.history).toHaveLength(1)
    expect(lastItem.stopKind).toBe('user_token')
    expect(toaster.error).toHaveBeenCalledTimes(1)
  })

  it('shows backend HTML as escaped text', async () => {
    mockChatsStore.currentChat = makeChat(stoppedItem())
    mockSendRequest.mockRejectedValueOnce(
      Object.assign(new Error('refused'), {
        status: 403,
        parsedError: { message: '<img src=x onerror=alert(1)> denied', details: '', help: '' },
      })
    )

    await chatGenerationStore.resumeWorkflowExecution()

    const shown = vi.mocked(toaster.error).mock.calls[0][0] as string
    expect(shown).not.toContain('<img')
    expect(shown).toContain('denied')
  })
})

describe('chatGenerationStore.resumeWorkflowExecution — explicit execution id', () => {
  let chatGenerationStore: any

  beforeEach(async () => {
    vi.resetModules()
    vi.mocked(toaster.error).mockClear()
    const mod = await import('../chatGeneration')
    chatGenerationStore = mod.chatGenerationStore
    mockSendRequest.mockReset()
    mockSendRequest.mockResolvedValue(undefined)
    chatGenerationStore._sendRequest = mockSendRequest
  })

  const stopped = (executionId: string, assistantId: string) =>
    makeLastItem({
      executionId,
      assistantId,
      assistant: { id: assistantId, name: assistantId, iconUrl: '' } as any,
      executionStatus: WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED,
      stopKind: 'mcp',
    })

  const twoRuns = () => {
    const older = stopped('ex-1', 'wf-1')
    const last = stopped('ex-2', 'wf-2')
    const chat = makeChat(older)
    chat.history = [[older], [last]]
    mockChatsStore.currentChat = chat
    return { older, last, chat }
  }

  it('targets the message with the given execution id', async () => {
    const { older, last } = twoRuns()

    await chatGenerationStore.resumeWorkflowExecution(undefined, undefined, 'ex-1')

    expect(mockSendRequest).toHaveBeenCalledWith(
      expect.anything(),
      0,
      0,
      expect.objectContaining({ executionId: 'ex-1', workflowId: 'wf-1' })
    )
    expect(older.executionStatus).toBe(WORKFLOW_STATUSES.RUNNING)
    expect(older.stopKind).toBeNull()
    expect(last.stopKind).toBe('mcp')
    expect(last.executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
  })

  it('restores the target message, not the last one, when the resume is refused', async () => {
    const { older, last } = twoRuns()
    mockSendRequest.mockRejectedValueOnce(new Error('refused'))

    await chatGenerationStore.resumeWorkflowExecution(undefined, undefined, 'ex-1')

    expect(older.stopKind).toBe('mcp')
    expect(older.executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
    expect(last.stopKind).toBe('mcp')
  })

  it('sends the target ids and copies its assistant into the new turn for user input', async () => {
    const { chat } = twoRuns()

    await chatGenerationStore.resumeWorkflowExecution('hello', undefined, 'ex-1')

    expect(chat.history[2][0].assistantId).toBe('wf-1')
    expect((chat.history[2][0].assistant as any).id).toBe('wf-1')
    expect(mockSendRequest).toHaveBeenCalledWith(
      expect.anything(),
      2,
      0,
      expect.objectContaining({ executionId: 'ex-1', workflowId: 'wf-1' })
    )
  })

  it('falls back to the last message without an id or with an unknown id', async () => {
    twoRuns()
    await chatGenerationStore.resumeWorkflowExecution()
    expect(mockSendRequest).toHaveBeenLastCalledWith(
      expect.anything(),
      1,
      0,
      expect.objectContaining({ executionId: 'ex-2', workflowId: 'wf-2' })
    )

    twoRuns()
    await chatGenerationStore.resumeWorkflowExecution(undefined, undefined, 'missing')
    expect(mockSendRequest).toHaveBeenLastCalledWith(
      expect.anything(),
      1,
      0,
      expect.objectContaining({ executionId: 'ex-2' })
    )
  })
})

describe('chatGenerationStore._sendRequest — workflow resume errors before the headers', () => {
  const PAUSED_RESPONSE = 'Paused response text'
  let chatGenerationStore: any

  const pausedChat = () => {
    const chat = makeChat(makeLastItem({ role: 'Assistant', response: PAUSED_RESPONSE }))
    mockChatsStore.currentChat = chat
    return chat
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    vi.resetModules()
    const mod = await import('../chatGeneration')
    chatGenerationStore = mod.chatGenerationStore
    chatGenerationStore.chatAbortControllers = {}
  })

  it('a refusal passes errorToast:false and propagates without the turn error path', async () => {
    const chat = pausedChat()
    const refusal = Object.assign(new Error('refused'), {
      status: 403,
      parsedError: { message: 'Forbidden', details: '', help: '' },
    })
    vi.mocked(api.stream).mockRejectedValueOnce(refusal)
    const handleError = vi.spyOn(chatGenerationStore, '_handleRequestError')

    await expect(
      chatGenerationStore._sendRequest(chat, 0, 0, {
        conversationId: 'chat-1',
        resumeExecution: true,
      })
    ).rejects.toBe(refusal)

    expect(vi.mocked(api.stream).mock.calls[0][4]).toEqual({ errorToast: false })
    expect(handleError).not.toHaveBeenCalled()
    expect(chat.history[0][0].response).toBe(PAUSED_RESPONSE)
  })

  it('a failure without a 4xx status takes the ordinary error path', async () => {
    const chat = pausedChat()
    vi.mocked(api.stream).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const handleError = vi.spyOn(chatGenerationStore, '_handleRequestError')

    await chatGenerationStore._sendRequest(chat, 0, 0, {
      conversationId: 'chat-1',
      resumeExecution: true,
    })

    expect(handleError).toHaveBeenCalledOnce()
  })

  it.each([
    {
      message: 'execution has no checkpoint to resume from',
      details: 'Execution exec-1 stopped for sign-in without a saved checkpoint.',
      help: 'Start the workflow again.',
    },
    {
      message: 'execution is still ending its stop',
      details: 'Execution exec-1 has not finished its stopped run yet.',
      help: 'Wait a few seconds and try again.',
    },
  ])('409 $message: one toast, rollback, turn text kept', async (body) => {
    const chat = pausedChat()
    const item = chat.history[0][0] as any
    item.executionStatus = 'AUTHENTICATION_REQUIRED'
    item.stopKind = 'user_token'
    // The shape api.stream rejects with: the parsed JSON body plus the HTTP status.
    vi.mocked(api.stream).mockRejectedValueOnce({ error: body, status: 409 })

    await chatGenerationStore.resumeWorkflowExecution()

    expect(vi.mocked(api.stream).mock.calls[0][4]).toEqual({ errorToast: false })
    expect(vi.mocked(toaster.error).mock.calls.map((c) => c[0])).toEqual([
      formatErrorMessage({ error: body }, true, true),
    ])
    expect(item.response).toBe(PAUSED_RESPONSE)
    expect(item.inProgress).toBe(false)
    expect(item.stopKind).toBe('user_token')
    expect(item.executionStatus).toBe('AUTHENTICATION_REQUIRED')
  })
})
