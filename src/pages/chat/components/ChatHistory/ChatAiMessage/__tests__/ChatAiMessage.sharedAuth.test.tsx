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

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { s5BatchPausedConversation } from '@/store/__tests__/fixtures/toolCallResume.fixtures'
import { ChatMessage, Thought } from '@/types/entity/conversation'

import ChatAiMessage from '../ChatAiMessage'

const { mockChatContext, mockChatsStore, mockChatGenerationStore } = vi.hoisted(() => ({
  mockChatContext: {
    selectedAssistant: null,
    openConfigForm: vi.fn(),
    closeConfig: vi.fn(),
    isSharedPage: false,
    hideToolOutputs: false,
  },
  mockChatsStore: {
    currentChat: { id: 'chat-1', isWorkflow: false, history: [[{}]] as any[][] },
    configs: [] as any[],
  },
  mockChatGenerationStore: {
    decideToolCall: vi.fn(async () => undefined),
    toolCallChoices: {} as Record<string, string>,
  },
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store: any) => store),
  subscribe: vi.fn(),
}))
vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: mockChatGenerationStore }))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))
vi.mock('@/pages/chat/hooks/useChatContext', () => ({
  useChatContext: vi.fn(() => mockChatContext),
}))
vi.mock('@/components/Avatar/Avatar', () => ({ default: () => <div /> }))
vi.mock('@/components/markdown/Markdown', () => ({ default: () => <div /> }))
vi.mock('@/components/markdown/TextBlock', () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}))
vi.mock('../ChatAiMessageActions', () => ({ default: () => <div /> }))
vi.mock('../ThinkingLoader', () => ({ default: () => <div>thinking-loader</div> }))
vi.mock('@/utils/codeminionChat', () => ({
  isCodeMinionMessage: vi.fn(() => false),
  openQuestionTarget: vi.fn(() => ({ id: 'q1' })),
}))
vi.mock('../ChatAiAuthPrompt', () => ({ default: () => <div>sign-in-prompt</div> }))
vi.mock('../ChatA2uiBlock', () => ({ default: () => null }))
vi.mock('../../ChatUserMessage/EditMessageModal', () => ({ default: () => null }))
vi.mock('@/utils/helpers', () => ({ formatDateTime: vi.fn(() => 'Apr 30') }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))

const makeMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    response: 'r',
    createdAt: '2026-01-01T00:00:00Z',
    assistant: { id: 'a1', name: 'A' },
    assistantId: 'a1',
    inProgress: false,
    stream: null,
    executionId: null,
    thoughts: structuredClone(s5BatchPausedConversation.thoughts) as Thought[],
    gitlabAuthPrompt: { url: 'https://example.com/auth' },
    ...overrides,
  } as unknown as ChatMessage)

const renderMessage = (overrides: Partial<ChatMessage> = {}) =>
  render(
    <ChatAiMessage
      indexes={{ historyIndex: 0, messageIndex: 0 }}
      message={makeMessage(overrides)}
      totalMessages={1}
      onChangeMessageIndex={vi.fn()}
    />
  )

describe('ChatAiMessage on a shared page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.isSharedPage = false
    mockChatsStore.currentChat.history = [[{}]]
  })

  it('shows sign-in and approve/reject controls to the owner', () => {
    renderMessage()
    expect(screen.getByText('sign-in-prompt')).toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /allow/i }).length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('button', { name: /deny/i }).length).toBeGreaterThan(0)
  })

  it('renders no sign-in, approve or reject control for a shared viewer', () => {
    mockChatContext.isSharedPage = true
    renderMessage()
    expect(screen.queryByText('sign-in-prompt')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /allow/i })).toHaveLength(0)
    expect(screen.queryAllByRole('button', { name: /deny/i })).toHaveLength(0)
  })

  it('shows the MCP stop note to a shared viewer with no Resume button', () => {
    mockChatContext.isSharedPage = true
    renderMessage({
      stopKind: 'mcp',
      executionStatus: 'AUTHENTICATION_REQUIRED',
      gitlabAuthPrompt: undefined,
    })
    expect(screen.getByTestId('chat-stop-note')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument()
  })

  it('hides the open-question state from a shared viewer but shows it to the owner', () => {
    const inProgress = (shared: boolean) => {
      mockChatContext.isSharedPage = shared
      return renderMessage({ inProgress: true, gitlabAuthPrompt: undefined })
    }
    const owner = inProgress(false)
    expect(screen.queryByText('thinking-loader')).not.toBeInTheDocument()
    owner.unmount()

    inProgress(true)
    expect(screen.getByText('thinking-loader')).toBeInTheDocument()
  })
})
