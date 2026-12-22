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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AUTH_CALLBACK_HINT_MESSAGE } from '@/hooks/useAuthCallbackListener'
import type { Conversation } from '@/types/entity/conversation'
import api from '@/utils/api'

import ChatPage from '../ChatPage'
import {
  CHAT_HISTORY_MIN_HEIGHT,
  PREMIUM_TIP_SLOT_MAX_HEIGHT,
} from '../components/ChatPrompt/premiumTipLayout'

vi.hoisted(() => vi.resetModules())

const mockRouter = {
  currentRoute: {
    value: {
      params: { id: 'chat-1' },
    },
  },
}

const mockChatConfiguration = {
  isConfigVisible: false,
  closeConfig: vi.fn(),
  toggleConfigVisibility: vi.fn(),
  attemptToggleConfigVisibility: vi.fn(),
  openConfigForm: vi.fn(),
}

const { mockPremiumTip } = vi.hoisted(() => ({
  mockPremiumTip: { tipIsVisible: false },
}))

vi.mock('@/pages/chat/hooks/usePremiumModelTip', () => ({
  usePremiumModelTip: () => mockPremiumTip,
}))

const { mockChatsStore, mockChatGenerationStore, mockUseAuthCallbackListener } = vi.hoisted(() => ({
  mockChatsStore: {
    currentChat: null as Conversation | null,
    getChat: vi.fn(),
    getModelsForCurrentChat: vi.fn(),
    sendMessage: vi.fn(),
  },
  mockChatGenerationStore: {
    markPromptAuthSuccess: vi.fn(),
    rollbackPromptAuthRow: vi.fn(),
    showPromptAuthHint: vi.fn(),
  },
  mockUseAuthCallbackListener: vi.fn((_options?: any) => ({ authFlows: {} })),
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: vi.fn(() => mockRouter),
}))

vi.mock('@/hooks/useNewIntegrationPopup', () => ({
  useNewIntegrationPopup: vi.fn(() => ({
    showNewIntegration: false,
    selectedCredentialType: null,
    selectedProject: null,
    showNewIntegrationPopup: vi.fn(),
    hideNewIntegrationPopup: vi.fn(),
    onIntegrationSuccess: vi.fn(),
  })),
}))

vi.mock('@/hooks/useAuthCallbackListener', () => ({
  AUTH_CALLBACK_HINT_MESSAGE:
    'Sign-in is taking longer than usual. It can still complete — or click to try again.',
  useAuthCallbackListener: (options?: any) => mockUseAuthCallbackListener(options),
}))

vi.mock('../hooks/useChatConfiguration', () => ({
  useChatConfiguration: vi.fn(() => mockChatConfiguration),
}))

vi.mock('../hooks/useChatNavigation', () => ({
  useChatNavigation: vi.fn(),
}))

vi.mock('../hooks/useChatInitialPrompt', () => ({
  useChatInitialPrompt: vi.fn(),
}))

vi.mock('../hooks/useWorkflowExecutionPoll', () => ({
  useWorkflowExecutionPoll: vi.fn(),
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: mockChatGenerationStore,
}))

const { mockDetach, mockRefreshState } = vi.hoisted(() => ({
  mockDetach: vi.fn(),
  mockRefreshState: vi.fn(),
}))

vi.mock('@/store/conversationEvents', () => ({
  conversationEventsStore: { detach: mockDetach, refreshState: mockRefreshState },
}))

vi.mock('@/components/Layouts/Layout', () => ({
  default: ({ renderHeader, children }: any) => (
    <div>
      <div data-testid="page-header">{renderHeader}</div>
      <div data-testid="page-layout">{children}</div>
    </div>
  ),
}))

vi.mock('../components/ChatSidebar/ChatSidebar', () => ({
  default: () => <div data-testid="chat-sidebar" />,
}))

vi.mock('../components/ChatHeader/ChatHeader', () => ({
  default: () => <div data-testid="chat-header" />,
}))

