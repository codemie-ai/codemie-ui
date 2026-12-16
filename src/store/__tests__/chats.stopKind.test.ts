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

import { describe, it, expect, beforeEach, vi } from 'vitest'

import { WORKFLOW_STATUSES } from '@/constants/workflows'
import api from '@/utils/api'

import { chatsStore } from '../chats'

vi.mock('valtio', () => ({ proxy: vi.fn((obj) => obj), ref: vi.fn((obj) => obj) }))
vi.mock('@/utils/api', () => ({
  default: { delete: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn(), stream: vi.fn() },
  ABORT_ERROR: 'AbortError',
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

const USER_TOKEN_PAYLOAD =
  '{"error":"authentication_required","cause":"user_token_required","step_kind":"provider_tool","node_name":"step_2"}'

const mockChatResponse = (message: string, executionStatus: string) =>
  vi.mocked(api.get).mockResolvedValueOnce({
    json: () =>
      Promise.resolve({
        id: 'chat-1',
        conversation_name: 'WF',
        is_workflow: true,
        history: [
          { historyIndex: 0, message: 'hi', date: '2026-12-03T10:00:00Z' },
          {
            historyIndex: 0,
            message,
            date: '2026-12-03T10:00:01Z',
            executionId: 'exec-1',
            workflowExecutionRef: true,
            executionStatus,
          },
        ],
      }),
  } as any)

const openChat = (message: Record<string, unknown>) => {
  const chat = { id: 'chat-1', name: 'WF', history: [[message]] }
  chatsStore.openedChatsHistory = [chat as any]
  return chat.history[0][0] as any
}

describe('refreshWorkflowExecutionIds stopKind', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    chatsStore.chats = []
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
  })

  it('sets user_token when the merged status becomes AUTHENTICATION_REQUIRED (empty response merge)', async () => {
    const message = openChat({
      request: 'hi',
      response: 'partial streamed text',
      inProgress: true,
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
    expect(message.stopKind).toBe('user_token')
  })

  it('sets user_token on the live-stream early return', async () => {
    const message = openChat({
      request: 'hi',
      response: '',
      inProgress: true,
      stream: {},
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.stopKind).toBe('user_token')
  })

  it('stores the raw node_name of the fresh payload on the live-stream early return', async () => {
    const message = openChat({
      request: 'hi',
      response: '',
      inProgress: true,
      stream: {},
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.stopNodeName).toBe('step_2')
  })

  it('sets user_token on the plain refresh branch', async () => {
    const message = openChat({
      request: 'hi',
      response: '',
      inProgress: true,
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.stopKind).toBe('user_token')
  })

  it('does not derive the kind from streamed text when the fresh response is empty', async () => {
    const message = openChat({
      request: 'hi',
      response: USER_TOKEN_PAYLOAD,
      inProgress: true,
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse('', WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.stopKind).not.toBe('user_token')
  })

  it('leaves stopKind null for a fresh non-resumable stop', async () => {
    const message = openChat({
      request: 'hi',
      response: 'partial streamed text',
      inProgress: true,
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse(
      '{"cause":"mcp_auth_required","resumable":false}',
      WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED
    )

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.executionStatus).toBe(WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
    expect(message.stopKind ?? null).toBeNull()
  })

  it('leaves stopKind null when the merge status is RUNNING', async () => {
    const message = openChat({
      request: 'hi',
      response: 'partial',
      inProgress: true,
      executionId: 'exec-1',
      executionStatus: WORKFLOW_STATUSES.RUNNING,
    })
    mockChatResponse('', WORKFLOW_STATUSES.RUNNING)

    await chatsStore.refreshWorkflowExecutionIds('chat-1')

    expect(message.stopKind ?? null).toBeNull()
  })
})
