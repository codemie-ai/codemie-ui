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

import { render, screen, waitFor } from '@testing-library/react'
import userEvent, { UserEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ABSENT_VALUE_MARKER } from '@/constants'
import { conversationStateStore } from '@/store/conversationState'
import { Conversation } from '@/types/entity/conversation'

import ChatHeader from '../ChatHeader'

vi.hoisted(() => vi.resetModules())

const mockRouter = {
  push: vi.fn(),
}

const mockChatContext = {
  isConfigVisible: false,
  toggleConfigVisibility: vi.fn(),
  attemptToggleConfigVisibility: vi.fn(),
  openConfigForm: vi.fn(),
}

const { mockAppInfoStore, mockChatsStore } = vi.hoisted(() => {
  return {
    mockAppInfoStore: {
      sidebarExpanded: false,
      configs: [],
      isConfigFetched: true,
    },
    mockChatsStore: {
      currentChat: null as Conversation | null,
      createChat: vi.fn(),
      getMetrics: vi.fn(),
      exportChat: vi.fn(),
      startNewChat: vi.fn().mockResolvedValue(undefined),
      isNewChat: false,
    },
  }
})

const { mockAgentWorkspaceStore } = vi.hoisted(() => ({
  mockAgentWorkspaceStore: {
    workspace: null,
    files: [],
    // The popup lists the view; a non-sandbox view mirrors the files of this test
    get view() {
      return {
        sandboxBacked: false,
        files: this.files.map((file: { path: string }) => ({
          path: file.path,
          syncState: 'synced',
        })),
      }
    },
    selectedFilePath: null,
    selectedFile: null,
    currentConversationId: null,
    isWorkspaceLoading: false,
    isFilesLoading: false,
    isPreviewLoading: false,
    isDownloading: false,
    error: null,
    openForConversation: vi.fn(),
    listFiles: vi.fn(),
    selectFile: vi.fn(),
    downloadSelectedFile: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: vi.fn(() => mockRouter),
}))

vi.mock('@/pages/chat/hooks/useChatContext', () => ({
  useChatContext: vi.fn(() => mockChatContext),
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => {
    if (store === mockAppInfoStore) return mockAppInfoStore
    if (store === mockChatsStore) return mockChatsStore
    if (store === mockAgentWorkspaceStore) return mockAgentWorkspaceStore
    return store
  }),
  subscribe: vi.fn(),
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: mockAppInfoStore,
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/agentWorkspace', () => ({
  agentWorkspaceStore: mockAgentWorkspaceStore,
}))

const mockChat = {
  id: 'chat-123',
  name: 'Test Chat',
  isGroup: false,
  assistantData: [],
  initialAssistantId: 'assistant-abc',
  assistantIds: ['assistant-abc'],
} as unknown as Conversation

const mockNewChat = {
  id: 'chat-new',
  name: 'New Chat',
  isGroup: false,
  assistantData: [],
  initialAssistantId: null,
  assistantIds: [],
} as unknown as Conversation

const mockWorkflowChat = {
  id: 'chat-workflow',
  name: 'Workflow Chat',
  isGroup: false,
  isWorkflow: true,
  assistantData: [],
  initialAssistantId: 'workflow-assistant-id',
  assistantIds: ['workflow-assistant-id'],
} as unknown as Conversation

const mockSingleAssistantChat = {
  id: 'chat-single',
  name: 'Single Assistant Chat',
  isGroup: false,
  assistantData: [
    { id: 'assistant-abc', name: 'Assistant One', iconUrl: 'https://example.com/icon.png' },
  ],
  initialAssistantId: 'assistant-abc',
  assistantIds: ['assistant-abc'],
} as unknown as Conversation

const mockSingleAssistantChatNoIcon = {
  id: 'chat-single-noicon',
  name: 'Single No Icon Chat',
  isGroup: false,
  assistantData: [{ id: 'assistant-xyz', name: 'Single No Icon', iconUrl: undefined }],
  initialAssistantId: 'assistant-xyz',
  assistantIds: ['assistant-xyz'],
} as unknown as Conversation

const mockGroupChat = {
  id: 'chat-456',
  name: 'Group Chat',
  isGroup: true,
  assistantData: [
    { id: 'assistant-1', name: 'Assistant One', iconUrl: 'icon1.png' },
    { id: 'assistant-2', name: 'Assistant Two', iconUrl: 'icon2.png' },
    { id: 'assistant-3', name: 'Assistant Three', iconUrl: 'icon3.png' },
  ],
} as unknown as Conversation