vi.mock('../components/ChatHistory/ChatHistory', () => ({
  default: () => <div data-testid="chat-history" />,
}))

vi.mock('../components/CodeMinionNotice', () => ({
  default: () => <div data-testid="codeminion-notice" />,
}))

vi.mock('../components/ChatPrompt/ChatPrompt', async () => {
  const { useContext, useEffect, useState } = await import('react')
  const { ChatContext } = await import('../hooks/useChatContext')
  const ChatPromptProbe = ({ externalPrompt }: { externalPrompt?: string }) => {
    const context = useContext(ChatContext)
    const [draft, setDraft] = useState('')
    useEffect(() => {
      if (externalPrompt) setDraft(externalPrompt)
    }, [externalPrompt])
    return (
      <div data-testid="chat-prompt" data-can-attach={String(context?.canAttachFiles)}>
        <textarea aria-label="Prompt" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </div>
    )
  }
  return { default: ChatPromptProbe }
})

vi.mock('../components/ChatPrompt/ChatPremiumModelTipSlot', () => ({
  default: () => <div data-testid="premium-tip-slot" />,
}))

vi.mock('../components/ChatConfiguration/ChatConfiguration', () => ({
  default: () => <div data-testid="chat-configuration" />,
}))

vi.mock('../components/ChatConfiguration/useChatConfigResize', () => ({
  useChatConfigResize: vi.fn((_opts: unknown) => ({
    panelRef: { current: null },
    handleResize: vi.fn(),
  })),
}))

vi.mock('react-resizable-panels', () => ({
  Group: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
  Panel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Separator: ({ className }: { className?: string }) => <div className={className} />,
}))

vi.mock('@/pages/integrations/components/NewIntegrationPopup', () => ({
  default: () => <div data-testid="new-integration-popup" />,
}))

vi.mock('react-resizable-panels', () => ({
  Group: ({ children }: any) => <div data-testid="panel-group">{children}</div>,
  Panel: ({ id, minSize, children }: any) => (
    <div data-testid="panel" data-panel-id={id} data-min-size={minSize}>
      {children}
    </div>
  ),
  Separator: ({ children }: any) => <div data-testid="panel-separator">{children}</div>,
}))

vi.mock('../components/ChatResizableSeparator', () => ({
  default: () => <div data-testid="resizable-separator" />,
}))

vi.mock('../hooks/useChatPromptResize', () => ({
  useChatPromptResize: vi.fn(() => ({
    defaultLayout: undefined,
    debouncedOnLayoutChanged: vi.fn(),
    userId: 'test-user',
  })),
}))

