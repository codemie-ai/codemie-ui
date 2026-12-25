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

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ChatMessage, MessageStatus } from '@/types/entity/conversation'

import ChatAiMessage from '../ChatAiMessage'

const { mockChatContext, mockChatsStore, mockChatGenerationStore } = vi.hoisted(() => ({
  mockChatContext: {
    selectedAssistant: null,
    openConfigForm: vi.fn(),
    closeConfig: vi.fn(),
    isSharedPage: false,
    hideToolOutputs: false,
    selectedSkills: [{ value: 'skill-1' }],
    dynamicToolsConfig: { enableWebSearch: true },
    contextOverride: null as { id: string }[] | null,
  },
  mockChatsStore: {
    currentChat: {
      id: 'chat-1',
      isWorkflow: false,
      history: [] as ChatMessage[][],
    } as { id: string; isWorkflow: boolean; history: ChatMessage[][]; assistantIds?: string[] },
  },
  mockChatGenerationStore: {
    toolCallChoices: {},
    retryingChats: {} as Record<string, boolean>,
    retryChatTurn: vi.fn(),
  },
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store: any) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: mockChatGenerationStore,
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))

vi.mock('@/utils/api', () => ({
  default: {},
  DEFAULT_ERROR_MESSAGE: 'Something went wrong',
}))

vi.mock('@/pages/chat/hooks/useChatContext', () => ({
  useChatContext: vi.fn(() => mockChatContext),
}))

vi.mock('@/components/Avatar/Avatar', () => ({
  default: () => <div data-testid="avatar" />,
}))

vi.mock('@/components/markdown/Markdown', () => ({
  default: ({ content }: { content?: string }) => <div data-testid="markdown">{content}</div>,
}))

vi.mock('../ChatAiMessageActions', () => ({
  default: () => <div data-testid="message-actions" />,
}))

vi.mock('../ThinkingLoader', () => ({
  default: () => <div data-testid="thinking-loader" />,
}))

vi.mock('../../ChatUserMessage/EditMessageModal', () => ({
  default: () => null,
}))

vi.mock('@/utils/helpers', () => ({
  formatDateTime: vi.fn(() => 'Apr 30'),
}))

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}))

const failed = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    request: 'Hello',
    requestRaw: 'Hello',
    response: undefined,
    status: MessageStatus.Error,
    createdAt: '2026-04-30T10:00:00.000Z',
    assistantId: 'assistant-1',
    assistant: { id: 'assistant-1', name: 'Assistant' },
    inProgress: false,
    executionId: null,
    ...overrides,
  } as ChatMessage)

const healthy = (): ChatMessage => failed({ status: undefined, response: 'Fine' })

const renderMessage = (
  message: ChatMessage,
  { historyIndex = 0, messageIndex = 0, totalMessages = 1, onChangeMessageIndex = vi.fn() } = {}
) =>
  render(
    <ChatAiMessage
      indexes={{ historyIndex, messageIndex }}
      message={message}
      totalMessages={totalMessages}
      onChangeMessageIndex={onChangeMessageIndex}
    />
  )

const retryButton = () => screen.queryByRole('button', { name: 'Retry' })

