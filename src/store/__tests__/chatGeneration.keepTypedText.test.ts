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

import { assistantsStore } from '@/store/assistants'

import { chatGenerationStore } from '../chatGeneration'
import { resetEpoch } from '../resetEpoch'
import { sendRefusalStore } from '../sendRefusal'

vi.mock('valtio', () => ({ proxy: vi.fn((obj) => obj), ref: vi.fn((v) => v) }))
vi.mock('@/utils/api', () => ({
  default: { stream: vi.fn(), put: vi.fn(), get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }))
vi.mock('@/utils/stream', () => ({ default: vi.fn(), streamChunkToObject: vi.fn() }))
vi.mock('@/utils/chatHelpers', () => ({ transformChatHistoryFEtoBE: vi.fn(() => []) }))
vi.mock('@/utils/helpers', () => ({ fileToBase64: vi.fn() }))
vi.mock('@/utils/mcpAuth', () => ({ parseMCPAuthRequiredErrorPayload: vi.fn() }))
vi.mock('@/store/workflowExecutions', () => ({ workflowExecutionsStore: {} }))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), remove: vi.fn() },
}))

const mockChatsStore = vi.hoisted(() => ({
  currentChat: null as any,
  isNewChat: false,
  createChat: vi.fn(),
  updateChat: vi.fn(),
  awaitPendingSave: vi.fn(),
  isModelPickedHere: vi.fn(() => false),
  markModelPickedHere: vi.fn(),
  clearModelPickedHere: vi.fn(),
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))

const typed = { message: 'Hi <b>there</b>', messageRaw: 'Hi <b>there</b> raw', files: ['f-1'] }
const kept = (text: string) => ({
  text,
  message: typed.message,
  messageRaw: typed.messageRaw,
  fileNames: typed.files,
})

const newChat = () => {
  mockChatsStore.currentChat = { id: '', llmModel: 'model-1', isWorkflow: false, history: [] }
  mockChatsStore.isNewChat = true
}

const createdChat = (id: string) => {
  mockChatsStore.createChat.mockImplementation(() => {
    mockChatsStore.isNewChat = false
    mockChatsStore.currentChat = { id, llmModel: null, isWorkflow: false, history: [] }
    return Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  sendRefusalStore.byChat = {}
  mockChatsStore.currentChat = null
  mockChatsStore.isNewChat = false
  mockChatsStore.createChat.mockReset()
  mockChatsStore.updateChat.mockReset()
})

describe('a send that fails before any turn exists keeps the typed text', () => {
  it.each([
    [
      'keeps it under the empty key when the create POST fails',
      { parsedError: { message: 'Quota exceeded' } },
      'Quota exceeded',
    ],
    [
      'says the default message when the failure has none',
      new Error('boom'),
      'Oops! Something went wrong',
    ],
  ])('%s', async (_, failure, text) => {
    newChat()
    mockChatsStore.createChat.mockRejectedValue(failure)

    await expect(chatGenerationStore.createChatGeneration(typed)).resolves.toBeUndefined()

    expect(sendRefusalStore.byChat['']).toEqual(kept(text))
  })

  it('keeps it under the new chat id when only its settings fail to save', async () => {
    newChat()
    createdChat('new-id')
    mockChatsStore.updateChat.mockRejectedValue({ parsedError: { message: 'Settings refused' } })

    await chatGenerationStore.createChatGeneration(typed)

    expect(sendRefusalStore.byChat['new-id']).toEqual(kept('Settings refused'))
    expect(sendRefusalStore.byChat['']).toBeUndefined()
  })

  it('keeps it under the chat id when the assistant cannot be read', async () => {
    mockChatsStore.currentChat = { id: 'chat-1', isWorkflow: false, history: [] }
    vi.mocked(assistantsStore.getAssistant).mockRejectedValue({
      parsedError: { message: 'Assistant is gone' },
    })

    await expect(
      chatGenerationStore.createChatGeneration({ ...typed, assistantId: 'a-1' })
    ).resolves.toBeUndefined()

    expect(sendRefusalStore.byChat['chat-1']).toEqual(kept('Assistant is gone'))
  })

  it.each([
    [
      'an earlier turn is edited: there is no prompt to refill',
      'chat-1',
      { assistantId: 'a-1', historyIndex: 0 },
      () => {
        mockChatsStore.currentChat = {
          id: 'chat-1',
          isWorkflow: false,
          history: [[{ request: 'old' }]],
        }
        return (failure: Error) =>
          vi.mocked(assistantsStore.getAssistant).mockRejectedValue(failure)
      },
    ],
    [
      'the send is an interactive answer',
      '',
      { a2uiAction: { version: 'v0.9', action: {} } as any },
      () => {
        newChat()
        return (failure: Error) => mockChatsStore.createChat.mockRejectedValue(failure)
      },
    ],
  ])('rethrows when %s', async (_, key, extra, arrange) => {
    const failure = new Error('gone')
    arrange()(failure)

    await expect(chatGenerationStore.createChatGeneration({ ...typed, ...extra })).rejects.toBe(
      failure
    )

    expect(sendRefusalStore.byChat[key]).toBeUndefined()
  })

  it('drops the refusal of an earlier failed attempt when the next send starts', async () => {
    newChat()
    sendRefusalStore.byChat[''] = { text: 'Old', message: 'x', messageRaw: 'x', fileNames: [] }
    createdChat('new-id')
    mockChatsStore.updateChat.mockResolvedValue(undefined)
    vi.mocked(assistantsStore.getAssistant).mockRejectedValue({ parsedError: { message: 'No' } })

    await chatGenerationStore.createChatGeneration({ ...typed, assistantId: 'a-1' })

    expect(sendRefusalStore.byChat['']).toBeUndefined()
  })
})

describe('a send that starts while a Clear runs', () => {
  it('waits for the Clear before it touches the chat, so the Clear cannot empty its new turn', async () => {
    mockChatsStore.currentChat = { id: 'chat-1', isWorkflow: false, history: [] }
    vi.mocked(assistantsStore.getAssistant).mockRejectedValue(new Error('stop here'))
    const release = resetEpoch.hold('chat-1')

    const sending = chatGenerationStore.createChatGeneration({ ...typed, assistantId: 'a-1' })
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
    expect(assistantsStore.getAssistant).not.toHaveBeenCalled()

    release(false)
    await sending

    expect(assistantsStore.getAssistant).toHaveBeenCalledTimes(1)
  })
})
