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

import { GENERATION_CANCELLED_MESSAGE } from '@/constants/chats'
import { isChatActiveWorkflowStatus } from '@/constants/workflows'
import type { ChatRequest } from '@/types/chatGeneration'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import { ThoughtAuthorType } from '@/types/entity/conversation'
import type { MCPAuthGateServer } from '@/types/entity/mcpAuth'

import { finishStreamsAfterEach } from './fixtures/streams'

const mockStream = vi.fn()
const mockPost = vi.fn().mockResolvedValue({})
const mockPut = vi.fn()
const mockDelete = vi.fn()
const mockGetAssistant = vi.fn()
const mockUpdateRecentAssistants = vi.fn()
const mockToasterError = vi.fn()
const mockToasterInfo = vi.fn()

const mockChatsStore = {
  currentChat: null as Conversation | null,
  openedChatsHistory: [] as Conversation[],
  updateChatListItem: vi.fn(),
  updateChat: vi.fn(),
  awaitPendingSave: vi.fn(),
  isModelPickedHere: vi.fn(() => false),
  markModelPickedHere: vi.fn(),
  clearModelPickedHere: vi.fn(),
  getChat: vi.fn(),
  findChat: vi.fn(),
  getConversationName: vi.fn(),
  refreshWorkflowExecutionIds: vi.fn(),
  refreshTurnFiles: vi.fn().mockResolvedValue(undefined),
  stopChatCompletionPoll: vi.fn(),
}

vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: {
    stream: (...args: unknown[]) => mockStream(...args),
    post: (...args: unknown[]) => mockPost(...args) ?? Promise.resolve({} as Response),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    getAssistant: (...args: unknown[]) => mockGetAssistant(...args),
    updateRecentAssistants: (...args: unknown[]) => mockUpdateRecentAssistants(...args),
  },
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: {
    getExecutionStates: vi.fn(),
    updateWorkflowExecutionStateOutput: vi.fn(),
  },
}))

// These tests drive the sign-in window through openSignInWindow; a real watcher would leave a
// polling interval running after each of them.
vi.mock('@/utils/watchSignInWindow', () => ({ watchSignInWindow: () => () => undefined }))

vi.mock('@/utils/helpers', () => ({
  fileToBase64: vi.fn(),
  sleep: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: (...args: unknown[]) => mockToasterError(...args),
    info: (...args: unknown[]) => mockToasterInfo(...args),
  },
}))

const createPromptRow = (overrides: Partial<MCPAuthGateServer> = {}): MCPAuthGateServer => ({
  mcp_config_id: 'mcp-1',
  mcp_config_name: 'GitHub',
  mcp_server_name: 'GitHub',
  auth_config_id: 'auth-1',
  auth_type: 'oauth2',
  as_hostname: 'login.github.com',
  status: 'authentication_required',
  error_context: null,
  initiate_url: '/v1/mcp-auth/oauth2/initiate',
  recoverable_status: 'authentication_required',
  ...overrides,
})

const createHistoryItem = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  role: 'User',
  request: 'Hello',
  requestRaw: 'Hello',
  response: undefined,
  createdAt: '2026-04-30T10:00:00.000Z',
  assistantId: 'assistant-1',
  assistant: {
    id: 'assistant-1',
    name: 'Assistant',
  },
  inProgress: true,
  executionId: null,
  ...overrides,
})

const createFakeSignInWindow = () =>
  ({ closed: false, close: vi.fn(), opener: window, location: { href: '' } } as unknown as Window)

const createChat = (historyItem: ChatMessage): Conversation =>
  ({
    id: 'chat-1',
    name: 'Chat',
    assistantIds: ['assistant-1'],
    assistantData: [],
    history: [[historyItem]],
    initialAssistantId: 'assistant-1',
    isWorkflow: false,
  } as Conversation)

const createRequest = (): ChatRequest =>
  ({
    conversationId: 'chat-1',
    text: 'Hello',
    contentRaw: 'Hello',
    file_names: [],
    history: [],
    historyIndex: 0,
    mcpServerSingleUsage: false,
    workflowExecutionId: null,
    stream: true,
    topK: 10,
    systemPrompt: '',
    backgroundTask: false,
    metadata: null,
    toolsConfig: [],
    outputSchema: null,
  } as ChatRequest)

finishStreamsAfterEach()