describe('ChatAiMessage retry gate (EPMCDME-17960)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.isSharedPage = false
    mockChatContext.contextOverride = null
    mockChatsStore.currentChat = { id: 'chat-1', isWorkflow: false, history: [] }
    mockChatGenerationStore.retryingChats = {}
    mockChatGenerationStore.retryChatTurn.mockResolvedValue(undefined)
  })

  it('shows Retry on the last single-variant failed turn', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
    expect(retryButton()).toBeInTheDocument()
  })

  it('shows Retry on an earlier failed turn', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[message], [healthy()]]
    renderMessage(message)
    expect(retryButton()).toBeInTheDocument()
  })

  it('shows Retry on a failed variant of a multi-variant turn', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[healthy(), message]]
    renderMessage(message, { messageIndex: 1, totalMessages: 2 })
    expect(retryButton()).toBeInTheDocument()
  })

  it('hides Retry on a healthy answer', () => {
    const message = healthy()
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry on the shared page', () => {
    mockChatContext.isSharedPage = true
    const message = failed()
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry in a workflow chat', () => {
    const message = failed()
    mockChatsStore.currentChat = { id: 'chat-1', isWorkflow: true, history: [[message]] }
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry when the turn has no request', () => {
    const message = failed({ request: undefined })
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry while another message in the chat is in progress', () => {
    const message = failed()
    const running = failed({ status: undefined, inProgress: true })
    mockChatsStore.currentChat.history = [[message], [running]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry on an earlier turn while a retry of this chat is running', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[message], [healthy()]]
    mockChatGenerationStore.retryingChats = { 'chat-1': true }
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('disables Retry on the last failed turn while another retry of this chat is running', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[failed()], [message]]
    mockChatGenerationStore.retryingChats = { 'chat-1': true }
    renderMessage(message, { historyIndex: 1 })
    expect(retryButton()).toBeDisabled()
  })

  it('keeps Retry on the last failed turn while an earlier answer is generating', () => {
    const message = failed()
    const resending = failed({ status: undefined, inProgress: true })
    mockChatsStore.currentChat.history = [[resending], [message]]
    renderMessage(message, { historyIndex: 1 })
    expect(retryButton()).toBeInTheDocument()
  })

  it('shows Retry on an earlier failed turn sent with attachments only', () => {
    const message = failed({ request: '', requestRaw: '', fileNames: ['file-1'] })
    mockChatsStore.currentChat.history = [[message], [healthy()]]
    renderMessage(message)
    expect(retryButton()).toBeInTheDocument()
  })

  it('keeps the text-request requirement on the last failed turn sent with attachments only', () => {
    const message = failed({ request: '', requestRaw: '', fileNames: ['file-1'] })
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  it('hides Retry on an assistant_only message even when fileNames is present', () => {
    const message = failed({
      entryKind: 'assistant_only',
      request: '',
      requestRaw: '',
      fileNames: ['file-1'],
    })
    mockChatsStore.currentChat.history = [[message], [healthy()]]
    renderMessage(message)
    expect(retryButton()).not.toBeInTheDocument()
  })

  describe('data source selection', () => {
    const selection = [{ id: 'ds-1' }]

    beforeEach(() => {
      mockChatContext.contextOverride = selection
    })

    it('sends the chat selection with a retry in a single-assistant chat', () => {
      const message = failed()
      mockChatsStore.currentChat = {
        id: 'chat-1',
        isWorkflow: false,
        assistantIds: ['assistant-1'],
        history: [[message], [healthy()]],
      }
      renderMessage(message)

      fireEvent.click(retryButton()!)

      expect(mockChatGenerationStore.retryChatTurn).toHaveBeenCalledWith(
        'chat-1',
        0,
        expect.objectContaining({ contextOverride: selection })
      )
    })

    it('does not send the selection when the variant went to another assistant', () => {
      const message = failed({ assistantId: 'assistant-old' })
      mockChatsStore.currentChat = {
        id: 'chat-1',
        isWorkflow: false,
        assistantIds: ['assistant-1'],
        history: [[failed({ status: undefined, response: 'Fine' }), message]],
      }
      renderMessage(message, { messageIndex: 1, totalMessages: 2 })

      fireEvent.click(retryButton()!)

      expect(mockChatGenerationStore.retryChatTurn.mock.calls[0][2]).not.toHaveProperty(
        'contextOverride'
      )
    })

    it('does not send the selection in a multi-assistant chat', () => {
      const message = failed()
      mockChatsStore.currentChat = {
        id: 'chat-1',
        isWorkflow: false,
        assistantIds: ['assistant-1', 'assistant-2'],
        history: [[message], [healthy()]],
      }
      renderMessage(message)

      fireEvent.click(retryButton()!)

      expect(mockChatGenerationStore.retryChatTurn.mock.calls[0][2]).not.toHaveProperty(
        'contextOverride'
      )
    })
  })

  describe('version switcher on a failed answer', () => {
    it('shows the version switcher when the turn has several variants', () => {
      const message = failed()
      const onChangeMessageIndex = vi.fn()
      mockChatsStore.currentChat.history = [[healthy(), message]]
      renderMessage(message, { messageIndex: 1, totalMessages: 2, onChangeMessageIndex })

      fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))

      expect(screen.getByRole('button', { name: 'Next version' })).toBeInTheDocument()
      expect(onChangeMessageIndex).toHaveBeenCalledWith(0)
      expect(screen.queryByTestId('message-actions')).not.toBeInTheDocument()
    })

    it('shows no switcher for a single variant', () => {
      const message = failed()
      mockChatsStore.currentChat.history = [[message]]
      renderMessage(message)
      expect(screen.queryByRole('button', { name: 'Previous version' })).not.toBeInTheDocument()
    })

    it('hides the switcher on the shared page, like the toolbar of healthy answers', () => {
      mockChatContext.isSharedPage = true
      const message = failed()
      mockChatsStore.currentChat.history = [[healthy(), message]]
      renderMessage(message, { messageIndex: 1, totalMessages: 2 })
      expect(screen.queryByRole('button', { name: 'Previous version' })).not.toBeInTheDocument()
    })

    it('hides the switcher while the failed answer is in progress', () => {
      const message = failed({ inProgress: true })
      mockChatsStore.currentChat.history = [[healthy(), message]]
      renderMessage(message, { messageIndex: 1, totalMessages: 2 })
      expect(screen.queryByRole('button', { name: 'Previous version' })).not.toBeInTheDocument()
    })
  })

  it('retries with the group, variant, skills and tools config of the clicked message', () => {
    const message = failed()
    mockChatsStore.currentChat.history = [[healthy()], [healthy(), message]]
    renderMessage(message, { historyIndex: 1, messageIndex: 1, totalMessages: 2 })

    fireEvent.click(retryButton()!)

    expect(mockChatGenerationStore.retryChatTurn).toHaveBeenCalledWith('chat-1', 1, {
      messageIndex: 1,
      skillIds: ['skill-1'],
      dynamicToolsConfig: { enableWebSearch: true },
    })
  })
})
