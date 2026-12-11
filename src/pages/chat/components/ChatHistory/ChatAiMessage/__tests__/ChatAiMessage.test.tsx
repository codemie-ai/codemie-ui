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
import { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { TRUNCATION_TOOLTIP_PREFIX } from '@/constants/workflows'
import { conversationStateStore } from '@/store/conversationState'
import { ChatMessage, Thought as ThoughtType, ThoughtAuthorType } from '@/types/entity/conversation'

import ChatAiMessage from '../ChatAiMessage'

const { mockChatContext, mockChatsStore } = vi.hoisted(() => ({
  mockChatContext: {
    selectedAssistant: null,
    openConfigForm: vi.fn(),
    closeConfig: vi.fn(),
    isSharedPage: false,
    hideToolOutputs: false,
  },
  mockChatsStore: {
    currentChat: {
      id: 'chat-1',
      isWorkflow: false,
      history: [] as ChatMessage[][],
    },
  },
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store: any) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: {
    toolCallChoices: {},
    editChatGeneration: vi.fn(),
    initiatePromptAuth: vi.fn(),
    continuePromptAuth: vi.fn(),
    cancelPromptAuth: vi.fn(),
  },
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/assets/icons/status-warning.svg?react', () => ({
  default: () => <svg data-testid="truncation-warning-icon" />,
}))

vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))