const mockGroupChatWithMany = {
  id: 'chat-789',
  name: 'Group Chat Many',
  isGroup: true,
  assistantData: [
    { id: 'assistant-1', name: 'Assistant One', iconUrl: 'icon1.png' },
    { id: 'assistant-2', name: 'Assistant Two', iconUrl: 'icon2.png' },
    { id: 'assistant-3', name: 'Assistant Three', iconUrl: 'icon3.png' },
    { id: 'assistant-4', name: 'Assistant Four', iconUrl: 'icon4.png' },
    { id: 'assistant-5', name: 'Assistant Five', iconUrl: 'icon5.png' },
  ],
} as unknown as Conversation

const mockCodeMinionChat = {
  id: 'chat-minion',
  name: 'CodeMinion Chat',
  isGroup: false,
  assistantData: [{ id: 'cm-1', name: 'Minion', type: 'codeminion' }],
  initialAssistantId: 'cm-1',
  assistantIds: ['cm-1'],
} as unknown as Conversation

const mockMixedChat = {
  id: 'chat-mixed',
  name: 'Mixed Chat',
  isGroup: true,
  assistantData: [
    { id: 'a-1', name: 'Assistant', type: 'codemie' },
    { id: 'cm-1', name: 'Minion', type: 'codeminion' },
  ],
  initialAssistantId: 'a-1',
  assistantIds: ['a-1', 'cm-1'],
} as unknown as Conversation

const FLAG_ON = [{ id: 'features:codeminions', settings: { enabled: true } }] as never[]
const RUNNING = { reply: 'running', can_stop: true, input: 'message', sources: {} }

