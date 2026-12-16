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

// Real valtio on purpose: the chat history is a proxy, and the optimistic turn pushed by a resume
// must be found again in it when the request is refused (the other resume tests use an identity proxy).
import { snapshot } from 'valtio'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WORKFLOW_STATUSES } from '@/constants/workflows'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import toaster from '@/utils/toaster'

const { mockChatsStore } = vi.hoisted(() => ({
  mockChatsStore: { currentChat: null as Conversation | null },
}))

vi.mock('@/store/chats', async () => {
  const { proxy } = await import('valtio')
  return { chatsStore: proxy(mockChatsStore) }
})
vi.mock('@/utils/api', async (importOriginal) => ({
  formatErrorMessage: (await importOriginal<typeof import('@/utils/api')>()).formatErrorMessage,
  default: { stream: vi.fn(), put: vi.fn(), get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Error',
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/user', () => ({ userStore: { user: null } }))
vi.mock('@/store/workflowExecutions', () => ({ workflowExecutionsStore: {} }))
vi.mock('@/utils/storage', () => ({ default: { put: vi.fn(), get: vi.fn() } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/utils/stream', () => ({ default: vi.fn(), streamChunkToObject: vi.fn() }))
vi.mock('@/utils/chatHelpers', () => ({ transformChatHistoryFEtoBE: vi.fn(() => []) }))
vi.mock('@/utils/helpers', () => ({ fileToBase64: vi.fn() }))
vi.mock('@/utils/mcpAuth', () => ({ parseMCPAuthRequiredErrorPayload: vi.fn() }))

const stoppedItem = (): ChatMessage =>
  ({
    role: 'Assistant',
    createdAt: '2026-01-01T00:00:00.000Z',
    inProgress: false,
    assistantId: 'wf-1',
    executionId: 'exec-1',
    assistant: { id: 'wf-1', name: 'WF', iconUrl: '' },
    executionStatus: WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED,
    stopKind: 'user_token',
    thoughts: [],
  } as unknown as ChatMessage)

describe('resumeWorkflowExecution with typed text and a real valtio chat', () => {
  let chatGenerationStore: any
  let chatsStore: any

  beforeEach(async () => {
    vi.resetModules()
    vi.clearAllMocks()
    chatGenerationStore = (await import('../chatGeneration')).chatGenerationStore
    chatsStore = (await import('@/store/chats')).chatsStore
    chatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      history: [[stoppedItem()]],
      assistantIds: [],
      assistantData: [],
    }
  })

  it.each([
    [403, 'Not the owner of this run'],
    [409, 'Execution has no checkpoint to resume from'],
  ])('removes the typed turn and restores the stop on a %s refusal', async (status, message) => {
    let reject!: (error: unknown) => void
    chatGenerationStore._sendRequest = vi.fn(
      () =>
        new Promise((_, rej) => {
          reject = rej
        })
    )

    const pending = chatGenerationStore.resumeWorkflowExecution('typed text')
    expect(snapshot(chatsStore.currentChat).history).toHaveLength(2)
    expect(snapshot(chatsStore.currentChat).history[1][0].inProgress).toBe(true)

    reject({ error: { message, details: null, help: null }, status })
    await pending

    const { history } = snapshot(chatsStore.currentChat)
    expect(history).toHaveLength(1)
    expect(history.flat().some((m: ChatMessage) => m.inProgress)).toBe(false)
    expect(history[0][0].stopKind).toBe('user_token')
    expect(history[0][0].executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
    expect(toaster.error).toHaveBeenCalledTimes(1)
  })
})