vi.mock('@/utils/api', () => ({
  default: {},
  DEFAULT_ERROR_MESSAGE: 'Something went wrong',
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: vi.fn(() => ({
    push: vi.fn(),
  })),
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

vi.mock('@/components/Thought/Thought', () => ({
  default: ({
    thought,
    headerBadge,
    getView,
  }: {
    thought: ThoughtType
    headerBadge?: ReactNode
    getView?: (thought: ThoughtType) => { hidden?: boolean; footer?: ReactNode; asText?: boolean }
  }) => {
    const view = getView?.(thought)
    if (view?.hidden) return null
    return (
      <div data-testid="thought" data-as-text={view?.asText ? 'true' : undefined}>
        {thought.author_name}
        {headerBadge}
        {view?.footer}
      </div>
    )
  },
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

vi.mock('../ChatToolConfirmation', () => ({
  default: ({ message }: { message: any }) =>
    message.toolCallPending ? <div data-testid="tool-confirmation" /> : null,
}))

vi.mock('@/utils/helpers', () => ({
  formatDateTime: vi.fn(() => 'Apr 30'),
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    info: vi.fn(),
  },
}))

// --- Helpers for processing-metadata tests ---

const createMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  role: 'Assistant',
  request: 'Hello',
  requestRaw: 'Hello',
  response: 'Done',
  createdAt: '2026-04-30T10:00:00.000Z',
  assistantId: 'assistant-1',
  assistant: {
    id: 'assistant-1',
    name: 'Assistant',
  },
  inProgress: false,
  executionId: null,
  ...overrides,
})

const renderMessage = (message: ChatMessage) =>
  render(
    <ChatAiMessage
      indexes={{ historyIndex: 0, messageIndex: 0 }}
      message={message}
      totalMessages={1}
      onChangeMessageIndex={vi.fn()}
    />
  )

// --- Helpers for tool-outputs tests ---

const createMockThought = (id: string): ThoughtType => ({
  id,
  author_name: `Tool ${id}`,
  author_type: ThoughtAuthorType.Tool,
  message: 'result',
  in_progress: false,
})

const createMockMessage = (overrides?: Partial<ChatMessage>): ChatMessage =>
  ({
    role: 'Assistant',
    response: 'Final answer',
    createdAt: '2026-01-01T00:00:00Z',
    assistant: { id: 'a1', name: 'TestAssistant' },
    assistantId: 'a1',
    inProgress: false,
    executionId: null,
    ...overrides,
  } as ChatMessage)

const defaultIndexes = { historyIndex: 0, messageIndex: 0 }

// ---

describe('ChatAiMessage — auth-prompt turns', () => {
  // EPMCDME-14587: a "Sign in with GitLab/Jira/Confluence" (or MCP) auth-prompt turn is not a normal
  // AI answer — it has no editable/copyable/rateable content, and editing it would call
  // update_conversation_ai_message on a turn with no user+AI pair (backend 500). The action toolbar
  // (edit/copy/export/like/dislike) must be hidden for these turns.
  it('hides the message action toolbar for an auth-prompt turn (gate applies to MCP + OAuth)', () => {
    renderMessage(
      createMessage({
        mcpAuthPromptRows: [
          {
            mcp_config_id: 'mcp-1',
            mcp_config_name: 'GitHub',
            mcp_server_name: 'GitHub',
            auth_config_id: 'auth-1',
            status: 'authentication_required',
            initiate_url: '/v1/mcp-auth/oauth2/initiate',
          },
        ],
      } as Partial<ChatMessage>)
    )
    expect(screen.getByTestId('chat-ai-auth-prompt')).toBeInTheDocument()
    expect(screen.queryByTestId('message-actions')).not.toBeInTheDocument()
  })

  it('still renders the action toolbar for a normal AI answer', () => {
    renderMessage(createMessage())
    expect(screen.getByTestId('message-actions')).toBeInTheDocument()
  })
})

describe('ChatAiMessage processing metadata', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat.history = []
    mockChatContext.isSharedPage = false
  })

  it('renders the processing duration for a completed message', () => {
    renderMessage(createMessage({ processingTime: 3.2 }))
    expect(screen.getByText(/Processed in: 3\.20s/)).toBeInTheDocument()
  })

  it('renders the processing duration when the response completed in under a millisecond', () => {
    renderMessage(createMessage({ processingTime: 0 }))
    expect(screen.getByText(/Processed in: 0\.00s/)).toBeInTheDocument()
  })

  it('omits the duration but keeps the timestamp when no processing time is known', () => {
    renderMessage(createMessage({ processingTime: undefined }))
    expect(screen.queryByText(/Processed in:/)).not.toBeInTheDocument()
    expect(screen.getByText(/Apr 30/)).toBeInTheDocument()
  })

  it('renders ThinkingLoader and hides Processed in when inProgress is true even if processingTime is set', () => {
    renderMessage(createMessage({ inProgress: true, processingTime: 12.34 }))
    expect(screen.getByTestId('thinking-loader')).toBeInTheDocument()
    expect(screen.queryByText(/Processed in:/)).not.toBeInTheDocument()
  })

  it('renders Allow/Deny buttons when a thought is interrupted and chat is not a workflow', () => {
    const message: ChatMessage = {
      role: 'Assistant',
      createdAt: '2026-01-01T00:00:00.000Z',
      inProgress: false,
      assistant: { id: 'a1', name: 'A' },
      executionId: null,
      thoughts: [
        {
          id: 'thought-1',
          author_name: 'search_confluence',
          author_type: 'Tool',
          message: 'Tool call is waiting for user approval.',
          in_progress: false,
          error: false,
          interrupted: true,
          aborted: false,
        },
      ],
    }
    mockChatsStore.currentChat.isWorkflow = false
    mockChatsStore.currentChat.history = [[message]]

    renderMessage(message)

    expect(screen.getByRole('button', { name: /allow/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /deny/i })).toBeInTheDocument()
  })

  it('hides Allow/Deny buttons on a shared/read-only page even when a thought is interrupted', () => {
    const message: ChatMessage = {
      role: 'Assistant',
      createdAt: '2026-01-01T00:00:00.000Z',
      inProgress: false,
      assistant: { id: 'a1', name: 'A' },
      executionId: null,
      thoughts: [
        {
          id: 'thought-1',
          author_name: 'search_confluence',
          author_type: 'Tool',
          message: 'Tool call is waiting for user approval.',
          in_progress: false,
          error: false,
          interrupted: true,
          aborted: false,
        },
      ],
    }
    mockChatsStore.currentChat.isWorkflow = false
    mockChatsStore.currentChat.history = [[message]]
    mockChatContext.isSharedPage = true

    renderMessage(message)

    expect(screen.queryByRole('button', { name: /allow/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /deny/i })).not.toBeInTheDocument()
  })
})