describe('chatGenerationStore', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    mockChatsStore.refreshWorkflowExecutionIds.mockReset()
    mockChatsStore.currentChat = null
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.chatAbortControllers = {}
    vi.spyOn(window, 'open').mockImplementation(() => null)
  })

  it('converts MCP auth payload failures into inline prompt rows without generic response text', async () => {
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat

    mockStream.mockRejectedValueOnce({
      error: 'authentication_required',
      servers: [
        {
          mcp_config_id: 'mcp-1',
          mcp_config_name: 'GitHub',
          mcp_server_name: 'GitHub',
          auth_config_id: 'auth-1',
          auth_type: 'oauth2',
          as_hostname: 'login.github.com',
          status: 'authentication_required',
          error_context: 'Connect GitHub to continue.',
          initiate_url: '/v1/mcp-auth/oauth2/initiate',
        },
        {
          mcp_config_id: 'mcp-2',
          mcp_config_name: 'Okta',
          mcp_server_name: 'Okta',
          auth_config_id: 'auth-2',
          auth_type: 'saml',
          as_hostname: 'sso.example.com',
          status: 'session_expired',
          error_context: 'SAML session expired',
          initiate_url: '/v1/mcp-auth/saml/initiate',
        },
      ],
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, createRequest())

    expect(historyItem.response).toBeUndefined()
    expect(historyItem.loginUrl).toBeUndefined()
    expect(historyItem.inProgress).toBe(false)
    expect(historyItem.mcpAuthPromptRows).toEqual([
      expect.objectContaining({
        mcp_config_id: 'mcp-1',
        mcp_server_name: 'GitHub',
        status: 'authentication_required',
        error_context: 'Connect GitHub to continue.',
        recoverable_status: 'authentication_required',
      }),
      expect.objectContaining({
        mcp_config_id: 'mcp-2',
        mcp_server_name: 'Okta',
        status: 'session_expired',
        error_context: 'SAML session expired',
        recoverable_status: 'session_expired',
      }),
    ])
    expect(chat.history).toHaveLength(1)
    expect(chat.history[0][0].request).toBe('Hello')
  })

  it('turns the inline figma discovery failure into a visible prompt row (EPMCDME-14867)', async () => {
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat

    mockStream.mockRejectedValueOnce({
      error: 'authentication_required',
      servers: [
        {
          status: 'discovery_failed',
          mcp_config_id: null,
          mcp_config_name: 'figma',
          mcp_server_name: 'figma',
          error_context:
            'Discovery failed: no_trusted_authorization_server. Add the AS domain to the trust allowlist or configure auth_config manually for this server.',
        },
      ],
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, createRequest())

    expect(historyItem.response).toBeUndefined()
    expect(historyItem.inProgress).toBe(false)
    expect(historyItem.mcpAuthPromptRows).toEqual([
      expect.objectContaining({
        status: 'discovery_failed',
        mcp_config_id: '',
        mcp_config_name: 'figma',
        syntheticKey: 'inline-0',
      }),
    ])
  })

  it('converts a provider connect-required failure into the matching auth prompt', async () => {
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat

    mockStream.mockRejectedValueOnce({
      error: 'jira_auth_required',
      setting_id: 's1',
      integration_name: 'Team Jira',
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, createRequest())

    expect(historyItem.response).toBeUndefined()
    expect(historyItem.jiraAuthPrompt).toEqual({ settingId: 's1', integrationName: 'Team Jira' })
    expect(historyItem.inProgress).toBe(false)
  })

  it('clears any stale auth prompt fields when a new provider gate is applied', async () => {
    // A stale higher-priority prompt must not mask the current one (ChatAiMessage renders by
    // priority mcp -> gitlab -> jira -> confluence).
    const historyItem = createHistoryItem({
      gitlabAuthPrompt: { settingId: 'old', integrationName: 'Old GitLab' },
      mcpAuthPromptRows: [],
    })
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat

    mockStream.mockRejectedValueOnce({
      error: 'jira_auth_required',
      setting_id: 's1',
      integration_name: 'Team Jira',
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, createRequest())

    expect(historyItem.jiraAuthPrompt).toEqual({ settingId: 's1', integrationName: 'Team Jira' })
    expect(historyItem.gitlabAuthPrompt).toBeNull()
    expect(historyItem.confluenceAuthPrompt).toBeNull()
    expect(historyItem.mcpAuthPromptRows).toBeNull()
  })

  it('keeps non-auth failures on the generic error path', async () => {
    const historyItem = createHistoryItem()
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat

    mockStream.mockRejectedValueOnce({
      error: {
        message: 'Generation failed',
        details: 'Tool call crashed',
        help: 'Retry later',
        login_url: '/login',
      },
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore._sendRequest(chat, 0, 0, createRequest())

    expect(historyItem.response).toContain('Generation failed')
    expect(historyItem.loginUrl).toBe('/login')
    expect(historyItem.mcpAuthPromptRows).toBeNull()
    expect(historyItem.inProgress).toBe(false)
  })

  describe('_handleGenerationStreamError', () => {
    it('formats a nested { message, details, help } error', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')

      expect(
        chatGenerationStore._handleGenerationStreamError({
          error: {
            message: 'Generation failed',
            details: 'Tool call crashed',
            help: 'Retry later',
          },
        })
      ).toBe('Oops! Something went wrong \n Generation failed: Tool call crashed \n Retry later')
    })

    it.each([
      ['a bare error code', { error: 'authentication_required' }, 'authentication_required'],
      ['a message without details or help', { message: 'Boom' }, 'Boom'],
      ['an Error instance', new Error('Network error'), 'Network error'],
    ])('never renders "undefined" for %s', async (_label, error, expectedText) => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')

      const text = chatGenerationStore._handleGenerationStreamError(error)

      expect(text).not.toContain('undefined')
      expect(text).toBe(`Oops! Something went wrong \n ${expectedText}`)
    })

    it('falls back to the default message when the payload has no text at all', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')

      expect(chatGenerationStore._handleGenerationStreamError({})).toBe(
        'Oops! Something went wrong'
      )
      expect(chatGenerationStore._handleGenerationStreamError(undefined)).toBe(
        'Oops! Something went wrong'
      )
    })
  })

  it('returns only authenticating conversation prompt auth_config_ids for the current chat', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      assistantIds: ['assistant-1'],
      assistantData: [],
      history: [
        [
          createHistoryItem({
            mcpAuthPromptRows: [
              createPromptRow({
                mcp_config_id: 'mcp-1',
                auth_config_id: 'auth-1',
                status: 'authenticating',
              }),
              createPromptRow({
                mcp_config_id: 'mcp-2',
                auth_config_id: 'auth-2',
                status: 'authentication_required',
              }),
            ],
          }),
        ],
        [
          createHistoryItem({
            mcpAuthPromptRows: [
              createPromptRow({
                mcp_config_id: 'mcp-3',
                auth_config_id: 'auth-3',
                status: 'authenticating',
              }),
              createPromptRow({
                mcp_config_id: 'mcp-4',
                auth_config_id: 'auth-1',
                status: 'authenticating',
              }),
            ],
          }),
        ],
      ],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as Conversation

    const { chatGenerationStore } = await import('@/store/chatGeneration')

    expect(chatGenerationStore.getAuthenticatingPromptIds('chat-1')).toEqual(['auth-1', 'auth-3'])
  })

  it('stores OAuth2 redirect metadata for confirmation without opening the browser', async () => {
    const historyItem = createHistoryItem({
      mcpAuthPromptRows: [
        createPromptRow({
          mcp_config_id: 'mcp-1',
          auth_config_id: 'auth-1',
          status: 'session_expired',
          recoverable_status: 'session_expired',
        }),
        createPromptRow({
          mcp_config_id: 'mcp-2',
          auth_config_id: 'auth-2',
          status: 'authentication_required',
          recoverable_status: 'authentication_required',
        }),
      ],
    })
    const chat = createChat(historyItem)
    mockChatsStore.currentChat = chat
    mockPost.mockResolvedValueOnce({
      json: async () => ({
        auth_url: 'https://idp.example.com/start',
        redirect_uri_hostname: 'localhost:8080',
        localhost_warning: true,
      }),
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore.initiatePromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(mockPost).toHaveBeenCalledWith('v1/mcp-auth/oauth2/initiate', {
      mcp_config_id: 'mcp-1',
    })
    expect(window.open).not.toHaveBeenCalled()
    expect(historyItem.mcpAuthPromptRows).toEqual([
      expect.objectContaining({
        mcp_config_id: 'mcp-1',
        status: 'session_expired',
        recoverable_status: 'session_expired',
        pending_initiate: {
          auth_url: 'https://idp.example.com/start',
          redirect_uri_hostname: 'localhost:8080',
          localhost_warning: true,
        },
      }),
      expect.objectContaining({
        mcp_config_id: 'mcp-2',
        status: 'authentication_required',
      }),
    ])
    expect(chatGenerationStore.getAuthenticatingPromptIds('chat-1')).toEqual([])
  })

  it('fails OAuth2 prompt auth closed when redirect hostname metadata is missing', async () => {
    const historyItem = createHistoryItem({
      mcpAuthPromptRows: [createPromptRow()],
    })
    mockChatsStore.currentChat = createChat(historyItem)
    mockPost.mockResolvedValueOnce({
      json: async () => ({ auth_url: 'https://idp.example.com/start' }),
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore.initiatePromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(window.open).not.toHaveBeenCalled()
    expect(mockToasterError).toHaveBeenCalledWith(
      'Authentication response did not include a redirect URI hostname. Retry authentication.'
    )
    expect(historyItem.mcpAuthPromptRows?.[0]).toEqual(
      expect.objectContaining({
        status: 'authentication_required',
        pending_initiate: null,
        error_context:
          'Authentication response did not include a redirect URI hostname. Retry authentication.',
      })
    )
  })

  it('keeps SAML prompt auth on the immediate-open path', async () => {
    const historyItem = createHistoryItem({
      mcpAuthPromptRows: [
        createPromptRow({
          auth_type: 'saml',
          initiate_url: '/v1/mcp-auth/saml/initiate',
          recoverable_status: 'session_expired',
          status: 'session_expired',
        }),
      ],
    })
    mockChatsStore.currentChat = createChat(historyItem)
    mockPost.mockResolvedValueOnce({
      json: async () => ({ auth_url: 'https://idp.example.com/saml/start' }),
    })
    const signInWindow = createFakeSignInWindow()
    vi.mocked(window.open).mockReturnValue(signInWindow)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore.initiatePromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(window.open).toHaveBeenCalledWith('', '_blank')
    expect(signInWindow.location.href).toBe('https://idp.example.com/saml/start')
    expect(historyItem.mcpAuthPromptRows?.[0]).toEqual(
      expect.objectContaining({
        status: 'authenticating',
        recoverable_status: 'session_expired',
      })
    )
    expect(historyItem.mcpAuthPromptRows?.[0].pending_initiate).toBeNull()
  })

  it('continues pending OAuth2 prompt auth and handles popup blockers without losing metadata', async () => {
    const historyItem = createHistoryItem({
      mcpAuthPromptRows: [
        createPromptRow({
          pending_initiate: {
            auth_url: 'https://idp.example.com/start',
            redirect_uri_hostname: 'api.example.com:9443',
            localhost_warning: false,
          },
        }),
      ],
    })
    mockChatsStore.currentChat = createChat(historyItem)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    await chatGenerationStore.continuePromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(window.open).toHaveBeenCalledWith('', '_blank')
    expect(historyItem.mcpAuthPromptRows?.[0]).toEqual(
      expect.objectContaining({
        status: 'authentication_required',
        pending_initiate: {
          auth_url: 'https://idp.example.com/start',
          redirect_uri_hostname: 'api.example.com:9443',
          localhost_warning: false,
        },
        error_context: 'Browser blocked the sign-in window. Allow popups and try again.',
      })
    )

    const signInWindow = createFakeSignInWindow()
    vi.mocked(window.open).mockReturnValue(signInWindow)
    await chatGenerationStore.continuePromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(signInWindow.location.href).toBe('https://idp.example.com/start')
    expect(historyItem.mcpAuthPromptRows?.[0]).toEqual(
      expect.objectContaining({
        status: 'authenticating',
        pending_initiate: null,
        recoverable_status: 'authentication_required',
        error_context: null,
      })
    )
  })

  it('cancels pending OAuth2 prompt auth without changing the recoverable row status', async () => {
    const historyItem = createHistoryItem({
      mcpAuthPromptRows: [
        createPromptRow({
          status: 'session_expired',
          recoverable_status: 'session_expired',
          pending_initiate: {
            auth_url: 'https://idp.example.com/start',
            redirect_uri_hostname: 'localhost',
            localhost_warning: true,
          },
        }),
      ],
    })
    mockChatsStore.currentChat = createChat(historyItem)

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.cancelPromptAuth('chat-1', 0, 0, 'mcp-1')

    expect(historyItem.mcpAuthPromptRows?.[0]).toEqual(
      expect.objectContaining({
        status: 'session_expired',
        recoverable_status: 'session_expired',
        pending_initiate: null,
      })
    )
  })

  it('marks only the targeted authenticating prompt row as authenticated on callback success', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      assistantIds: ['assistant-1'],
      assistantData: [],
      history: [
        [
          createHistoryItem({
            mcpAuthPromptRows: [
              createPromptRow({
                mcp_config_id: 'mcp-1',
                auth_config_id: 'auth-1',
                status: 'authenticating',
              }),
              createPromptRow({
                mcp_config_id: 'mcp-2',
                auth_config_id: 'auth-2',
                status: 'authentication_required',
              }),
            ],
          }),
        ],
      ],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as Conversation

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.markPromptAuthSuccess('chat-1', 'auth-1')

    expect(mockChatsStore.currentChat?.history[0][0].mcpAuthPromptRows).toEqual([
      expect.objectContaining({
        mcp_config_id: 'mcp-1',
        status: 'authenticated',
        error_context: null,
      }),
      expect.objectContaining({
        mcp_config_id: 'mcp-2',
        status: 'authentication_required',
      }),
    ])
  })

  it('restores only the targeted prompt row to its recoverable status on callback error or timeout', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      assistantIds: ['assistant-1'],
      assistantData: [],
      history: [
        [
          createHistoryItem({
            mcpAuthPromptRows: [
              createPromptRow({
                mcp_config_id: 'mcp-1',
                auth_config_id: 'auth-1',
                status: 'authenticating',
                recoverable_status: 'session_expired',
              }),
              createPromptRow({
                mcp_config_id: 'mcp-2',
                auth_config_id: 'auth-2',
                status: 'authenticating',
                recoverable_status: 'authentication_required',
              }),
            ],
          }),
        ],
      ],
      initialAssistantId: 'assistant-1',
      isWorkflow: false,
    } as Conversation

    const { chatGenerationStore } = await import('@/store/chatGeneration')
    chatGenerationStore.rollbackPromptAuthRow('chat-1', 'auth-1', 'idp_denied')
    chatGenerationStore.rollbackPromptAuthRow(
      'chat-1',
      'auth-2',
      "Authentication didn't complete. Click to try again."
    )

    expect(mockChatsStore.currentChat?.history[0][0].mcpAuthPromptRows).toEqual([
      expect.objectContaining({
        mcp_config_id: 'mcp-1',
        status: 'session_expired',
        error_context: 'idp_denied',
      }),
      expect.objectContaining({
        mcp_config_id: 'mcp-2',
        status: 'authentication_required',
        error_context: "Authentication didn't complete. Click to try again.",
      }),
    ])
  })

  it('merges handoff metadata from later thought updates for the same thought id', async () => {
    const historyItem = createHistoryItem({
      thoughts: [
        {
          id: 'thought-1',
          author_name: 'Subagent',
          author_type: ThoughtAuthorType.Tool,
          message: '',
          in_progress: true,
        },
      ],
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')

    chatGenerationStore._handleThought(historyItem, {
      id: 'thought-1',
      input_text: 'Investigate the failing handoff path',
      output_format: 'markdown',
      in_progress: true,
    })

    chatGenerationStore._handleThought(historyItem, {
      id: 'thought-1',
      message: 'Completed handoff execution.',
      in_progress: false,
    })

    expect(historyItem.thoughts).toEqual([
      expect.objectContaining({
        id: 'thought-1',
        author_name: 'Subagent',
        input_text: 'Investigate the failing handoff path',
        message: 'Completed handoff execution.',
        output_format: 'markdown',
        in_progress: false,
      }),
    ])
  })

  it('merges truncated from a later thought update for the same thought id', async () => {
    const historyItem = createHistoryItem({
      thoughts: [
        {
          id: 'thought-1',
          author_name: 'Subagent',
          author_type: ThoughtAuthorType.Tool,
          message: 'partial',
          in_progress: true,
        },
      ],
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')

    chatGenerationStore._handleThought(historyItem, {
      id: 'thought-1',
      message: ' answer',
      in_progress: false,
      truncated: true,
    })

    expect(historyItem.thoughts).toEqual([
      expect.objectContaining({
        id: 'thought-1',
        message: 'partial answer',
        truncated: true,
      }),
    ])
  })

  it('keeps the existing truncated when a later update omits it', async () => {
    const historyItem = createHistoryItem({
      thoughts: [
        {
          id: 'thought-1',
          author_name: 'Subagent',
          author_type: ThoughtAuthorType.Tool,
          message: 'partial',
          in_progress: true,
          truncated: true,
        },
      ],
    })

    const { chatGenerationStore } = await import('@/store/chatGeneration')

    chatGenerationStore._handleThought(historyItem, {
      id: 'thought-1',
      message: ' more',
      in_progress: false,
    })

    expect(historyItem.thoughts).toEqual([
      expect.objectContaining({
        id: 'thought-1',
        truncated: true,
      }),
    ])
  })

  describe('updateWorkflowChatOutput', () => {
    const setupInterruptedWorkflowChat = async () => {
      const historyItem = createHistoryItem({
        assistantId: 'wf-1',
        executionId: 'exec-1',
        thoughts: [
          {
            id: 't-interrupted',
            message: 'cut',
            in_progress: false,
            interrupted: true,
            truncated: true,
          },
          { id: 't-done', message: 'done', in_progress: false, truncated: true },
        ],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat

      const { workflowExecutionsStore } = await import('@/store/workflowExecutions')
      vi.mocked(workflowExecutionsStore.getExecutionStates).mockResolvedValue([
        { id: 'state-1', status: 'Interrupted' },
      ] as any)

      return { historyItem, workflowExecutionsStore }
    }

    it('clears truncated on interrupted thoughts after the edit is saved', async () => {
      const { historyItem, workflowExecutionsStore } = await setupInterruptedWorkflowChat()
      vi.mocked(workflowExecutionsStore.updateWorkflowExecutionStateOutput).mockResolvedValue({
        success: true,
      } as any)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore.updateWorkflowChatOutput('chat-1', 'edited')

      expect(historyItem.response).toBe('edited')
      expect(historyItem.thoughts?.find((t) => t.id === 't-interrupted')?.truncated).toBe(false)
      expect(historyItem.thoughts?.find((t) => t.id === 't-done')?.truncated).toBe(true)
    })

    it('keeps truncated when saving the edit fails', async () => {
      const { historyItem, workflowExecutionsStore } = await setupInterruptedWorkflowChat()
      vi.mocked(workflowExecutionsStore.updateWorkflowExecutionStateOutput).mockRejectedValue(
        new Error('save failed')
      )
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await expect(
        chatGenerationStore.updateWorkflowChatOutput('chat-1', 'edited')
      ).rejects.toThrow('save failed')

      expect(historyItem.thoughts?.find((t) => t.id === 't-interrupted')?.truncated).toBe(true)
    })
  })

  describe('stopChatGeneration', () => {
    it('calls abort() and shows error toast when a controller is registered for the chat', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const mockAbort = vi.fn()
      chatGenerationStore.chatAbortControllers['chat-1'] = {
        abort: mockAbort,
      } as unknown as AbortController

      chatGenerationStore.stopChatGeneration('chat-1')

      expect(mockAbort).toHaveBeenCalledOnce()
      expect(mockToasterError).toHaveBeenCalledWith(GENERATION_CANCELLED_MESSAGE)
    })

    it('does nothing when no controller is registered and chat is not in progress', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const { chatsStore } = await import('@/store/chats')
      chatsStore.currentChat = null

      chatGenerationStore.stopChatGeneration('chat-unknown')

      expect(mockToasterError).not.toHaveBeenCalled()
    })

    it('posts /stop when the conversation state can stop with nothing in flight here', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const { conversationStateStore } = await import('@/store/conversationState')
      const { chatsStore } = await import('@/store/chats')
      chatsStore.currentChat = null
      conversationStateStore.apply('chat-other-tab', {
        reply: 'running',
        can_stop: true,
        input: 'message',
        sources: {},
      })

      chatGenerationStore.stopChatGeneration('chat-other-tab')

      expect(mockPost).toHaveBeenCalledWith('v1/conversations/chat-other-tab/stop')
      delete conversationStateStore.byChat['chat-other-tab']
    })

    it('does not stop a conversation whose state cannot stop with nothing in flight here', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const { conversationStateStore } = await import('@/store/conversationState')
      const { chatsStore } = await import('@/store/chats')
      chatsStore.currentChat = null
      conversationStateStore.apply('chat-idle', {
        reply: 'idle',
        can_stop: false,
        input: 'message',
        sources: {},
      })

      chatGenerationStore.stopChatGeneration('chat-idle')

      expect(mockPost).not.toHaveBeenCalledWith('v1/conversations/chat-idle/stop')
      delete conversationStateStore.byChat['chat-idle']
    })

    it('freezes in-progress workflow progress on the open chat even without a live stream', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const historyItem = createHistoryItem({
        inProgress: true,
        executionStatus: 'In Progress',
        thoughts: [{ id: 's1', message: 'running', in_progress: true }],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat

      chatGenerationStore.stopChatGeneration('chat-1')

      expect(historyItem.generationStopped).toBe(true)
      expect(historyItem.inProgress).toBe(false)
      expect(historyItem.stream).toBeFalsy()
      expect(historyItem.thoughts).toEqual([])
      expect(mockToasterError).toHaveBeenCalledWith(GENERATION_CANCELLED_MESSAGE)
    })

    it('drops the in-progress workflow step on Stop and keeps completed steps', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const historyItem = createHistoryItem({
        inProgress: true,
        thoughts: [
          { id: 'done', author_name: 'Tick 3 Of 100', message: 'x', in_progress: false },
          { id: 'running', author_name: 'Tick 4 Of 100', message: '', in_progress: true },
        ],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat

      chatGenerationStore.stopChatGeneration('chat-1')

      expect(historyItem.thoughts).toHaveLength(1)
      expect(historyItem.thoughts![0]!.id).toBe('done')
      expect(historyItem.thoughts![0]!.in_progress).toBe(false)
      expect(historyItem.thoughts![0]!.aborted).toBeFalsy()
      expect(historyItem.generationStopped).toBe(true)
      expect(historyItem.inProgress).toBe(false)
    })

    it('does not drop in-progress thoughts on Stop for a non-workflow chat', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const historyItem = createHistoryItem({
        inProgress: true,
        thoughts: [{ id: 'tool', author_name: 'Search', message: 'running', in_progress: true }],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = false
      mockChatsStore.currentChat = chat
      chatGenerationStore.chatAbortControllers['chat-1'] = {
        abort: vi.fn(),
      } as unknown as AbortController

      chatGenerationStore.stopChatGeneration('chat-1')

      expect(historyItem.thoughts).toHaveLength(1)
      expect(historyItem.thoughts![0]!.id).toBe('tool')
      expect(historyItem.generationStopped).toBeFalsy()
    })

    it('aborts in-progress chat after page refresh when no controller is registered', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const { chatsStore } = await import('@/store/chats')

      const inProgressMessage = createHistoryItem()
      inProgressMessage.inProgress = true
      const chat = createChat(inProgressMessage)
      chat.id = 'chat-refresh'
      chat.history = [[inProgressMessage]]
      chatsStore.currentChat = chat

      chatGenerationStore.stopChatGeneration('chat-refresh')

      expect(mockChatsStore.stopChatCompletionPoll).toHaveBeenCalledWith('chat-refresh')
      expect(inProgressMessage.inProgress).toBe(false)
      expect(chat.isInterrupted).toBe(true)
      expect(mockToasterError).toHaveBeenCalledWith(GENERATION_CANCELLED_MESSAGE)
    })

    it('cancels generation and clears inProgress on openedChatsHistory when distinct from currentChat', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const inProgressMsg = createHistoryItem()
      inProgressMsg.inProgress = true
      const openedChat = createChat(inProgressMsg)
      openedChat.id = 'chat-bg-refresh'
      openedChat.history = [[inProgressMsg]]
      mockChatsStore.openedChatsHistory = [openedChat]
      mockChatsStore.currentChat = null

      chatGenerationStore.stopChatGeneration('chat-bg-refresh')

      expect(mockChatsStore.stopChatCompletionPoll).toHaveBeenCalledWith('chat-bg-refresh')
      expect(inProgressMsg.inProgress).toBe(false)
      expect(openedChat.isInterrupted).toBe(true)
      expect(mockToasterError).toHaveBeenCalledWith(GENERATION_CANCELLED_MESSAGE)
    })
  })

  describe('non-workflow abort keeps previous Stop behavior', () => {
    it('keeps aborted non-workflow thoughts and does not mark the turn generationStopped', async () => {
      const historyItem = createHistoryItem({
        thoughts: [{ id: 'tool', author_name: 'Search', message: 'running', in_progress: true }],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = false
      mockChatsStore.currentChat = chat

      const abortError = new Error('The operation was aborted')
      abortError.name = 'AbortError'
      let rejectRead: (error: Error) => void = () => undefined
      const reader = {
        read: vi.fn().mockImplementation(
          () =>
            new Promise((_, reject) => {
              rejectRead = reject
            })
        ),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      chatGenerationStore.chatAbortControllers['chat-1'] = {
        abort: () => rejectRead(abortError),
      } as unknown as AbortController

      const pending = chatGenerationStore._handleStreamResponse(
        reader,
        historyItem,
        chat,
        new Date()
      )
      await Promise.resolve()
      chatGenerationStore.stopChatGeneration('chat-1')
      await pending

      expect(historyItem.thoughts).toHaveLength(1)
      expect(historyItem.thoughts![0]!.id).toBe('tool')
      expect(historyItem.thoughts![0]!.in_progress).toBe(false)
      expect(historyItem.generationStopped).toBeFalsy()
    })
  })

  describe('workflow stop does not rehydrate live progress', () => {
    it('does not refresh workflow progress after the user aborts the stream', async () => {
      const historyItem = createHistoryItem({
        thoughts: [{ id: 's1', message: 'running', in_progress: true }],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockResolvedValue(undefined)

      const abortError = new Error('The operation was aborted')
      abortError.name = 'AbortError'
      const reader = {
        read: vi.fn().mockRejectedValueOnce(abortError),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(reader, historyItem, chat, new Date())

      expect(mockChatsStore.refreshWorkflowExecutionIds).not.toHaveBeenCalled()
      expect(historyItem.inProgress).toBe(false)
      expect(historyItem.thoughts).toEqual([])
    })

    it('does not write /Empty message/ when Stop is pressed on a thought-only workflow turn', async () => {
      const historyItem = createHistoryItem({
        thoughts: [{ id: 's1', message: 'running', in_progress: true }],
      })
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat

      const abortError = new Error('The operation was aborted')
      abortError.name = 'AbortError'
      let rejectRead: (error: Error) => void = () => undefined
      const reader = {
        read: vi.fn().mockImplementation(
          () =>
            new Promise((_, reject) => {
              rejectRead = reject
            })
        ),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      chatGenerationStore.chatAbortControllers['chat-1'] = {
        abort: () => rejectRead(abortError),
      } as unknown as AbortController

      const pending = chatGenerationStore._handleStreamResponse(
        reader,
        historyItem,
        chat,
        new Date()
      )
      await Promise.resolve()
      chatGenerationStore.stopChatGeneration('chat-1')
      await pending

      expect(historyItem.response).not.toBe('/Empty message/')
      expect(historyItem.response).toBeUndefined()
    })

    it('releases a closed unterminated workflow stream and preserves its buffered text', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockResolvedValue(undefined)
      const reader = {
        read: vi
          .fn()
          .mockResolvedValueOnce({
            done: false,
            value: JSON.stringify({ generated_chunk: 'partial', last: false }),
          })
          .mockResolvedValue({ done: true }),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(reader, historyItem, chat, new Date())
      expect(historyItem.stream).toBeNull()
      expect(historyItem.response).toBe('partial')
      expect(historyItem.processingTime).toBeUndefined()
      expect(mockChatsStore.refreshWorkflowExecutionIds).toHaveBeenCalledWith('chat-1')
    })

    const unterminatedReader = () =>
      ({
        read: vi
          .fn()
          .mockResolvedValueOnce({
            done: false,
            value: JSON.stringify({ generated_chunk: 'partial', last: false }),
          })
          .mockResolvedValue({ done: true }),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader)

    it('ends a closed workflow turn and keeps its text when the refresh fails', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockRejectedValue(new Error('network'))
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(
        unterminatedReader(),
        historyItem,
        chat,
        new Date()
      )

      expect(historyItem.inProgress).toBe(false)
      expect(historyItem.stream).toBeNull()
      expect(historyItem.response).toBe('partial')
      expect(consoleError).toHaveBeenCalled()
    })

    it('retries the refresh of a closed workflow turn and leaves the poll to start when it passes', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds
        .mockRejectedValueOnce(new Error('pod restarting'))
        .mockImplementationOnce(async () => {
          historyItem.executionStatus = 'RECOVERING'
        })
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(
        unterminatedReader(),
        historyItem,
        chat,
        new Date()
      )

      expect(mockChatsStore.refreshWorkflowExecutionIds).toHaveBeenCalledTimes(2)
      expect(historyItem.inProgress).toBe(true)
      expect(isChatActiveWorkflowStatus(historyItem.executionStatus)).toBe(true)
    })

    it('ends a closed workflow turn after every refresh attempt failed, keeping its text', async () => {
      vi.mocked((await import('@/utils/helpers')).sleep).mockClear()
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockRejectedValue(new Error('network'))
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(
        unterminatedReader(),
        historyItem,
        chat,
        new Date()
      )

      expect(mockChatsStore.refreshWorkflowExecutionIds).toHaveBeenCalledTimes(5)
      expect(historyItem.inProgress).toBe(false)
      expect(historyItem.response).toBe('partial')
      const { sleep } = await import('@/utils/helpers')
      expect(vi.mocked(sleep).mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 4000, 8000])
    })

    it('stops streamed step cards when the refresh of a closed workflow turn fails', async () => {
      const historyItem = createHistoryItem()
      historyItem.thoughts = [
        { id: 'step-1', message: 'working', in_progress: true, children: [] },
      ] as any
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockRejectedValue(new Error('network'))
      vi.spyOn(console, 'error').mockImplementation(() => undefined)

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(
        unterminatedReader(),
        historyItem,
        chat,
        new Date()
      )

      expect(historyItem.inProgress).toBe(false)
      expect(historyItem.thoughts![0]!.in_progress).toBe(false)
    })

    it('does not refresh workflow progress for a non-workflow unterminated stream', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockRejectedValue(new Error('network'))

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(
        unterminatedReader(),
        historyItem,
        chat,
        new Date()
      )

      expect(mockChatsStore.refreshWorkflowExecutionIds).not.toHaveBeenCalled()
      // A non-workflow send stream that closes without `last` stays a kept entry: the chat's
      // state settles it, not the stream close
      expect(historyItem.inProgress).toBe(true)
    })

    it('still refreshes workflow progress when the stream completes normally', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      chat.isWorkflow = true
      mockChatsStore.currentChat = chat
      mockChatsStore.refreshWorkflowExecutionIds.mockResolvedValue(undefined)

      const reader = {
        read: vi
          .fn()
          .mockResolvedValueOnce({
            done: false,
            value: JSON.stringify({ generated: 'done', generated_chunk: 'done', last: true }),
          })
          .mockResolvedValue({ done: true, value: undefined }),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      await chatGenerationStore._handleStreamResponse(reader, historyItem, chat, new Date())

      expect(mockChatsStore.refreshWorkflowExecutionIds).toHaveBeenCalledWith('chat-1')
    })

    it('prioritizes server-provided time_elapsed over wall-clock delta', async () => {
      const historyItem = createHistoryItem()
      const chat = createChat(historyItem)
      mockChatsStore.currentChat = chat

      const reader = {
        read: vi
          .fn()
          .mockResolvedValueOnce({
            done: false,
            value: JSON.stringify({
              generated: 'done',
              generated_chunk: 'done',
              last: true,
              time_elapsed: 27.01,
            }),
          })
          .mockResolvedValue({ done: true, value: undefined }),
        cancel: vi.fn(),
      } as unknown as ReadableStreamDefaultReader

      const { chatGenerationStore } = await import('@/store/chatGeneration')
      // Pass a synthetic startTime 3 hours in the past (simulating timezone skew)
      const skewedStartTime = new Date(Date.now() - 10800 * 1000)
      await chatGenerationStore._handleStreamResponse(reader, historyItem, chat, skewedStartTime)

      expect(historyItem.processingTime).toBe(27.01)
    })
  })

  describe('updateCurrentChatAssistants', () => {
    it('copies file_attachment_enabled onto assistantData as fileAttachmentEnabled', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const chat = createChat(createHistoryItem())
      chat.assistantIds = []
      chat.assistantData = []
      chat.history = [[createHistoryItem()]]

      chatGenerationStore.updateCurrentChatAssistants(chat, {
        id: 'assistant-2',
        name: 'New Assistant',
        icon_url: '',
        conversation_starters: [],
        context: [],
        tools: [],
        type: 'codemie',
        file_attachment_enabled: false,
      } as any)

      expect(chat.assistantData[0].fileAttachmentEnabled).toBe(false)
    })

    it('copies hide_tool_outputs onto assistantData as hideToolOutputs', async () => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const chat = createChat(createHistoryItem())
      chat.assistantIds = []
      chat.assistantData = []
      chat.history = [[createHistoryItem()]]

      chatGenerationStore.updateCurrentChatAssistants(chat, {
        id: 'assistant-3',
        name: 'Hidden',
        tools: [],
        hide_tool_outputs: true,
      } as any)

      expect(chat.assistantData[0].hideToolOutputs).toBe(true)
    })

    it.each([
      [false, true],
      [true, false],
    ])('refreshes hideToolOutputs on an existing entry (%s -> %s)', async (before, after) => {
      const { chatGenerationStore } = await import('@/store/chatGeneration')
      const chat = createChat(createHistoryItem())
      chat.assistantIds = ['assistant-4']
      chat.assistantData = [{ id: 'assistant-4', name: 'Existing', hideToolOutputs: before }] as any
      chat.history = [[createHistoryItem(), createHistoryItem()]]

      chatGenerationStore.updateCurrentChatAssistants(chat, {
        id: 'assistant-4',
        name: 'Existing',
        tools: [],
        hide_tool_outputs: after,
      } as any)

      expect(chat.assistantData).toHaveLength(1)
      expect(chat.assistantData[0].hideToolOutputs).toBe(after)
    })
  })
})

describe('createChatGeneration contextOverride', () => {
  const items = [
    { id: 'ds-1', name: 'One', context_type: 'code' },
    { id: 'ds-2', name: 'Two', context_type: 'knowledge_base' },
  ]

  const setup = async (datasourceFlagEnabled = true) => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    const chat = createChat(createHistoryItem())
    mockChatsStore.currentChat = chat
    ;(mockChatsStore as any).isNewChat = false
    ;(mockChatsStore as any).chats = []
    mockGetAssistant.mockResolvedValue({ id: 'assistant-1', name: 'Assistant' })
    const { appInfoStore } = await import('@/store/appInfo')
    ;(appInfoStore as any).isConfigFetched = true
    ;(appInfoStore as any).configs = [
      { id: 'features:datasources', settings: { enabled: datasourceFlagEnabled } },
    ]
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const send = vi.spyOn(chatGenerationStore, '_sendRequest').mockResolvedValue(undefined as never)
    return { chatGenerationStore, send }
  }

  it('sends context_override ids when the selection is non-empty', async () => {
    const { chatGenerationStore, send } = await setup()
    await chatGenerationStore.createChatGeneration({
      message: 'hi',
      assistantId: 'assistant-1',
      contextOverride: items,
    })
    expect((send.mock.calls[0][3] as any).context_override).toEqual(['ds-1', 'ds-2'])
  })

  it('omits context_override when the datasource features are disabled', async () => {
    const { chatGenerationStore, send } = await setup(false)
    await chatGenerationStore.createChatGeneration({
      message: 'hi',
      assistantId: 'assistant-1',
      contextOverride: items,
    })
    expect((send.mock.calls[0][3] as any).context_override).toBeUndefined()
  })

  it.each([[null], [[]], [undefined]])('omits context_override for %j', async (value) => {
    const { chatGenerationStore, send } = await setup()
    await chatGenerationStore.createChatGeneration({
      message: 'hi',
      assistantId: 'assistant-1',
      contextOverride: value as any,
    })
    expect((send.mock.calls[0][3] as any).context_override).toBeUndefined()
  })

  it('stores the selection under the new chat id even when the send rejects, and drops the "" key', async () => {
    const { chatGenerationStore, send } = await setup()
    const { userStore } = await import('@/store/user')
    const { chatContextOverrideKey } = await import('@/utils/chatStorageUtils')
    const { default: storage } = await import('@/utils/storage')
    ;(userStore as any).user = { userId: 'u1' }
    const newChat = { ...createChat(createHistoryItem()), id: 'new-chat' } as Conversation
    mockChatsStore.currentChat = { id: '', history: [] } as unknown as Conversation
    ;(mockChatsStore as any).isNewChat = true
    ;(mockChatsStore as any).createChat = vi.fn(async () => {
      mockChatsStore.currentChat = newChat
      ;(mockChatsStore as any).isNewChat = false
    })
    send.mockRejectedValue(new Error('send failed'))

    await expect(
      chatGenerationStore.createChatGeneration({
        message: 'hi',
        assistantId: 'assistant-1',
        contextOverride: items,
      })
    ).rejects.toThrow('send failed')

    expect(storage.put).toHaveBeenCalledWith('u1', chatContextOverrideKey('new-chat'), items)
    expect(storage.remove).toHaveBeenCalledWith('u1', chatContextOverrideKey(''))
  })
})

describe('background jobs history indexing and stop/send latch hooks', () => {
  const setupSend = async (history: ChatMessage[][] = []) => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    const chat = createChat(createHistoryItem())
    chat.id = 'chat-bg-send'
    chat.history = history
    mockChatsStore.currentChat = chat
    ;(mockChatsStore as any).isNewChat = false
    ;(mockChatsStore as any).chats = []
    mockGetAssistant.mockResolvedValue({ id: 'assistant-1', name: 'Assistant' })
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const send = vi.spyOn(chatGenerationStore, '_sendRequest').mockResolvedValue(undefined as never)
    return { chat, chatGenerationStore, send }
  }

  it('computes nextHistoryIndex as 0 when empty and max(group[0]?.historyIndex ?? groupIdx) + 1 otherwise, setting historyItem.historyIndex', async () => {
    const { chat: emptyChat, chatGenerationStore, send: sendEmpty } = await setupSend([])
    await chatGenerationStore.createChatGeneration({
      message: 'first',
      assistantId: 'assistant-1',
    })
    expect((sendEmpty.mock.calls[0][3] as ChatRequest).historyIndex).toBe(0)
    expect(emptyChat.history[0][0].historyIndex).toBe(0)

    const { chat: sparseChat, send: sendSparse } = await setupSend([
      [createHistoryItem({ historyIndex: 0, response: 'a' })],
      [createHistoryItem({ historyIndex: 2, entryKind: 'assistant_only', response: 'b' })],
    ])
    await chatGenerationStore.createChatGeneration({
      message: 'next',
      assistantId: 'assistant-1',
    })
    expect((sendSparse.mock.calls[0][3] as ChatRequest).historyIndex).toBe(3)
    expect(sparseChat.history[2][0].historyIndex).toBe(3)
  })

  it('marks optimistic stop, closes pre-stop refs, and closes nested running background steps on stopChatGeneration', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { conversationPlacement } = await import('@/store/conversationPlacement')
    const { conversationStateStore } = await import('@/store/conversationState')
    const historyItem = createHistoryItem({
      entryKey: { kind: 'assistant', ref: 'entry-stop-1' },
      inProgress: true,
      thoughts: [
        {
          id: 'agent:parent',
          author_name: 'Parent',
          message: '',
          in_progress: true,
          children: [
            {
              id: 'agent:bg:nested',
              author_name: 'Monitor',
              message: 'watching',
              in_progress: true,
              metadata: {
                background_task: {
                  task_id: 'task-nested',
                  kind: 'monitor',
                  state: 'running',
                  exit_code: null,
                },
              },
            },
          ],
        },
      ],
    })
    const chat = createChat(historyItem)
    chat.id = 'chat-stop-bg'
    mockChatsStore.currentChat = chat
    chatGenerationStore.chatAbortControllers[chat.id] = {
      abort: vi.fn(),
    } as unknown as AbortController

    try {
      chatGenerationStore.stopChatGeneration(chat.id)

      expect(conversationStateStore.isStopped(chat.id)).toBe(true)
      expect(conversationPlacement.isClosedPreStop(chat.id, 'assistant:entry-stop-1')).toBe(true)
      const nested = historyItem.thoughts![0].children![0]
      expect(nested.in_progress).toBe(false)
      expect(nested.aborted).toBe(true)
      expect((nested.metadata?.background_task as any)?.state).toBe('stopped')
    } finally {
      conversationStateStore.clearOptimisticStop(chat.id)
      conversationPlacement.clearClosedPreStop(chat.id)
    }
  })

  it('interrupts only the active reply on stopChatGeneration(chatId, "turn") without stopping the session or closing running background steps', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const { conversationPlacement } = await import('@/store/conversationPlacement')
    const { conversationStateStore } = await import('@/store/conversationState')
    const { conversationStreamClient } = await import('@/store/conversationStream')
    const stopSpy = vi.spyOn(conversationStreamClient(), 'stop').mockResolvedValue(undefined)
    const historyItem = createHistoryItem({
      entryKey: { kind: 'assistant', ref: 'entry-turn-stop-1' },
      inProgress: true,
      thoughts: [
        {
          id: 'agent:bg:monitor-1',
          author_name: 'Monitor',
          message: 'watching',
          in_progress: true,
          metadata: {
            background_task: {
              task_id: 'task-monitor-1',
              kind: 'monitor',
              state: 'running',
              exit_code: null,
            },
          },
        },
      ],
    })
    const chat = createChat(historyItem)
    chat.id = 'chat-stop-turn-only'
    mockChatsStore.currentChat = chat
    const abort = vi.fn()
    chatGenerationStore.chatAbortControllers[chat.id] = { abort } as unknown as AbortController

    try {
      chatGenerationStore.stopChatGeneration(chat.id, 'turn')

      expect(abort).toHaveBeenCalledTimes(1)
      expect(historyItem.inProgress).toBe(false)
      expect(stopSpy).toHaveBeenCalledWith(chat.id, 'turn')
      // Session stays alive and running background task stays IN PROGRESS
      expect(conversationStateStore.isStopped(chat.id)).toBe(false)
      expect(conversationPlacement.isClosedPreStop(chat.id, 'assistant:entry-turn-stop-1')).toBe(
        false
      )
      const bg = historyItem.thoughts![0]
      expect(bg.in_progress).toBe(true)
      expect(bg.aborted).toBeUndefined()
      expect((bg.metadata?.background_task as any)?.state).toBe('running')
    } finally {
      stopSpy.mockRestore()
    }
  })

  it('resolves backend historyIndex from the target FE group on retry/edit with sparse historyIndex (CR-007)', async () => {
    const { chatGenerationStore } = await import('@/store/chatGeneration')
    const turnA = createHistoryItem({ historyIndex: 2, inProgress: false, response: 'a' })
    const turnB = createHistoryItem({ historyIndex: 5, inProgress: false, response: 'b' })
    const chat = {
      id: 'chat-sparse-idx',
      history: [[turnA], [turnB]],
      assistantIds: ['assistant-1'],
      assistantData: [{ id: 'assistant-1', name: 'A1', type: 'codemie' }],
      isWorkflow: false,
    } as unknown as Conversation
    mockChatsStore.currentChat = chat
    mockChatsStore.openedChatsHistory = [chat]
    mockGetAssistant.mockResolvedValue({ id: 'assistant-1', name: 'A1', type: 'codemie' })
    const sendSpy = vi
      .spyOn(chatGenerationStore, '_sendRequest')
      .mockResolvedValue(undefined as never)

    try {
      await chatGenerationStore.createChatGeneration({
        message: 'Retry B',
        messageRaw: 'Retry B',
        assistantId: 'assistant-1',
        historyIndex: 1,
      })

      expect(sendSpy).toHaveBeenCalledTimes(1)
      expect((sendSpy.mock.calls[0][3] as ChatRequest).historyIndex).toBe(5)
    } finally {
      sendSpy.mockRestore()
    }
  })
})