describe('ChatPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat = null
    mockPremiumTip.tipIsVisible = false
    mockRouter.currentRoute.value.params.id = 'chat-1'
  })

  it('stops listening to the events of the chat it leaves', () => {
    const { rerender, unmount } = render(<ChatPage />)
    expect(mockDetach).not.toHaveBeenCalled()

    mockRouter.currentRoute.value.params.id = 'chat-2'
    rerender(<ChatPage />)
    expect(mockDetach).toHaveBeenCalledWith('chat-1')
    expect(mockDetach).not.toHaveBeenCalledWith('chat-2')

    unmount()
    expect(mockDetach).toHaveBeenLastCalledWith('chat-2')
  })

  describe('returning to the tab', () => {
    const setVisibility = (value: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }

    afterEach(() => setVisibility('visible'))

    it('refreshes the state of the current chat once when the tab becomes visible', () => {
      const chat = { id: 'chat-1', history: [], assistantData: [] }
      mockChatsStore.currentChat = chat as never
      render(<ChatPage />)

      setVisibility('hidden')
      expect(mockRefreshState).not.toHaveBeenCalled()

      setVisibility('visible')
      expect(mockRefreshState).toHaveBeenCalledTimes(1)
      expect(mockRefreshState).toHaveBeenCalledWith(chat)
    })

    it('stops listening to visibility once the page is left', () => {
      mockChatsStore.currentChat = { id: 'chat-1', history: [], assistantData: [] } as never
      const { unmount } = render(<ChatPage />)
      unmount()

      setVisibility('visible')
      expect(mockRefreshState).not.toHaveBeenCalled()
    })
  })

  // CR-004: the tip is a non-shrinkable row inside the history panel, so at the
  // panel's own floor the conversation was squeezed toward zero behind it. The
  // floor has to know the tip is there.
  describe('history panel floor', () => {
    const historyPanelMinSize = () =>
      screen.getAllByTestId('panel').find((panel) => panel.dataset.panelId === 'chat-history')!
        .dataset.minSize

    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
        assistantIds: ['assistant-1'],
        assistantData: [],
        initialAssistantId: 'assistant-1',
        isWorkflow: false,
      } as unknown as Conversation
    })

    it('keeps the bare floor while no tip is showing', () => {
      render(<ChatPage />)

      expect(historyPanelMinSize()).toBe(String(CHAT_HISTORY_MIN_HEIGHT))
    })

    it('raises the floor by the tip height while the tip is showing', () => {
      mockPremiumTip.tipIsVisible = true

      render(<ChatPage />)

      expect(historyPanelMinSize()).toBe(
        String(CHAT_HISTORY_MIN_HEIGHT + PREMIUM_TIP_SLOT_MAX_HEIGHT)
      )
    })
  })

  // The whole fix is where this slot sits: outside the history/starters branch,
  // so it survives a brand-new chat. Nesting it back inside the branch — the
  // reported bug — must fail here, in the page, not only in the slot's own test.
  it('mounts the premium tip slot on a chat with no messages', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.queryByTestId('chat-history')).not.toBeInTheDocument()
    expect(screen.getByTestId('premium-tip-slot')).toBeInTheDocument()
  })

  it('a starter click on a new CodeMinion chat fills an editable draft and sends nothing', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [
        {
          id: 'assistant-1',
          name: 'Minion',
          iconUrl: null,
          type: 'codeminion',
          conversationStarters: ['Fix the build'],
        },
      ],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('codeminion-notice')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fix the build' }))

    const prompt = screen.getByRole('textbox', { name: 'Prompt' })
    expect(prompt).toHaveValue('Fix the build')
    fireEvent.change(prompt, { target: { value: 'Fix the build now' } })
    expect(prompt).toHaveValue('Fix the build now')
    expect(mockChatsStore.sendMessage).not.toHaveBeenCalled()
  })

  it('mounts the session notice on every chat: it shows only what a session view holds', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
      assistantData: [{ id: 'assistant-1', name: 'A' }],
    } as unknown as Conversation
    render(<ChatPage />)
    expect(screen.getByTestId('codeminion-notice')).toBeInTheDocument()
  })

  it('mounts the premium tip slot on a chat with history', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('chat-history')).toBeInTheDocument()
    expect(screen.getByTestId('premium-tip-slot')).toBeInTheDocument()
  })

  it('loads the chat and keeps the composer available', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(mockChatsStore.getChat).toHaveBeenCalledWith('chat-1', {
      saveAsRecent: true,
    })
    expect(screen.getByTestId('chat-history')).toBeInTheDocument()
    expect(screen.getByTestId('chat-prompt')).toBeInTheDocument()
  })

  it('tracks authenticating conversation prompt rows for callback listening', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [
        [
          {
            createdAt: '2026-04-29T00:00:00Z',
            mcpAuthPromptRows: [
              {
                mcp_config_id: 'mcp-4',
                mcp_config_name: 'Gitlab',
                mcp_server_name: 'Gitlab',
                auth_config_id: 'auth-4',
                status: 'authenticating',
              },
              {
                mcp_config_id: 'mcp-5',
                mcp_config_name: 'Azure',
                mcp_server_name: 'Azure',
                auth_config_id: 'auth-5',
                status: 'authentication_required',
              },
            ],
          },
        ],
      ],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(mockUseAuthCallbackListener).toHaveBeenCalledWith(
      expect.objectContaining({
        trackedAuthConfigIds: ['auth-4'],
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
        onTimeout: expect.any(Function),
      })
    )
  })

  it('routes conversation prompt callback success to chatGenerationStore', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    const listenerOptions = mockUseAuthCallbackListener.mock.lastCall?.[0]
    listenerOptions.onSuccess('auth-2')

    expect(mockChatGenerationStore.markPromptAuthSuccess).toHaveBeenCalledWith('chat-1', 'auth-2')
  })

  it('routes conversation prompt callback errors and timeouts to chatGenerationStore', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    const listenerOptions = mockUseAuthCallbackListener.mock.lastCall?.[0]
    listenerOptions.onError('auth-2', 'idp_denied')
    listenerOptions.onTimeout('auth-2')

    expect(mockChatGenerationStore.rollbackPromptAuthRow).toHaveBeenCalledWith(
      'chat-1',
      'auth-2',
      'idp_denied'
    )
    expect(mockChatGenerationStore.showPromptAuthHint).toHaveBeenCalledWith(
      'chat-1',
      'auth-2',
      AUTH_CALLBACK_HINT_MESSAGE
    )
  })

  it('keeps the composer available while a conversation prompt auth row is unresolved', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [
        [
          {
            createdAt: '2026-04-29T00:00:00Z',
            mcpAuthPromptRows: [
              {
                mcp_config_id: 'mcp-1',
                mcp_config_name: 'EPAM Presale test 02',
                mcp_server_name: 'EPAM Presale test 02',
                auth_config_id: 'auth-1',
                status: 'session_expired',
              },
            ],
          },
        ],
      ],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('chat-prompt')).toBeInTheDocument()
  })

  it('keeps the composer visible for workflow chats', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['workflow-1'],
      assistantData: [],
      initialAssistantId: 'workflow-1',
      isWorkflow: true,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('chat-history')).toBeInTheDocument()
    expect(screen.getByTestId('chat-prompt')).toBeInTheDocument()
  })

  it('does not fetch assistant details for a workflow chat with unresolved assistant data', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['workflow-1'],
      assistantData: [{ id: 'workflow-1', fileAttachmentEnabled: undefined }],
      initialAssistantId: 'workflow-1',
      isWorkflow: true,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(api.get).not.toHaveBeenCalledWith(
      expect.stringContaining('v1/assistants/id/'),
      expect.anything()
    )
  })

  it('renders the resize separator when chat has history', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-07-16T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('resizable-separator')).toBeInTheDocument()
  })

  it('renders ChatPrompt with separator in empty new chat', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(screen.getByTestId('resizable-separator')).toBeInTheDocument()
    expect(screen.queryByTestId('chat-history')).not.toBeInTheDocument()
    expect(screen.getByTestId('chat-prompt')).toBeInTheDocument()
  })

  it('separator stays visible and chat-history appears after sending the first message', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation

    const { rerender } = render(<ChatPage />)

    expect(screen.getByTestId('resizable-separator')).toBeInTheDocument()
    expect(screen.queryByTestId('chat-history')).not.toBeInTheDocument()

    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-08-06T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as unknown as Conversation
    rerender(<ChatPage />)

    expect(screen.getByTestId('resizable-separator')).toBeInTheDocument()
    expect(screen.getByTestId('chat-history')).toBeInTheDocument()
  })

  describe('attach button of a minion chat', () => {
    const minionChat = (assistantRecord: Record<string, unknown> = {}) =>
      ({
        id: 'chat-1',
        history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
        assistantIds: ['minion-1'],
        assistantData: [
          {
            id: 'minion-1',
            name: 'Minion',
            type: 'codeminion',
            fileAttachmentEnabled: null,
            ...assistantRecord,
          },
        ],
        initialAssistantId: 'minion-1',
      } as unknown as Conversation)

    beforeEach(async () => {
      const { appInfoStore } = await import('@/store/appInfo')
      const { FEATURE_FLAGS } = await import('@/constants/featureFlags')
      const { resetWorkspaceSupport } = await import('@/store/workspaceSupport')
      appInfoStore.configs = [
        { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
      ] as typeof appInfoStore.configs
      resetWorkspaceSupport()
    })

    afterEach(async () => {
      const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
      agentWorkspaceStore.workspace = null
    })

    it('shows the attach button of a new minion chat whose record takes files, before any workspace is loaded', () => {
      mockChatsStore.currentChat = minionChat({ supportsFiles: true })

      render(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')
    })

    it('hides the attach button of a minion chat whose record carries no supports_files', () => {
      mockChatsStore.currentChat = minionChat()

      render(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'false')
    })

    it('reads the chat record and not the open workspace', async () => {
      const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
      const { setChatSupportsFiles } = await import('@/store/workspaceSupport')
      setChatSupportsFiles('chat-1', true)
      agentWorkspaceStore.workspace = {
        id: 'workspace-1',
        conversation_id: 'chat-1',
        user_id: 'user-1',
        status: 'active',
        date: '2026-04-23T10:00:00',
        update_date: '2026-04-23T10:00:00',
        supports_files: false,
      }
      mockChatsStore.currentChat = minionChat()

      render(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')
    })

    it('a newer true record from a workspace lookup wins over an earlier false of the assistant data', async () => {
      const { setChatSupportsFiles } = await import('@/store/workspaceSupport')
      setChatSupportsFiles('chat-1', true)
      mockChatsStore.currentChat = minionChat({ supportsFiles: false })

      render(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')
    })

    it('a false record written after a true one wins over the assistant data', async () => {
      const { setChatSupportsFiles } = await import('@/store/workspaceSupport')
      setChatSupportsFiles('chat-1', true)
      mockChatsStore.currentChat = minionChat({ supportsFiles: true })
      const { rerender } = render(<ChatPage />)
      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')

      setChatSupportsFiles('chat-1', false)
      rerender(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'false')
    })

    it('ignores the workspace of another conversation', async () => {
      const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
      mockChatsStore.currentChat = minionChat({ supportsFiles: true })
      agentWorkspaceStore.workspace = {
        id: 'workspace-9',
        conversation_id: 'chat-9',
        user_id: 'user-1',
        status: 'active',
        date: '2026-04-23T10:00:00',
        update_date: '2026-04-23T10:00:00',
        supports_files: false,
      }

      render(<ChatPage />)

      expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')
    })

    it('takes supports_files from the assistant detail when the record carries none', async () => {
      const { assistantsStore } = await import('@/store/assistants')
      const getAssistant = vi.spyOn(assistantsStore, 'getAssistant').mockResolvedValue({
        id: 'minion-1',
        file_attachment_enabled: null,
        supports_files: true,
      } as never)
      mockChatsStore.currentChat = minionChat()

      render(<ChatPage />)

      await waitFor(() =>
        expect(screen.getByTestId('chat-prompt')).toHaveAttribute('data-can-attach', 'true')
      )
      expect(getAssistant).toHaveBeenCalledWith('minion-1', true, expect.anything())
      getAssistant.mockRestore()
    })
  })

  it('fetches filtered models when page loads with projectId', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [[{ createdAt: '2026-04-29T00:00:00Z' }]],
      assistantIds: ['assistant-1'],
      assistantData: [],
      initialAssistantId: 'assistant-1',
      projectId: 'zoo',
      isWorkflow: false,
    } as unknown as Conversation

    render(<ChatPage />)

    expect(mockChatsStore.getModelsForCurrentChat).toHaveBeenCalled()
  })
})