describe('ChatAiMessage — tool outputs visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.hideToolOutputs = false
    mockChatContext.isSharedPage = false
  })

  it('renders thoughts when hideToolOutputs is false (default)', () => {
    const message = createMockMessage({
      thoughts: [createMockThought('t1'), createMockThought('t2')],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryAllByTestId('thought')).toHaveLength(2)
    expect(screen.getByText('Tool t1')).toBeInTheDocument()
    expect(screen.getByText('Tool t2')).toBeInTheDocument()
  })

  it('hides thoughts when hideToolOutputs is true', () => {
    mockChatContext.hideToolOutputs = true
    const message = createMockMessage({
      thoughts: [createMockThought('t1')],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('thought')).not.toBeInTheDocument()
  })

  it('still renders an interrupted thought when hideToolOutputs is true', () => {
    mockChatContext.hideToolOutputs = true
    const message = createMockMessage({
      thoughts: [{ ...createMockThought('t1'), interrupted: true }],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('thought')).toBeInTheDocument()
  })

  it('does not render the thoughts container when thoughts array is empty', () => {
    const message = createMockMessage({ thoughts: [] })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('thought')).not.toBeInTheDocument()
  })

  it('does not render the thoughts container when thoughts is undefined', () => {
    const message = createMockMessage({ thoughts: undefined })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('thought')).not.toBeInTheDocument()
  })

  it('always renders the final response regardless of hideToolOutputs', () => {
    mockChatContext.hideToolOutputs = true
    const message = createMockMessage({
      thoughts: [createMockThought('t1')],
      response: 'The final answer',
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.getByTestId('markdown')).toBeInTheDocument()
    expect(screen.queryByTestId('thought')).not.toBeInTheDocument()
  })
})

describe('ChatAiMessage auth prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat.history = []
  })

  it('renders the auth prompt instead of Markdown when the message carries MCP auth rows', () => {
    renderMessage(
      createMessage({
        response: 'This markdown should not render',
        mcpAuthPromptRows: [
          {
            mcp_config_id: 'mcp-1',
            mcp_config_name: 'GitHub',
            mcp_server_name: 'GitHub',
            auth_config_id: 'auth-1',
            status: 'authentication_required',
            initiate_url: '/v1/mcp-auth/oauth2/initiate',
          },
        ],
      } as Partial<ChatMessage>)
    )

    expect(screen.getByTestId('chat-ai-auth-prompt')).toBeInTheDocument()
    expect(screen.queryByTestId('markdown')).not.toBeInTheDocument()
  })
})

describe('ChatAiMessage — workflow restore-failed copy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.hideToolOutputs = false
    mockChatsStore.currentChat.isWorkflow = false
  })

  it('shows restore-failed copy for a workflow message with no response and no thoughts', () => {
    mockChatsStore.currentChat.isWorkflow = true
    renderMessage(
      createMessage({ response: '', thoughts: [], inProgress: false, executionId: 'exec-1' })
    )
    expect(screen.getByTestId('markdown')).toHaveTextContent(
      'Workflow progress could not be restored.'
    )
  })

  it('does not show restore-failed copy when an in-progress thought card is present', () => {
    mockChatsStore.currentChat.isWorkflow = true
    renderMessage(
      createMessage({
        response: '',
        inProgress: true,
        thoughts: [
          {
            id: 's1',
            author_name: 'Step',
            author_type: 'WorkflowState',
            message: '',
            in_progress: true,
          },
        ],
      })
    )
    expect(screen.getByTestId('markdown')).not.toHaveTextContent(
      'Workflow progress could not be restored.'
    )
    expect(screen.getByTestId('thinking-loader')).toBeInTheDocument()
  })

  it('does not show restore-failed copy for a non-workflow empty response', () => {
    mockChatsStore.currentChat.isWorkflow = false
    renderMessage(createMessage({ response: '', thoughts: [], inProgress: false }))
    expect(screen.getByTestId('markdown')).not.toHaveTextContent(
      'Workflow progress could not be restored.'
    )
  })

  it('does not show restore-failed copy for a succeeded workflow turn with empty output', () => {
    mockChatsStore.currentChat.isWorkflow = true
    renderMessage(
      createMessage({
        response: '',
        thoughts: [],
        inProgress: false,
        executionId: 'exec-1',
        executionStatus: 'Succeeded',
      })
    )
    expect(screen.getByTestId('markdown')).not.toHaveTextContent(
      'Workflow progress could not be restored.'
    )
  })
})