describe('ChatHeader', () => {
  afterEach(() => {
    mockAppInfoStore.configs = []
  })

  it('shows no CodeMinion status badge in a plain assistant chat', () => {
    mockChatsStore.currentChat = mockSingleAssistantChat

    render(<ChatHeader />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows neither the badge nor the CodeMinion Stop in a running assistant chat', () => {
    mockChatsStore.currentChat = mockSingleAssistantChat
    conversationStateStore.apply(mockSingleAssistantChat.id, RUNNING)

    render(<ChatHeader />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    delete conversationStateStore.byChat[mockSingleAssistantChat.id]
  })

  it('shows neither the badge nor the Stop in a running CodeMinion chat when the flag is off', () => {
    mockAppInfoStore.configs = []
    mockChatsStore.currentChat = mockCodeMinionChat
    conversationStateStore.apply(mockCodeMinionChat.id, RUNNING)

    render(<ChatHeader />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    delete conversationStateStore.byChat[mockCodeMinionChat.id]
  })

  it('shows the badge and the CodeMinion Stop in a running CodeMinion chat', () => {
    mockAppInfoStore.configs = FLAG_ON
    mockChatsStore.currentChat = mockCodeMinionChat
    conversationStateStore.apply(mockCodeMinionChat.id, RUNNING)

    render(<ChatHeader />)

    expect(screen.getByRole('status')).toHaveTextContent('Working')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    delete conversationStateStore.byChat[mockCodeMinionChat.id]
  })

  it('shows the badge and the CodeMinion Stop in a running chat mixing an assistant and a CodeMinion', () => {
    mockAppInfoStore.configs = FLAG_ON
    mockChatsStore.currentChat = mockMixedChat
    conversationStateStore.apply(mockMixedChat.id, RUNNING)

    render(<ChatHeader />)

    expect(screen.getByRole('status')).toHaveTextContent('Working')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    delete conversationStateStore.byChat[mockMixedChat.id]
  })

  let user: UserEvent

  it('words Clear for the agent session in a chat started with a CodeMinion', async () => {
    mockAppInfoStore.configs = FLAG_ON
    mockChatsStore.currentChat = mockCodeMinionChat
    const clicker = userEvent.setup()

    render(<ChatHeader />)
    await clicker.click(screen.getByRole('button', { name: 'Clear Chat' }))

    expect(screen.getByText(/new agent session/i)).toBeInTheDocument()
  })

  it('words Clear as for a regular chat when the chat started with an assistant and a CodeMinion joined', async () => {
    mockAppInfoStore.configs = FLAG_ON
    mockChatsStore.currentChat = mockMixedChat
    const clicker = userEvent.setup()

    render(<ChatHeader />)
    await clicker.click(screen.getByRole('button', { name: 'Clear Chat' }))

    expect(screen.queryByText(/new agent session/i)).not.toBeInTheDocument()
  })

  beforeEach(() => {
    user = userEvent.setup()
    vi.clearAllMocks()
    mockAppInfoStore.sidebarExpanded = false
    mockChatsStore.currentChat = null
    mockChatContext.isConfigVisible = false
  })

  it('renders without crashing', () => {
    const { container } = render(<ChatHeader />)
    expect(container.firstChild).toBeInTheDocument()
  })

  it('shows New Chat button when sidebar is not expanded', () => {
    mockAppInfoStore.sidebarExpanded = false
    render(<ChatHeader />)
    expect(screen.getByText('New Chat')).toBeInTheDocument()
  })

  it('hides New Chat button when sidebar is expanded', () => {
    mockAppInfoStore.sidebarExpanded = true
    render(<ChatHeader />)
    expect(screen.queryByText('New Chat')).not.toBeInTheDocument()
  })

  it('starts a new chat when New Chat is clicked', async () => {
    render(<ChatHeader />)

    await user.click(screen.getByText('New Chat'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('', '', false)
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith({ name: 'new-chat' })
    })
  })

  it('starts a new chat with initialAssistantId when New Chat with Same Assistant is clicked', async () => {
    const chatWithAssistant = {
      ...mockChat,
      initialAssistantId: 'assistant-abc',
      assistantIds: ['assistant-xyz'],
    }
    mockChatsStore.currentChat = chatWithAssistant as unknown as Conversation
    render(<ChatHeader />)

    await user.click(screen.getByLabelText('New Chat with Same Assistant'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('assistant-abc', '', false)
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith({ name: 'new-chat' })
    })
  })

  it('falls back to first assistantId when initialAssistantId is null', async () => {
    const chatWithoutInitialAssistant = {
      ...mockChat,
      initialAssistantId: null,
      assistantIds: ['assistant-fallback'],
    }
    mockChatsStore.currentChat = chatWithoutInitialAssistant as unknown as Conversation
    render(<ChatHeader />)

    await user.click(screen.getByLabelText('New Chat with Same Assistant'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('assistant-fallback', '', false)
  })

  it('starts new chat in the same folder when current chat has a folder', async () => {
    const chatInFolder = {
      ...mockChat,
      folder: 'my-folder',
    }
    mockChatsStore.currentChat = chatInFolder as unknown as Conversation
    render(<ChatHeader />)

    await user.click(screen.getByLabelText('New Chat with Same Assistant'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('assistant-abc', 'my-folder', false)
  })

  it('starts new chat with empty folder when current chat has no folder', async () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)

    await user.click(screen.getByLabelText('New Chat with Same Assistant'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('assistant-abc', '', false)
  })

  it('hides New Chat with Same Assistant button for newly created chats with no assistants', () => {
    mockChatsStore.currentChat = mockNewChat
    render(<ChatHeader />)
    expect(screen.queryByLabelText('New Chat with Same Assistant')).not.toBeInTheDocument()
  })

  it('starts a new chat with isWorkflow=true for workflow chats', async () => {
    mockChatsStore.currentChat = mockWorkflowChat
    render(<ChatHeader />)

    await user.click(screen.getByLabelText('New Chat with Same Assistant'))

    expect(mockChatsStore.startNewChat).toHaveBeenCalledWith('workflow-assistant-id', '', true)
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith({ name: 'new-chat' })
    })
  })

  const buttonLabels = [
    'New Chat with Same Assistant',
    'Share Chat',
    'Usage details',
    'Browse files',
    'Chat configuration',
  ]
  const exportButtonLabel = 'Export Conversation'

  it('does not show chat actions when currentChat is null', () => {
    mockChatsStore.currentChat = null
    render(<ChatHeader />)

    buttonLabels.forEach((buttonLabel) => {
      expect(screen.queryByLabelText(buttonLabel)).not.toBeInTheDocument()
    })
    expect(screen.queryByLabelText(exportButtonLabel)).not.toBeInTheDocument()
  })

  it('renders data overlay and action buttons when chat exists', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)

    buttonLabels.forEach((buttonLabel) => {
      expect(screen.getByLabelText(buttonLabel)).toBeInTheDocument()
    })
    expect(screen.getByLabelText(exportButtonLabel)).toBeInTheDocument()
  })

  it('renders export conversation button when chat exists', () => {
    mockChatsStore.currentChat = mockChat
    const { container } = render(<ChatHeader />)

    const exportButton = container.querySelector('[data-tooltip-content="Export Conversation"]')
    expect(exportButton).toBeInTheDocument()
  })

  it('renders Configuration button when chat exists', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)
    expect(screen.getByText('Configuration')).toBeInTheDocument()
  })

  it('calls attemptToggleConfigVisibility when Configuration button is clicked', async () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)

    await user.click(screen.getByText('Configuration'))

    expect(mockChatContext.attemptToggleConfigVisibility).toHaveBeenCalled()
  })

  it('does not show assistant avatars for non-group chat', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)
    expect(screen.queryByText('Assistant One')).not.toBeInTheDocument()
  })

  it('renders avatar for single-assistant chat with iconUrl', () => {
    mockChatsStore.currentChat = mockSingleAssistantChat
    render(<ChatHeader />)
    expect(screen.getByLabelText('Assistant One')).toBeInTheDocument()
  })

  it('renders avatar for single-assistant chat without iconUrl', () => {
    mockChatsStore.currentChat = mockSingleAssistantChatNoIcon
    render(<ChatHeader />)
    expect(screen.getByLabelText('Single No Icon')).toBeInTheDocument()
  })

  it('calls handleAvatarClick when single-assistant header avatar is clicked', async () => {
    mockChatsStore.currentChat = mockSingleAssistantChat
    render(<ChatHeader />)
    await user.click(screen.getByLabelText('Assistant One'))
    expect(mockChatContext.attemptToggleConfigVisibility).toHaveBeenCalled()
  })

  it('shows only first 3 assistant avatars', () => {
    mockChatsStore.currentChat = mockGroupChatWithMany
    render(<ChatHeader />)

    const { assistantData } = mockGroupChatWithMany
    expect(screen.getByLabelText(assistantData[0].name)).toBeInTheDocument()
    expect(screen.getByLabelText(assistantData[1].name)).toBeInTheDocument()
    expect(screen.getByLabelText(assistantData[2].name)).toBeInTheDocument()
    expect(screen.queryByLabelText(assistantData[3].name)).not.toBeInTheDocument()
    expect(screen.getByText('...')).toBeInTheDocument()
  })

  it('does not show assistants section when isGroup is true but no assistants', () => {
    mockChatsStore.currentChat = { ...mockGroupChat, assistantData: [] }
    render(<ChatHeader />)
    expect(screen.queryByText('...')).not.toBeInTheDocument()
  })

  it('renders separator between buttons', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatHeader />)
    expect(screen.getByText('|')).toBeInTheDocument()
  })

  describe('Money spent state markers', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = mockChat
    })

    it('renders the settled figure without the dropped "(approx)" hedge when neither flag is set', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        total_money_spent: 1.5,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(await screen.findByText('Money spent:')).toBeInTheDocument()
      expect(screen.getByText('$1.5000')).toBeInTheDocument()
      expect(screen.queryByText(/approx/)).not.toBeInTheDocument()
    })

    it('shows the partial figure of a pending total, marked awaiting final cost', async () => {
      mockAppInfoStore.configs = FLAG_ON
      mockChatsStore.currentChat = mockCodeMinionChat
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        total_money_spent: 0.12,
        money_spent_pending: true,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(await screen.findByText('$0.1200 (awaiting final cost)')).toBeInTheDocument()
      expect(screen.queryByText(/final cost unavailable/)).not.toBeInTheDocument()
    })

    it('withholds the pending amount in an ordinary chat', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        total_money_spent: 0.12,
        money_spent_pending: true,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(
        await screen.findByText(`${ABSENT_VALUE_MARKER} (awaiting final cost)`)
      ).toBeInTheDocument()
      expect(screen.queryByText(/0\.1200/)).not.toBeInTheDocument()
    })

    it('marks a pending total with no figure yet as awaiting final cost', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        total_money_spent: null,
        money_spent_pending: true,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(
        await screen.findByText(`${ABSENT_VALUE_MARKER} (awaiting final cost)`)
      ).toBeInTheDocument()
    })

    it('marks an unavailable figure as final cost unavailable, distinct from pending', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        total_money_spent: 1.5,
        money_spent_unavailable: true,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(
        await screen.findByText(`${ABSENT_VALUE_MARKER} (final cost unavailable)`)
      ).toBeInTheDocument()
      expect(screen.queryByText(/1\.5000/)).not.toBeInTheDocument()
      expect(screen.queryByText(/awaiting final cost/)).not.toBeInTheDocument()
    })
  })
  describe('Tokens saved (Headroom) row', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = mockChat
    })

    it('shows the saved count with its share of the original tokens', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        headroom_tokens_saved: 12345,
        headroom_tokens_original: 32500,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(await screen.findByText('Tokens saved (Headroom):')).toBeInTheDocument()
      expect(screen.getByText('12,345 (38%)')).toBeInTheDocument()
    })

    it('omits the percentage when the original token count is missing', async () => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        headroom_tokens_saved: 12345,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(await screen.findByText('Tokens saved (Headroom):')).toBeInTheDocument()
      expect(screen.getByText('12,345')).toBeInTheDocument()
      expect(screen.queryByText(/%\)/)).not.toBeInTheDocument()
    })

    it.each([
      ['absent', {}],
      ['zero', { headroom_tokens_saved: 0, headroom_tokens_original: 32500 }],
    ])('hides the row when the saved count is %s', async (_label, headroomMetrics) => {
      mockChatsStore.getMetrics.mockResolvedValueOnce({
        total_input_tokens: 10,
        total_output_tokens: 20,
        ...headroomMetrics,
      })
      render(<ChatHeader />)

      await user.click(screen.getByLabelText('Usage details'))

      expect(await screen.findByText('Money spent:')).toBeInTheDocument()
      expect(screen.queryByText('Tokens saved (Headroom):')).not.toBeInTheDocument()
    })
  })
})