describe('ChatAiMessage — thought truncation indicator', () => {
  // EPMCDME-14145: `truncated` arrives directly on each Thought, so the badge is driven
  // straight from that field instead of a separate per-execution-state fetch.
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.hideToolOutputs = false
  })

  it('shows a truncation warning when the thought is truncated', () => {
    const message = createMockMessage({
      thoughts: [{ ...createMockThought('t1'), truncated: true }],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.getByTestId('truncation-warning-icon')).toBeInTheDocument()
  })

  it('does not show a truncation warning when the thought is not truncated', () => {
    const message = createMockMessage({
      thoughts: [{ ...createMockThought('t1'), truncated: false }],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('truncation-warning-icon')).not.toBeInTheDocument()
  })

  it('does not show a truncation warning when truncated is undefined (old backend)', () => {
    const message = createMockMessage({ thoughts: [createMockThought('t1')] })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.queryByTestId('truncation-warning-icon')).not.toBeInTheDocument()
  })

  it('shows the generic truncation tooltip without a finish_reason suffix', () => {
    const message = createMockMessage({
      thoughts: [{ ...createMockThought('t1'), truncated: true }],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    const indicator = screen
      .getByTestId('truncation-warning-icon')
      .closest('[data-tooltip-content]')
    expect(indicator).toHaveAttribute('data-tooltip-content', TRUNCATION_TOOLTIP_PREFIX)
  })

  it('shows one badge per truncated thought when a turn has several', () => {
    const message = createMockMessage({
      thoughts: [
        { ...createMockThought('t1'), truncated: true },
        { ...createMockThought('t2'), truncated: false },
      ],
    })

    render(
      <ChatAiMessage
        indexes={defaultIndexes}
        message={message}
        totalMessages={1}
        onChangeMessageIndex={vi.fn()}
      />
    )

    expect(screen.getAllByTestId('truncation-warning-icon')).toHaveLength(1)
  })
})

describe('ChatAiMessage step view of the message, not of the chat (AC7)', () => {
  const agentText: ThoughtType = {
    id: 'agent:text:1',
    author_name: 'Agent',
    author_type: ThoughtAuthorType.Tool,
    message: 'Looking at the repo',
    in_progress: false,
  }

  beforeEach(() => {
    Object.assign(mockChatsStore.currentChat, {
      history: [],
      assistantData: [
        { id: 'cm-1', name: 'Minion', type: AssistantType.CODEMINION },
        { id: 'a-1', name: 'Assistant', type: AssistantType.CODEMIE },
      ],
    })
  })

  afterEach(() => {
    delete (mockChatsStore.currentChat as { assistantData?: unknown }).assistantData
  })

  it("shows a CodeMinion message's agent text in place, with no tool row", () => {
    renderMessage(createMockMessage({ assistantId: 'cm-1', thoughts: [{ ...agentText }] }))

    expect(screen.getByTestId('thought')).toHaveAttribute('data-as-text', 'true')
  })

  it("shows an ordinary assistant's message in the same chat with the default step view", () => {
    renderMessage(createMockMessage({ assistantId: 'a-1', thoughts: [{ ...agentText }] }))

    expect(screen.getByTestId('thought')).not.toHaveAttribute('data-as-text')
  })
})

describe('ChatAiMessage while a CodeMinion question waits on the user', () => {
  const questionCard = [
    {
      version: 'v0.9.1',
      updateComponents: {
        surfaceId: 'q1',
        components: [
          { id: 'q0', component: 'TextField', label: 'Repo', value: { path: '/answers/0' } },
        ],
      },
    },
    { version: 'v0.9.1', createSurface: { surfaceId: 'q1', catalogId: 'basic' } },
  ] as unknown as ChatMessage['a2uiEnvelopes']
  const openState = {
    reply: 'waiting',
    can_stop: true,
    input: 'answer',
    sources: {
      codeminion: { reply: 'waiting', can_stop: true, input: 'answer', status: 'running' },
    },
  }

  beforeEach(() => {
    Object.assign(mockChatsStore.currentChat, {
      assistantData: [{ id: 'cm-1', name: 'Minion', type: AssistantType.CODEMINION }],
    })
  })

  afterEach(() => {
    delete (mockChatsStore.currentChat as { assistantData?: unknown }).assistantData
    mockChatsStore.currentChat.history = []
    conversationStateStore.byChat = {}
  })

  const open = (message: ChatMessage) => {
    mockChatsStore.currentChat.history = [[message]]
    renderMessage(message)
  }

  it('hides the Thinking loader on the entry holding the open question', () => {
    conversationStateStore.byChat = { 'chat-1': openState } as never
    open(createMockMessage({ assistantId: 'cm-1', inProgress: true, a2uiEnvelopes: questionCard }))

    expect(screen.queryByTestId('thinking-loader')).not.toBeInTheDocument()
  })

  it('keeps the Thinking loader while no question is open', () => {
    conversationStateStore.byChat = {
      'chat-1': {
        ...openState,
        input: 'message',
        sources: { codeminion: { ...openState.sources.codeminion, input: 'message' } },
      },
    } as never
    open(createMockMessage({ assistantId: 'cm-1', inProgress: true, a2uiEnvelopes: questionCard }))

    expect(screen.getByTestId('thinking-loader')).toBeInTheDocument()
  })
})
