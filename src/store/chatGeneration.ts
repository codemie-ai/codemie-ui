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

import { proxy, ref } from 'valtio'

import { A2UI_PROTOCOL_VERSION, CATALOG_ID } from '@/a2ui/config'
import { envelopesContainSurface } from '@/a2ui/envelopes'
import type { A2uiActionEnvelope, A2uiDataModel } from '@/a2ui/types'
import { ROLE_USER } from '@/constants'
import { GENERATION_CANCELLED_MESSAGE } from '@/constants/chats'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { WORKFLOW_STATE_EVENT_INTERRUPTED, WORKFLOW_STATUSES } from '@/constants/workflows'
import {
  ChatRequest,
  HistoryMessage,
  ChatGenerationOptions,
  DynamicToolsConfig,
  TOOL_CALL_DECISION_STATES,
  ToolCallAction,
  ToolCallDecision,
  ToolCallStepSnapshot,
} from '@/types/chatGeneration'
import { Assistant } from '@/types/entity/assistant'
import {
  Conversation,
  ChatMessage,
  ChatListItem,
  StreamChunk,
  MessageStatus,
  Thought,
} from '@/types/entity/conversation'
import {
  MCPAuthGateServer,
  MCPAuthInitiateResponse,
  MCPAuthRecoverableStatus,
} from '@/types/entity/mcpAuth'
import api, { ABORT_ERROR, DEFAULT_ERROR_MESSAGE, StreamOptions } from '@/utils/api'
import { emptyAnswerOptions, isAgentEmptyAnswer, isEmptyAnswerTurn } from '@/utils/chatEmptyAnswer'
import { transformChatHistoryFEtoBE } from '@/utils/chatHelpers'
import {
  ContextOverrideItem,
  DEFAULT_TOOLS_CONFIG,
  saveChatContextOverride,
  saveChatTools,
} from '@/utils/chatStorageUtils'
import { ConfluenceConnectRequired, parseConfluenceConnectRequired } from '@/utils/confluenceAuth'
import { isChatContextualNamingEnabled, isFeatureEnabled } from '@/utils/featureFlags'
import { GitLabConnectRequired, parseGitLabConnectRequired } from '@/utils/gitlabAuth'
import { fileToBase64 } from '@/utils/helpers'
import { JiraConnectRequired, parseJiraConnectRequired } from '@/utils/jiraAuth'
import { isAuthenticatingGateRow, parseMCPAuthRequiredErrorPayload } from '@/utils/mcpAuth'
import {
  getPendingInitiate,
  getRecoverableAuthStatus,
  INVALID_AUTH_URL_MESSAGE,
  MISSING_REDIRECT_HOSTNAME_MESSAGE,
  POPUP_BLOCKED_AUTH_MESSAGE,
  SIGN_IN_WINDOW_CLOSED_MESSAGE,
} from '@/utils/mcpAuthInitiate'
import { OAuthConnectAggregate, parseOAuthConnectRequired } from '@/utils/oauthConnectAggregate'
import { openSignInWindow } from '@/utils/openSignInWindow'
import Stream, { streamChunkToObject } from '@/utils/stream'
import { canDecide, collectWaitingSteps, findThought } from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'
import { watchSignInWindow } from '@/utils/watchSignInWindow'

import { assistantsStore } from './assistants'
import { chatsStore } from './chats'
import { responseReadyStore } from './responseReady'
import { userStore } from './user'
import { workflowExecutionsStore } from './workflowExecutions'
import { workflowsStore } from './workflows'

const isPlainObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Returns printable text for one error field, or null when the field carries nothing to show.
const toErrorText = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (isPlainObject(value) || Array.isArray(value)) return JSON.stringify(value)
  return null
}

const STREAMING_NOTIFICATION = 'Still waiting for response, agent is thinking'
const STREAMING_NOTIFICATION_INTERVAL = 5_000 // 5 seconds
const ASSISTANT_NOT_FOUND =
  'Assistant you are trying to reach is not found. Please mention another one using @mention.'
const WORKFLOW_DELETED = 'This workflow was deleted and can no longer be used.'
const EMPTY_MESSAGE = '/Empty message/'

const MAX_RENAME_POLL_ATTEMPTS = 8
const RENAME_POLL_BASE_DELAY_MS = 500
const RENAME_POLL_MAX_DELAY_MS = 4_000

// Backend renames the chat asynchronously (BackgroundTasks, after the stream
// closes) — tracked here so a chat switch/delete can cancel a pending retry
// instead of it firing against a chat the user has navigated away from.
const renameChatPollTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

interface StreamDrainState {
  cachedValue: string
  response: any
  receivedFinalChunk: boolean
  notificationTimeoutId: NodeJS.Timeout | null
}

interface ChatGenerationStoreType {
  chatAbortControllers: Record<string, AbortController>
  retryingChats: Record<string, boolean>
  /** Stop's in-flight `/abort` request per chat; a resume's abort row waits for it. */
  abortRequests: Record<string, Promise<unknown>>
  /** Local Allow/Deny choices per waiting step id, cleared on send and on Restore (spec rule 3). */
  toolCallChoices: Record<string, ToolCallAction>

  createChatGeneration: (options: ChatGenerationOptions) => Promise<void>

  updateCurrentChatAssistants: (chat: Conversation, assistant: Assistant) => void

  editChatGeneration: (
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    message: string
  ) => Promise<void>
  deleteChatMessage: (chatId: string, historyIndex: number) => Promise<void>
  retryChatTurn: (
    chatId: string,
    historyIndex: number,
    options?: Pick<ChatGenerationOptions, 'skillIds' | 'dynamicToolsConfig'>
  ) => Promise<void>

  stopChatGeneration: (chatId: string) => void
  reconnectChatStream: (chat: Conversation) => Promise<void>
  decideToolCall: (thoughtId: string, action: ToolCallAction) => Promise<void>
  _sendToolCallDecisions: (
    chat: Conversation,
    historyIndex: number,
    messageIndex: number
  ) => Promise<void>
  _settleResume: (
    chat: Conversation,
    historyItem: ChatMessage,
    controller: AbortController,
    undo: ToolCallStepSnapshot[],
    outcome: ResumeOutcome
  ) => Promise<void>
  _refetchAfterResume: (
    chat: Conversation,
    historyItem: ChatMessage,
    controller: AbortController,
    undo: ToolCallStepSnapshot[]
  ) => Promise<void>
  submitA2uiAction: (
    surfaceId: string,
    actionName: string,
    sourceComponentId: string | undefined,
    dataModel: A2uiDataModel | null,
    displayText: string,
    replaceHistoryIndex?: number
  ) => Promise<void>
  resumeWorkflowExecution: (userInput?: string, fileNames?: string[]) => Promise<void>
  abortWorkflowChat: (chatId: string) => Promise<void>
  updateWorkflowChatOutput: (chatId: string, output: string) => Promise<{ message: string } | void>
  getAuthenticatingPromptIds: (chatId: string) => string[]
  initiatePromptAuth: (
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    mcpConfigId: string
  ) => Promise<void>
  continuePromptAuth: (
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    mcpConfigId: string
  ) => Promise<void>
  cancelPromptAuth: (
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    mcpConfigId: string
  ) => void
  markPromptAuthSuccess: (chatId: string, authConfigId: string) => void
  rollbackPromptAuthRow: (chatId: string, authConfigId: string, errorContext: string | null) => void
  showPromptAuthHint: (chatId: string, authConfigId: string, hint: string) => void

  // Private methods
  _getAssistant: (assistantId: string | undefined) => Promise<Assistant>
  _getWorkflowAsAssistant: (
    workflowId: string | undefined,
    chat: Conversation
  ) => Promise<Assistant>
  _createHistoryItem: (
    message: string,
    messageRaw: string,
    assistantId: string,
    fileNames: string[] | null,
    assistant: Assistant
  ) => ChatMessage
  _addMessageToHistory: (
    chat: Conversation,
    historyItem: ChatMessage,
    historyIndex: number | null,
    messageIndex: number | null
  ) => { historyIndex: number; messageIndex: number }
  _updateChatMetadata: (
    chat: Conversation,
    assistant: Assistant
  ) => Partial<ChatListItem> & { id: string }
  _updateChatNameIfNeeded: (
    chat: Conversation,
    message: string,
    historyIndex: number,
    messageIndex: number
  ) => void
  _clearPendingRenameForFirstMessage: (
    chat: Conversation,
    historyIndex: number,
    messageIndex: number
  ) => void
  _pollForRenamedChat: (chatId: string, optimisticName: string, attempt?: number) => void
  _checkRenamedChat: (chatId: string, optimisticName: string, attempt: number) => Promise<void>
  _sendRequest: (
    chat: Conversation,
    historyIndex: number,
    messageIndex: number,
    data: ChatRequest
  ) => Promise<void>
  _handleGenerationStream: (
    historyItem: ChatMessage,
    reader: ReadableStreamDefaultReader,
    isWorkflow: boolean
  ) => Promise<any>
  _processStreamChunk: (
    historyItem: ChatMessage,
    value: string,
    state: StreamDrainState
  ) => Promise<void>
  _handleChunk: (
    historyItem: ChatMessage,
    value: string
  ) => Promise<{ finalChunk: any; incompleteChunk: string | null }>
  _classifyTerminalChunk: (
    chunk: StreamChunk
  ) => { isError: false; errorText: null } | { isError: true; errorText: string }
  _applyTrailingThoughts: (historyItem: ChatMessage, value: string, state: StreamDrainState) => void
  _handleThought: (historyItem: ChatMessage, thought: Partial<Thought>) => void
  _findThought: (thoughts: Thought[], targetId: string) => Thought | null
  _handleGenerationStreamError: (errorObj: any) => string
  _finishThoughts: (historyItem: ChatMessage) => void
  _handleGenerationAbort: (
    historyItem: ChatMessage,
    reader: ReadableStreamDefaultReader,
    isWorkflow: boolean
  ) => any
  _scheduleWaitingNotification: (historyItem: ChatMessage) => NodeJS.Timeout
  _clearWaitingNotification: (historyItem: ChatMessage, timeoutId?: NodeJS.Timeout) => void
  _prepareRequestData: (
    chat: Conversation,
    entityId: string,
    data: ChatRequest
  ) => { endpoint: string; requestData?: any; method?: string }
  _handleRequestError: (
    historyItem: ChatMessage,
    error: any,
    startTime: Date,
    resume?: ResumeErrorContext
  ) => Promise<void>
  _removeOptimisticTurn: (historyItem: ChatMessage) => void
  _dispatchResponse: (
    reader: ReadableStreamDefaultReader | Response,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date
  ) => Promise<void>
  _finalizeUnusableResponse: (historyItem: ChatMessage, startTime: Date) => void
  _handleNonStreamResponse: (
    reader: Response,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date
  ) => Promise<void>
  _refreshTurnFiles: (chat: Conversation, historyItem: ChatMessage) => Promise<boolean>
  _completeCleanTurn: (chat: Conversation, historyItem: ChatMessage) => Promise<void>
  _handleStreamResponse: (
    reader: ReadableStreamDefaultReader,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date
  ) => Promise<void>
}

const getCurrentChatById = (chatId: string): Conversation | null => {
  const { currentChat } = chatsStore

  if (!currentChat || currentChat.id !== chatId) return null

  return currentChat
}

// A sign-in window outlives the chat on screen, so its outcome must reach the chat that opened it:
// the current chat first, then the opened-chats cache, which keeps a chat whose gate is pending.
const getOpenedChatById = (chatId: string): Conversation | null =>
  getCurrentChatById(chatId) ??
  chatsStore.openedChatsHistory.find((chat) => chat.id === chatId) ??
  null

const getPromptRecoverableStatus = (row: MCPAuthGateServer): MCPAuthRecoverableStatus =>
  getRecoverableAuthStatus(row)

const getPromptMessage = (
  chat: Conversation,
  historyIndex: number,
  messageIndex: number
): ChatMessage | null => chat.history[historyIndex]?.[messageIndex] ?? null

const getPromptRows = (message: ChatMessage | null): MCPAuthGateServer[] =>
  message?.mcpAuthPromptRows ?? []

const markThoughtDone = (thought: Thought): void => {
  thought.in_progress = false
  thought.children?.forEach(markThoughtDone)
}

// Mirrors markThoughtDone's recursion into thought.children so nested in-progress thoughts
// (pushed onto a parent's children, not appended at the top level) are found, not missed.
const collectInProgressThoughts = (thoughts: Thought[]): Thought[] =>
  thoughts.flatMap((thought) => [
    ...(thought.in_progress ? [thought] : []),
    ...collectInProgressThoughts(thought.children ?? []),
  ])

// Mark every thought still live when the run failed (parallel sub-agents included) as errored
// so a failed generation stops looking like it is still running. finishThoughts() only clears
// `in_progress`, so this flag survives it. Finished thoughts are never guessed at: the backend
// flags the failing thought itself (error=true on the thought chunk, merged by _handleThought).
const flagThoughtError = (historyItem: ChatMessage, errorText: string): void => {
  collectInProgressThoughts(historyItem.thoughts ?? []).forEach((thought) => {
    thought.error = errorText
  })
}

// Surface a terminal chunk that reports a failed generation. Kept out of _handleChunk so the
// chunk loop stays within its cognitive-complexity budget.
const surfaceTerminalChunkError = (historyItem: ChatMessage, chunk: StreamChunk): void => {
  // The backend's empty-answer failure renders as a failed turn (error plus Retry), like a reload.
  if (isAgentEmptyAnswer(chunk)) {
    historyItem.status = MessageStatus.Error
    return
  }

  const { isError, errorText } = chatGenerationStore._classifyTerminalChunk(chunk)
  if (!isError) return

  toaster.error(errorText)
  flagThoughtError(historyItem, errorText)
}

const dropInProgressThoughts = (historyItem: ChatMessage): void => {
  if (!historyItem.thoughts?.length) return
  historyItem.thoughts = historyItem.thoughts.filter((thought) => !thought.in_progress)
}

const interruptChatHistory = (chat: Conversation | null | undefined): void => {
  if (!chat) return
  chat.history.forEach((group) => {
    group.forEach((msg) => {
      if (msg.inProgress) {
        msg.inProgress = false
      }
    })
  })
  chat.isInterrupted = true
}

const freezeWorkflowProgress = (chat: Conversation): boolean => {
  let froze = false
  for (const group of chat.history) {
    for (const message of group) {
      if (!message.inProgress && !message.stream) continue
      message.generationStopped = true
      message.inProgress = false
      dropInProgressThoughts(message)
      finishThoughts(message)
      froze = true
    }
  }
  return froze
}

// Applies only the thoughts of chunks streamed after the final one
const applyThoughtChunks = (historyItem: ChatMessage, chunks: any[]): void => {
  chunks.forEach((chunk) => {
    if (chunk.thought) chatGenerationStore._handleThought(historyItem, chunk.thought)
  })
}

const finishThoughts = (historyItem: ChatMessage): void => {
  if (!historyItem.thoughts) return

  historyItem.thoughts.forEach((thought, index) => {
    markThoughtDone(thought)
    historyItem.thoughts![index] = thought
  })
}

const ISO_TIMEZONE_OFFSET_REGEX = /[+-]\d{2}(:\d{2})?$/
const MS_PER_SECOND = 1000

export const parseUtcDate = (dateStr?: string): Date => {
  if (!dateStr) return new Date()
  const normalized =
    dateStr.endsWith('Z') || ISO_TIMEZONE_OFFSET_REGEX.test(dateStr) ? dateStr : `${dateStr}Z`
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

const extractServerDuration = (payload: any): number | undefined => {
  const duration = payload?.time_elapsed ?? payload?.timeElapsed
  return typeof duration === 'number' ? duration : undefined
}

const finalizeFailedRequest = (historyItem: ChatMessage, startTime: Date): void => {
  historyItem.inProgress = false
  historyItem.stream = null
  finishThoughts(historyItem)

  const endTime = new Date()
  historyItem.processingTime = (endTime.getTime() - startTime.getTime()) / MS_PER_SECOND
}

// A finished turn with nothing to show is an empty-answer failure (EPMCDME-17345): give it the
// generic error text and the error status so it renders the same live and after reload.
const markEmptyAnswerTurn = (historyItem: ChatMessage, chat: Conversation): boolean => {
  if (!isEmptyAnswerTurn(historyItem, emptyAnswerOptions(chat, historyItem))) return false
  historyItem.response = DEFAULT_ERROR_MESSAGE
  historyItem.status = MessageStatus.Error
  return true
}

// Sign-in window watchers, keyed by auth_config_id. Module-level because a watcher must
// outlive any single store call - and the chat on screen, since the opener is cut and it is the
// only completion channel - yet die with the row it reports on.
const signInWatcherStops = new Map<string, () => void>()

const stopSignInWatcher = (authConfigId: string | null | undefined): void => {
  if (!authConfigId) return

  signInWatcherStops.get(authConfigId)?.()
  signInWatcherStops.delete(authConfigId)
}

const stopWatchersForRows = (historyItem: ChatMessage): void =>
  (historyItem.mcpAuthPromptRows ?? []).forEach((row) => stopSignInWatcher(row.auth_config_id))

const PROMPT_OPEN_FAILURE_MESSAGES = {
  blocked: POPUP_BLOCKED_AUTH_MESSAGE,
  invalid_url: INVALID_AUTH_URL_MESSAGE,
} as const

// Auth prompts (MCP + the three provider connect gates) are mutually exclusive on a message.
// ChatAiMessage renders them by priority (mcp → gitlab → jira → confluence), so a stale
// higher-priority field would mask the current one — clear all of them before setting one.
const clearAuthPrompts = (historyItem: ChatMessage): void => {
  stopWatchersForRows(historyItem)
  historyItem.mcpAuthPromptRows = null
  historyItem.gitlabAuthPrompt = null
  historyItem.jiraAuthPrompt = null
  historyItem.confluenceAuthPrompt = null
}

const applyPromptRows = (
  historyItem: ChatMessage,
  promptRows: MCPAuthGateServer[],
  startTime: Date
): void => {
  historyItem.response = undefined
  clearAuthPrompts(historyItem)
  historyItem.mcpAuthPromptRows = promptRows
  finalizeFailedRequest(historyItem, startTime)
}

const applyGitlabAuthPrompt = (
  historyItem: ChatMessage,
  prompt: GitLabConnectRequired,
  startTime: Date
): void => {
  historyItem.response = undefined
  clearAuthPrompts(historyItem)
  historyItem.gitlabAuthPrompt = prompt
  finalizeFailedRequest(historyItem, startTime)
}

const applyJiraAuthPrompt = (
  historyItem: ChatMessage,
  prompt: JiraConnectRequired,
  startTime: Date
): void => {
  historyItem.response = undefined
  clearAuthPrompts(historyItem)
  historyItem.jiraAuthPrompt = prompt
  finalizeFailedRequest(historyItem, startTime)
}

const applyConfluenceAuthPrompt = (
  historyItem: ChatMessage,
  prompt: ConfluenceConnectRequired,
  startTime: Date
): void => {
  historyItem.response = undefined
  clearAuthPrompts(historyItem)
  historyItem.confluenceAuthPrompt = prompt
  finalizeFailedRequest(historyItem, startTime)
}

// MCP-style aggregate: several per-user OAuth providers can be unconnected at once, so set every
// prompt present in one shot (ChatAiMessage stacks them) instead of one provider at a time.
const applyOAuthConnectPrompts = (
  historyItem: ChatMessage,
  aggregate: OAuthConnectAggregate,
  startTime: Date
): void => {
  historyItem.response = undefined
  clearAuthPrompts(historyItem)
  historyItem.gitlabAuthPrompt = aggregate.gitlab
  historyItem.jiraAuthPrompt = aggregate.jira
  historyItem.confluenceAuthPrompt = aggregate.confluence
  finalizeFailedRequest(historyItem, startTime)
}

const updatePromptRowsAtIndexes = (
  chat: Conversation,
  historyIndex: number,
  messageIndex: number,
  updater: (rows: MCPAuthGateServer[]) => MCPAuthGateServer[] | null
): boolean => {
  const message = getPromptMessage(chat, historyIndex, messageIndex)
  const rows = getPromptRows(message)

  if (!message || !rows.length) return false

  const nextRows = updater(rows)
  if (!nextRows?.length) return false

  message.mcpAuthPromptRows = nextRows
  return true
}

const updatePromptAuthRow = (
  chat: Conversation,
  authConfigId: string,
  isTarget: (row: MCPAuthGateServer) => boolean,
  updater: (row: MCPAuthGateServer) => MCPAuthGateServer
): boolean => {
  if (!authConfigId) return false

  for (let historyIndex = chat.history.length - 1; historyIndex >= 0; historyIndex -= 1) {
    const group = chat.history[historyIndex]

    for (let messageIndex = group.length - 1; messageIndex >= 0; messageIndex -= 1) {
      const message = group[messageIndex]
      const rows = getPromptRows(message)
      const targetIndex = rows.findIndex(
        (row) => row.auth_config_id === authConfigId && isTarget(row)
      )

      if (targetIndex === -1) continue

      message.mcpAuthPromptRows = rows.map((row, index) =>
        index === targetIndex ? updater(row) : row
      )

      return true
    }
  }

  return false
}

// A late callback may arrive after the hint expiry rolled the row back, so both the
// success and the rollback path accept any row for this id that is not already
// authenticated - a completed sign-in is the one state neither may clobber. Rollback
// matches the sibling consumer, useMCPAuthPrompt, which applies the same callback.
const isLateCallbackTarget = (row: MCPAuthGateServer): boolean => row.status !== 'authenticated'

const getAuthenticatingPromptIdsFromChat = (chat: Conversation): string[] => {
  const authConfigIds = new Set<string>()

  chat.history.forEach((group) => {
    group.forEach((message) => {
      getPromptRows(message).forEach((row) => {
        if (isAuthenticatingGateRow(row)) {
          authConfigIds.add(row.auth_config_id as string)
        }
      })
    })
  })

  return [...authConfigIds]
}

const rollbackPromptRow = (
  chat: Conversation,
  authConfigId: string,
  errorContext: string | null
): void => {
  updatePromptAuthRow(chat, authConfigId, isLateCallbackTarget, (row) => ({
    ...row,
    status: getPromptRecoverableStatus(row),
    error_context: errorContext,
  }))
}

const markPromptSignInWindowClosed = (chat: Conversation, authConfigId: string): void => {
  stopSignInWatcher(authConfigId)
  updatePromptAuthRow(chat, authConfigId, isLateCallbackTarget, (row) => ({
    ...row,
    status: getPromptRecoverableStatus(row),
    error_context: SIGN_IN_WINDOW_CLOSED_MESSAGE,
    sign_in_window_closed: true,
  }))
}

interface PromptRowPosition {
  historyIndex: number
  messageIndex: number
}

// The window must open synchronously inside the user gesture and never inside a row mapper,
// which is required to stay pure.
const openPromptSignIn = (
  chat: Conversation,
  { historyIndex, messageIndex }: PromptRowPosition,
  row: MCPAuthGateServer,
  authUrl: string
): void => {
  const authConfigId = row.auth_config_id
  stopSignInWatcher(authConfigId)

  const result = openSignInWindow(authUrl)

  if (result.status !== 'opened') {
    updatePromptRowsAtIndexes(chat, historyIndex, messageIndex, (rows) =>
      rows.map((item) =>
        item.mcp_config_id === row.mcp_config_id
          ? {
              ...item,
              // A malformed url fails identically on retry, so it must not keep the confirmation.
              pending_initiate: result.status === 'invalid_url' ? null : item.pending_initiate,
              error_context: PROMPT_OPEN_FAILURE_MESSAGES[result.status],
              recoverable_status: getPromptRecoverableStatus(item),
            }
          : item
      )
    )
    return
  }

  if (authConfigId) {
    signInWatcherStops.set(
      authConfigId,
      watchSignInWindow({
        window: result.window,
        mcpConfigId: row.mcp_config_id,
        onAuthenticated: () => chatGenerationStore.markPromptAuthSuccess(chat.id, authConfigId),
        onClosedEarly: () => {
          const openedChat = getOpenedChatById(chat.id)
          if (openedChat && !openedChat.isWorkflow) {
            markPromptSignInWindowClosed(openedChat, authConfigId)
          }
        },
      })
    )
  }

  updatePromptRowsAtIndexes(chat, historyIndex, messageIndex, (rows) =>
    rows.map((item) =>
      item.mcp_config_id === row.mcp_config_id
        ? {
            ...item,
            status: 'authenticating',
            pending_initiate: null,
            error_context: null,
            sign_in_window_closed: false,
            recoverable_status: getPromptRecoverableStatus(item),
          }
        : item
    )
  )
}

const buildPendingChatUpdates = (
  llmModel: Conversation['llmModel'],
  toolCallPolicy: Conversation['toolCallPolicy']
): Partial<Conversation> => {
  const updates: Partial<Conversation> = {}
  if (llmModel) updates.llmModel = llmModel
  if (toolCallPolicy) updates.toolCallPolicy = toolCallPolicy
  return updates
}

// Tool-call resume error policy before the response headers (spec rule 9). Rows are matched by
// status and the backend's exact message (codemie tool_call_resume.py:62-68). Unlisted 4xx restore
// the batch; 5xx and errors without a status refetch the conversation. After the 200 headers the
// resume path has ended and ordinary stream handling applies.
export const RESUME_FALLBACK_ERROR_MESSAGE =
  'The tool call decision could not be applied. Please reload the conversation.'
export const RESUME_REFETCH_FAILED_MESSAGE =
  'Failed to reload the conversation. Please choose Allow or Deny again.'

export type ResumeErrorAction = 'refetch' | 'restore'

export const RESUME_ERROR_ACTIONS: {
  status: number
  message: string
  action: ResumeErrorAction
}[] = [
  {
    status: 404,
    message: 'No pending tool call found for this conversation.',
    action: 'refetch',
  },
  {
    status: 409,
    message:
      'The decisions do not match the tool calls waiting for a decision. Please reload the conversation.',
    action: 'refetch',
  },
  {
    status: 409,
    message: 'This tool call is waiting for another assistant of the conversation.',
    action: 'restore',
  },
]

export type ResumeOutcome = { kind: 'error'; error: any } | { kind: 'gate' }

// A non-JSON error body (SyntaxError) counts as "no status": its status says nothing reliable.
const getResumeErrorStatus = (error: any): number | undefined =>
  !(error instanceof SyntaxError) && typeof error?.status === 'number' ? error.status : undefined

export const matchResumeErrorAction = (error: any): ResumeErrorAction => {
  const status = getResumeErrorStatus(error)
  if (status === undefined || status >= 500) return 'refetch'
  const message = error?.error?.message
  const row = RESUME_ERROR_ACTIONS.find((r) => r.status === status && r.message === message)
  return row?.action ?? 'restore'
}

// The backend message for a 4xx; the fallback for 5xx, no status or no message.
const getResumeErrorToast = (error: any): string => {
  const status = getResumeErrorStatus(error)
  const message = error?.error?.message
  if (status === undefined || status >= 500 || typeof message !== 'string' || !message) {
    return RESUME_FALLBACK_ERROR_MESSAGE
  }
  return message
}

// Toast text (none for Stop or a gate, which show their own UI) and the action per outcome.
const resolveResumeOutcome = (
  outcome: ResumeOutcome
): { toast: string | null; action: ResumeErrorAction } => {
  if (outcome.kind === 'gate') return { toast: null, action: 'restore' }
  // An abort before the headers (Stop) arrives here as an AbortError: Stop already toasted.
  if (isAbortOutcome(outcome)) return { toast: null, action: 'refetch' }
  return {
    toast: getResumeErrorToast(outcome.error),
    action: matchResumeErrorAction(outcome.error),
  }
}

// Extra api.stream arguments: a resume turns off the generic "Failed to generate answer" toast.
const resumeStreamArgs = (resume: ChatRequest['resume']): [StreamOptions] | [] =>
  resume ? [{ errorToast: false }] : []

const toResumeErrorContext = (
  resume: ChatRequest['resume'],
  chat: Conversation,
  controller: AbortController
): ResumeErrorContext | undefined => (resume ? { chat, controller, undo: resume.undo } : undefined)

type ResumeErrorContext = {
  chat: Conversation
  controller: AbortController
  undo: ToolCallStepSnapshot[]
}

// The auth-gate chain: applies today's gate UI when the error is a gate payload.
const applyAuthGate = (historyItem: ChatMessage, error: any, startTime: Date): boolean => {
  const promptRows = parseMCPAuthRequiredErrorPayload(error)

  // MCP auth throws { error: 'authentication_required', servers: [...] }.
  // Bypass _handleGenerationStreamError(), which expects message/details/help fields.
  if (promptRows?.length) {
    applyPromptRows(historyItem, promptRows, startTime)
    return true
  }

  // Aggregate OAuth gate throws { error: 'oauth_connect_required', providers: [...] } — one or
  // more of GitLab/Jira/Confluence at once. Handle before the single-provider cases below.
  const oauthAggregate = parseOAuthConnectRequired(error)
  if (oauthAggregate) {
    applyOAuthConnectPrompts(historyItem, oauthAggregate, startTime)
    return true
  }

  // GitLab connect-required throws { error: 'gitlab_auth_required', setting_id, integration_name }.
  const gitlabPrompt = parseGitLabConnectRequired(error)
  if (gitlabPrompt) {
    applyGitlabAuthPrompt(historyItem, gitlabPrompt, startTime)
    return true
  }

  // Jira connect-required throws { error: 'jira_auth_required', setting_id, integration_name }.
  const jiraPrompt = parseJiraConnectRequired(error)
  if (jiraPrompt) {
    applyJiraAuthPrompt(historyItem, jiraPrompt, startTime)
    return true
  }

  // Confluence connect-required throws { error: 'confluence_auth_required', setting_id, integration_name }.
  const confluencePrompt = parseConfluenceConnectRequired(error)
  if (confluencePrompt) {
    applyConfluenceAuthPrompt(historyItem, confluencePrompt, startTime)
    return true
  }
  return false
}

// Stop before the response headers, including during the pending-Stop wait.
const isAbortOutcome = (outcome: ResumeOutcome): boolean =>
  outcome.kind === 'error' && outcome.error?.name === ABORT_ERROR

// Restore (spec rule 9): undo the on-send change on every step of the batch, clear the entry's
// in-progress mark and every local choice, so each waiting step shows its buttons again.
const restoreResumeSteps = (historyItem: ChatMessage, undo: ToolCallStepSnapshot[]): void => {
  undo.forEach(({ thought_id, ...fields }) => {
    const step = findThought(historyItem.thoughts, thought_id)
    if (step) Object.assign(step, fields)
  })
  historyItem.inProgress = false
  chatGenerationStore.toolCallChoices = {}
}

// A new chat's tools and datasource selection are stored under its fresh id whatever the send
// outcome, and the pending "" slot is released so it cannot leak onto the next placeholder chat.
const persistNewChatSettings = (
  chatId: string,
  dynamicToolsConfig: DynamicToolsConfig | undefined,
  contextOverride: ContextOverrideItem[] | null | undefined
): void => {
  const userId = userStore.user?.userId
  if (!userId) return
  saveChatTools(userId, chatId, dynamicToolsConfig ?? DEFAULT_TOOLS_CONFIG)
  saveChatContextOverride(chatId, userId, contextOverride ?? null)
  saveChatContextOverride('', userId, null)
}

export const chatGenerationStore = proxy<ChatGenerationStoreType>({
  chatAbortControllers: {},
  retryingChats: {},
  abortRequests: {},
  toolCallChoices: {},

  async createChatGeneration(options: ChatGenerationOptions): Promise<void> {
    const {
      message,
      messageRaw = message,
      assistantId,
      files = [],
      skillIds,
      contextOverride,
      dynamicToolsConfig,
      a2uiAction,
      a2uiDataModel,
    } = options
    const fileNames = files?.length ? files : null
    let { historyIndex = null, messageIndex = null } = options

    const chat = chatsStore.currentChat
    if (!chat) {
      toaster.error('No chat available')
      throw new Error('No current chat')
    }

    if (chatsStore.isNewChat) {
      const pendingLlmModel = chat.llmModel
      const pendingToolCallPolicy = chat.toolCallPolicy
      await chatsStore.createChat()
      const newId = chatsStore.currentChat!.id
      persistNewChatSettings(newId, dynamicToolsConfig, contextOverride)
      const pendingUpdates = buildPendingChatUpdates(pendingLlmModel, pendingToolCallPolicy)
      if (Object.keys(pendingUpdates).length) {
        await chatsStore.updateChat(newId, pendingUpdates)
      }
      await chatGenerationStore.createChatGeneration(options)
      return
    }

    // Validate workflow availability before creating a history item; assistant data comes from chat.
    const assistant = chat.isWorkflow
      ? await chatGenerationStore._getWorkflowAsAssistant(assistantId, chat)
      : await chatGenerationStore._getAssistant(assistantId)

    const history = transformChatHistoryFEtoBE(chat, historyIndex)
    const nextHistoryIndex = history.length ? history.length / 2 : 0

    // The datasource control is shown only when one of these flags is on; a stored selection must not
    // keep applying once they are all disabled.
    const isDatasourceSelectionEnabled = [
      FEATURE_FLAGS.KNOWLEDGE_BASES,
      FEATURE_FLAGS.DATASOURCES,
      FEATURE_FLAGS.CODE_INDEXING,
    ].some((flag) => isFeatureEnabled(flag))
    const contextOverrideIds = isDatasourceSelectionEnabled
      ? contextOverride?.map((item) => item.id)
      : undefined

    const data: ChatRequest = {
      conversationId: chat.id,
      text: message,
      contentRaw: messageRaw,
      file_names: fileNames ?? [],
      llmModel: chat.llmModel ?? null,
      history: history as HistoryMessage[],
      historyIndex: Number.isInteger(historyIndex) ? historyIndex : nextHistoryIndex,
      mcpServerSingleUsage: false,
      workflowExecutionId: null,
      stream: true,
      topK: 10,
      systemPrompt: '',
      backgroundTask: false,
      metadata: null,
      toolsConfig: [],
      outputSchema: null,
      skill_ids: skillIds?.length ? skillIds : undefined,
      context_override: contextOverrideIds?.length ? contextOverrideIds : undefined,
      enable_web_search: dynamicToolsConfig?.enableWebSearch ?? undefined,
      enable_code_interpreter: dynamicToolsConfig?.enableCodeInterpreter ?? undefined,
      ...(a2uiAction ? { a2uiAction, a2uiDataModel: a2uiDataModel ?? null } : {}),
    }

    const historyItem = chatGenerationStore._createHistoryItem(
      message,
      messageRaw,
      assistantId!,
      fileNames,
      assistant
    )
    if (a2uiAction) {
      historyItem.a2uiAction = a2uiAction
      historyItem.a2uiDataModel = a2uiDataModel ?? null
    }

    const indexes = chatGenerationStore._addMessageToHistory(
      chat,
      historyItem,
      historyIndex,
      messageIndex
    )
    historyIndex = indexes.historyIndex
    messageIndex = indexes.messageIndex

    const chatListItemUpdate = chatGenerationStore._updateChatMetadata(chat, assistant)
    chatGenerationStore._updateChatNameIfNeeded(chat, message, historyIndex, messageIndex)

    await chatGenerationStore._sendRequest(chat, historyIndex, messageIndex, data)

    // Apply avatar/group update only after a real response is received.
    // Skipped for MCP auth gates (mcpAuthPromptRows set) and failed non-stream requests
    // (response stays undefined) so that a failed exchange doesn't leave stale avatars.
    if (historyItem.response !== undefined && !historyItem.mcpAuthPromptRows?.length) {
      chatsStore.updateChatListItem({
        ...chatListItemUpdate,
        updateDate: new Date().toISOString(),
      })
    }
  },

  async _getAssistant(assistantId: string | undefined): Promise<Assistant> {
    if (!assistantId) {
      toaster.error(ASSISTANT_NOT_FOUND)
      return Promise.reject(new Error('No assistant ID provided'))
    }

    try {
      return await assistantsStore.getAssistant(assistantId, true)
    } catch (e) {
      toaster.error(ASSISTANT_NOT_FOUND)
      return Promise.reject(e)
    }
  },

  async _getWorkflowAsAssistant(
    workflowId: string | undefined,
    chat: Conversation
  ): Promise<Assistant> {
    if (!workflowId) {
      toaster.error(WORKFLOW_DELETED)
      return Promise.reject(new Error('No workflow ID provided'))
    }

    try {
      await workflowsStore.getWorkflow(workflowId, true)
    } catch (error) {
      toaster.error(WORKFLOW_DELETED)
      throw error
    }

    // Use existing assistant data from chat (populated by backend)
    const assistantData = chat.assistantData?.[0]
    if (assistantData) {
      return {
        id: assistantData.id,
        name: assistantData.name,
        icon_url: assistantData.iconUrl,
        context: assistantData.context?.map((name) => ({ name })) ?? [],
        tools: assistantData.tools?.map((name) => ({ name })) ?? [],
      } as Assistant
    }

    // Fallback: create minimal assistant object
    return {
      id: workflowId,
      name: 'Workflow',
      icon_url: '',
      context: [],
      tools: [],
    } as unknown as Assistant
  },

  _createHistoryItem(
    message: string,
    messageRaw: string,
    assistantId: string,
    fileNames: string[] | null,
    assistant: Assistant
  ): ChatMessage {
    return {
      role: ROLE_USER,
      request: message,
      requestRaw: messageRaw,
      createdAt: new Date().toISOString(),
      inProgress: true,
      assistantId,
      executionId: null,
      ...(fileNames ? { fileNames } : {}),
      assistant: {
        id: assistant.id,
        name: assistant.name,
        iconUrl: assistant.icon_url,
        context: (assistant.context ?? []).map((context) => context.name),
        tools: (assistant.tools ?? []).map((tool) => tool.name),
      },
    }
  },

  _addMessageToHistory(
    chat: Conversation,
    historyItem: ChatMessage,
    historyIndex: number | null,
    messageIndex: number | null
  ): { historyIndex: number; messageIndex: number } {
    const isNewMessage = historyIndex === null && messageIndex === null
    const isEditingMessage = messageIndex === null && historyIndex !== null

    if (isNewMessage) {
      chat.history.push([historyItem])
      return {
        historyIndex: chat.history.length - 1,
        messageIndex: 0,
      }
    }

    if (isEditingMessage) {
      chat.history[historyIndex!].push(historyItem)
      return {
        historyIndex: historyIndex!,
        messageIndex: chat.history[historyIndex!].length - 1,
      }
    }

    return { historyIndex: historyIndex!, messageIndex: messageIndex! }
  },

  _updateChatMetadata(
    chat: Conversation,
    assistant: Assistant
  ): Partial<ChatListItem> & { id: string } {
    if (!chat.isWorkflow) {
      assistantsStore.updateRecentAssistants(assistant)
    }
    // Capture names before updateCurrentChatAssistants may reset assistantData (history.length===1)
    const assistantNameMap = new Map<string, string>([
      ...(chat.assistantData ?? []).map((a): [string, string] => [a.id, a.name]),
      [assistant.id, assistant.name],
    ])
    chatGenerationStore.updateCurrentChatAssistants(chat, assistant)
    const existingListItem = chatsStore.chats.find((c) => c.id === chat.id)
    const mergedAssistantIds = [
      ...new Set([...(existingListItem?.assistantIds ?? []), ...(chat.assistantIds ?? [])]),
    ]
    const mergedAssistantNames = mergedAssistantIds.map((id) => assistantNameMap.get(id) ?? '')
    return {
      assistantIds: mergedAssistantIds,
      assistantNames: mergedAssistantNames,
      id: chat.id,
      initialAssistantId: chat.initialAssistantId ?? '',
      isGroup: mergedAssistantIds.length > 1,
    }
  },

  _updateChatNameIfNeeded(
    chat: Conversation,
    message: string,
    historyIndex: number,
    messageIndex: number
  ): void {
    const isFirstMessage = historyIndex === 0 && messageIndex === 0
    const hasDefaultName = !chat.name || chat.name.trim() === '' || chat.name === 'New chat'

    if (isFirstMessage && hasDefaultName) {
      const newName = message.length > 50 ? message.substring(0, 50) + '...' : message
      chatsStore.updateChat(chat.id, { name: newName })
      // Mask the raw truncated name behind the assistant-name placeholder for
      // the whole generation + rename-poll window, not just the poll part —
      // otherwise it flashes the raw prompt text while the LLM is still
      // streaming, before _pollForRenamedChat ever gets a chance to run.
      // Only relevant when the backend's LLM rename can actually happen —
      // with CHAT_CONTEXTUAL_NAMING_ENABLED off, the truncated name here is
      // already final, so masking it would just hide a correct name behind
      // the placeholder indefinitely.
      if (!chat.isWorkflow && isChatContextualNamingEnabled()) {
        chatsStore.updateChatListItem({ id: chat.id, pendingRename: true })
      }
    }
  },

  // Counterpart to the pendingRename: true set above — for use on paths that
  // abort before _handleStreamResponse's poll kickoff would ever clear it
  // (e.g. the initial request itself failing).
  _clearPendingRenameForFirstMessage(
    chat: Conversation,
    historyIndex: number,
    messageIndex: number
  ): void {
    const isFirstMessage = historyIndex === 0 && messageIndex === 0
    if (isFirstMessage && !chat.isWorkflow) {
      chatsStore.updateChatListItem({ id: chat.id, pendingRename: false })
    }
  },

  _pollForRenamedChat(chatId: string, optimisticName: string, attempt = 0): void {
    const existingTimeoutId = renameChatPollTimeouts.get(chatId)
    if (existingTimeoutId) clearTimeout(existingTimeoutId)

    const delay = Math.min(RENAME_POLL_BASE_DELAY_MS * 1.5 ** attempt, RENAME_POLL_MAX_DELAY_MS)

    const timeoutId = setTimeout(() => {
      renameChatPollTimeouts.delete(chatId)
      chatGenerationStore._checkRenamedChat(chatId, optimisticName, attempt).catch(console.error)
    }, delay)

    renameChatPollTimeouts.set(chatId, timeoutId)
  },

  async _checkRenamedChat(chatId: string, optimisticName: string, attempt: number): Promise<void> {
    // Every exit below either retries or drops the placeholder mask — never both.
    const clearPendingRename = (name?: string) =>
      chatsStore.updateChatListItem({ id: chatId, pendingRename: false, ...(name ? { name } : {}) })

    const listItem = chatsStore.findChat(chatId)
    // Chat was deleted, or something else (manual rename, list refresh)
    // already moved it off the optimistic name — don't fight it. If it's a
    // manual rename, drop the placeholder mask so it's visible immediately.
    if (!listItem) return
    if (listItem.name !== optimisticName) {
      clearPendingRename()
      return
    }

    let fetchedName: string | null = null
    try {
      fetchedName = await chatsStore.getConversationName(chatId)
    } catch (error) {
      console.error(error)
      // A transient fetch error is not "the name hasn't changed" — retry
      // like any other unresolved attempt instead of giving up for good.
      if (attempt + 1 < MAX_RENAME_POLL_ATTEMPTS) {
        chatGenerationStore._pollForRenamedChat(chatId, optimisticName, attempt + 1)
      } else {
        clearPendingRename()
      }
      return
    }

    // Re-check after the async fetch: a manual rename could have landed
    // during the network round-trip above — don't clobber it.
    const currentItem = chatsStore.findChat(chatId)
    if (!currentItem) return
    if (currentItem.name !== optimisticName) {
      clearPendingRename()
      return
    }

    if (fetchedName && fetchedName !== optimisticName) {
      clearPendingRename(fetchedName)
      const openedChat = chatsStore.openedChatsHistory.find((chat) => chat.id === chatId)
      if (openedChat) openedChat.name = fetchedName
      return
    }

    if (attempt + 1 < MAX_RENAME_POLL_ATTEMPTS) {
      chatGenerationStore._pollForRenamedChat(chatId, optimisticName, attempt + 1)
    } else {
      clearPendingRename()
    }
  },

  updateCurrentChatAssistants(chat: Conversation, assistant: Assistant): void {
    if (chat.history.length === 1) {
      chat.assistantIds = []
      chat.assistantData = []
    }
    if (!chat.assistantIds.includes(assistant.id)) {
      chat.assistantIds.unshift(assistant.id)
      chat.assistantData.push({
        id: assistant.id,
        name: assistant.name,
        iconUrl: assistant.icon_url,
        conversationStarters: assistant.conversation_starters,
        context: assistant.context?.map((context) => context.name),
        tools: assistant.tools?.map((tool) => tool.name),
        type: assistant.type,
        hideToolOutputs: assistant.hide_tool_outputs ?? false,
        fileAttachmentEnabled: assistant.file_attachment_enabled ?? null,
      })
    } else {
      chat.assistantIds = chat.assistantIds.filter((id) => id !== assistant.id)
      chat.assistantIds.unshift(assistant.id)
      const existing = chat.assistantData.find((data) => data.id === assistant.id)
      if (existing && assistant.hide_tool_outputs !== undefined) {
        existing.hideToolOutputs = assistant.hide_tool_outputs
      }
    }

    if (assistant.id && !chat.initial_assistant_id && !chat.initialAssistantId) {
      chat.initial_assistant_id = assistant.id
      chat.initialAssistantId = assistant.id
    }
  },

  async editChatGeneration(
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    message: string
  ): Promise<void> {
    await api.put(`v1/conversations/${chatId}/history/${historyIndex}`, { message, messageIndex })
    await chatsStore.getChat(chatId)
  },

  async deleteChatMessage(chatId: string, historyIndex: number): Promise<void> {
    await api.delete(`v1/conversations/${chatId}/history/${historyIndex}`)
    const chat = await chatsStore.getChat(chatId)
    chatsStore.updateChatListItem(chat)
  },

  // Replaces the failed last turn with a fresh one built from the same request (EPMCDME-17345).
  async retryChatTurn(
    chatId: string,
    historyIndex: number,
    options: Pick<ChatGenerationOptions, 'skillIds' | 'dynamicToolsConfig'> = {}
  ): Promise<void> {
    const chat = chatsStore.currentChat
    if (!chat || chat.id !== chatId || historyIndex !== chat.history.length - 1) return
    if (chatGenerationStore.retryingChats[chatId]) return

    const group = chat.history[historyIndex]
    // A group with sibling variants keeps them; only a lone failed turn is replaced.
    if (group?.length !== 1) return
    const failed = group[0]

    const message = failed.request ?? ''
    const messageRaw = failed.requestRaw || message
    const files = failed.fileNames ?? []
    const assistantId = failed.assistantId ?? chat.assistantIds?.[0]

    chatGenerationStore.retryingChats[chatId] = true
    try {
      let deleted = true
      try {
        await api.delete(`v1/conversations/${chatId}/history/${historyIndex}`)
      } catch (error) {
        // A turn the backend never persisted is already gone; any other failure aborts the retry.
        if ((error as { status?: number })?.status !== 404) throw error
        deleted = false
      }
      if (deleted) {
        try {
          chatsStore.updateChatListItem(await chatsStore.getChat(chatId))
        } catch (error) {
          // The turn is already deleted on the backend; a failed refresh must not abort the retry.
          // The stale local group is removed below.
          console.error('Failed to refresh chat after deleting the failed turn:', error)
        }
      }

      const current = chatsStore.currentChat
      if (current?.id !== chatId) return
      if (current.history.length === historyIndex + 1) {
        // 404 path: the stale group is still local.
        current.history.splice(historyIndex, 1)
      } else if (current.history.length !== historyIndex) {
        return
      }

      await chatGenerationStore.createChatGeneration({
        message,
        messageRaw,
        files,
        assistantId,
        isWorkFlow: current.isWorkflow,
        skillIds: options.skillIds ?? [],
        dynamicToolsConfig: options.dynamicToolsConfig,
      })
    } finally {
      delete chatGenerationStore.retryingChats[chatId]
    }
  },

  stopChatGeneration(chatId: string): void {
    const chat = chatsStore.currentChat
    const frozeProgress =
      chat?.id === chatId && chat.isWorkflow ? freezeWorkflowProgress(chat) : false

    const controller = chatGenerationStore.chatAbortControllers[chatId]
    const isCurrentChatInProgress =
      chatsStore.currentChat?.id === chatId &&
      chatsStore.currentChat?.history?.some((group) => group.some((msg) => msg.inProgress))
    const openedChat = chatsStore.openedChatsHistory?.find((c) => c.id === chatId)
    const isOpenedChatInProgress = openedChat?.history?.some((group) =>
      group.some((msg) => msg.inProgress)
    )

    if (!controller && !isCurrentChatInProgress && !isOpenedChatInProgress && !frozeProgress) return

    if (controller) {
      controller.abort()
      delete chatGenerationStore.chatAbortControllers[chatId]
    }

    chatsStore.stopChatCompletionPoll?.(chatId)

    if (chatsStore.currentChat?.id === chatId && !chat?.isWorkflow) {
      interruptChatHistory(chatsStore.currentChat)
    }

    if (openedChat && openedChat !== chatsStore.currentChat) {
      interruptChatHistory(openedChat)
    }

    toaster.error(GENERATION_CANCELLED_MESSAGE)

    const abortRequest = ref(api.post(`v1/conversations/${chatId}/abort`))
    chatGenerationStore.abortRequests[chatId] = abortRequest
    abortRequest
      .catch((err) => {
        console.error('Failed to abort generation on backend:', err)
      })
      .finally(() => {
        if (chatGenerationStore.abortRequests[chatId] === abortRequest) {
          delete chatGenerationStore.abortRequests[chatId]
        }
      })
  },

  async reconnectChatStream(chat: Conversation): Promise<void> {
    if (!chat?.id || chat?.isWorkflow) return

    // Avoid duplicate streams if already reconnecting or generating
    if (chatGenerationStore.chatAbortControllers[chat.id]) return

    // Find the in-progress message in the last turn
    const lastGroup = chat.history.at(-1)
    const inProgressMessage = lastGroup?.find((msg) => msg.inProgress)
    if (!inProgressMessage) return

    const abortController = ref(new AbortController())
    chatGenerationStore.chatAbortControllers[chat.id] = abortController
    const startTime = parseUtcDate(inProgressMessage.createdAt)

    let streamCompleted = false

    try {
      const reader = await api.stream(
        `v1/conversations/${chat.id}/stream`,
        undefined,
        abortController,
        'GET'
      )

      if (reader instanceof Response) {
        await chatGenerationStore._handleNonStreamResponse(
          reader,
          inProgressMessage,
          chat,
          startTime
        )
        streamCompleted = Boolean(inProgressMessage.response)
      } else {
        const streamResult = await chatGenerationStore._handleStreamResponse(
          reader,
          inProgressMessage,
          chat,
          startTime
        )
        streamCompleted = Boolean(
          streamResult?.last || streamResult?.generated || streamResult?.capturedStreamText
        )
      }
    } catch (error: any) {
      if (error?.name === ABORT_ERROR) {
        return
      }
      console.error('Error in reconnectChatStream:', error)
    } finally {
      delete chatGenerationStore.chatAbortControllers[chat.id]
      if (!streamCompleted || inProgressMessage.inProgress) {
        chatsStore.pollIncompleteChat(chat.id, true)
      }
    }
  },

  /**
   * Sends a structured A2UI answer (action envelope + surface data model) as a
   * normal chat turn: optimistic user chip, owner attribution by the surface id found in a message's a2uiEnvelopes, and
   * `replaceHistoryIndex` for the re-answer (turn replacement) path.
   */
  async submitA2uiAction(
    surfaceId: string,
    actionName: string,
    sourceComponentId: string | undefined,
    dataModel: A2uiDataModel | null,
    displayText: string,
    replaceHistoryIndex?: number
  ) {
    const chat = chatsStore.currentChat
    if (!chat) return

    // Attribute the follow-up turn to the assistant that ISSUED this surface, not
    // merely the last message. Fall back to the last message with an id.
    const flat = chat.history.flat()
    const owningMessage = flat.find((message) =>
      envelopesContainSurface(message.a2uiEnvelopes ?? [], surfaceId)
    )
    const assistantId =
      owningMessage?.assistantId ??
      flat.filter((message) => message.assistantId).at(-1)?.assistantId

    const a2uiAction: A2uiActionEnvelope = {
      version: A2UI_PROTOCOL_VERSION,
      action: {
        name: actionName,
        surfaceId,
        ...(sourceComponentId ? { sourceComponentId } : {}),
      },
    }

    try {
      await chatGenerationStore.createChatGeneration({
        message: displayText,
        messageRaw: displayText,
        assistantId,
        a2uiAction,
        a2uiDataModel: dataModel,
        ...(Number.isInteger(replaceHistoryIndex) ? { historyIndex: replaceHistoryIndex } : {}),
      })
    } catch (error) {
      // `_handleRequestError` only covers failures once the optimistic chip
      // exists; anything thrown before that (e.g. the assistant lookup) has no
      // turn to roll back, so it is reported the same way and swallowed rather
      // than surfacing as an unhandled rejection in the surface handler.
      toaster.error(chatGenerationStore._handleGenerationStreamError(error))
    }
  },

  async resumeWorkflowExecution(userInput?: string, fileNames?: string[]) {
    const chat = chatsStore.currentChat
    if (!chat) return Promise.resolve()

    chat.isInterrupted = false

    const lastHistoryIndex = chat.history.length - 1
    const lastMessageIndex = chat.history[lastHistoryIndex].length - 1
    const lastHistoryItem = chat.history[lastHistoryIndex][lastMessageIndex]

    lastHistoryItem.thoughts?.forEach((thought) => {
      if (thought.interrupted) thought.interrupted = false
    })

    const lastMessage = chat.history.at(-1)?.at(-1)

    const data: ChatRequest = {
      conversationId: chat.id,
      resumeExecution: true,
      workflowId: lastMessage?.assistantId ?? undefined,
      executionId: lastMessage?.executionId ?? undefined,
      ...(userInput ? { resumeExecutionInput: userInput } : {}),
      ...(fileNames?.length ? { resumeExecutionFileNames: fileNames } : {}),
    } as ChatRequest

    if (userInput) {
      const newHistoryItem: ChatMessage = {
        role: ROLE_USER,
        request: userInput,
        requestRaw: userInput,
        createdAt: new Date().toISOString(),
        inProgress: true,
        assistantId: lastHistoryItem.assistantId,
        assistant: lastHistoryItem.assistant,
        executionId: null,
        ...(fileNames?.length ? { fileNames } : {}),
      }
      chat.history.push([newHistoryItem])
      const newHistoryIndex = chat.history.length - 1
      return chatGenerationStore._sendRequest(chat, newHistoryIndex, 0, data)
    }

    if (fileNames?.length) lastHistoryItem.fileNames = fileNames
    lastHistoryItem.inProgress = true
    return chatGenerationStore._sendRequest(chat, lastHistoryIndex, lastMessageIndex, data)
  },

  // Records a local choice for a waiting step of the last entry; the click that leaves no
  // undecided step sends the batch (spec rules 3-4).
  async decideToolCall(thoughtId: string, action: ToolCallAction): Promise<void> {
    const chat = chatsStore.currentChat
    if (!chat) return Promise.resolve()

    const lastHistoryIndex = chat.history.length - 1
    if (lastHistoryIndex < 0 || !chat.history[lastHistoryIndex]?.length) return Promise.resolve()
    const lastMessageIndex = chat.history[lastHistoryIndex].length - 1
    const lastHistoryItem = chat.history[lastHistoryIndex][lastMessageIndex]

    const waiting = collectWaitingSteps(lastHistoryItem.thoughts)
    const { toolCallChoices } = chatGenerationStore
    const isWaiting = waiting.some((step) => step.id === thoughtId)
    if (!isWaiting || thoughtId in toolCallChoices || !canDecide(lastHistoryItem)) {
      return Promise.resolve()
    }

    toolCallChoices[thoughtId] = action
    if (!waiting.every((step) => step.id in toolCallChoices)) return Promise.resolve()
    return chatGenerationStore._sendToolCallDecisions(chat, lastHistoryIndex, lastMessageIndex)
  },

  // Sends one batch for every waiting step of the entry. Synchronously, before any wait: the
  // body and the undo are built from the waiting steps, the choices are cleared and the decided
  // states are applied, so the steps stop being waiting and a second send cannot happen (rule 4).
  async _sendToolCallDecisions(chat, historyIndex, messageIndex): Promise<void> {
    const historyItem = chat.history[historyIndex][messageIndex]
    const waiting = collectWaitingSteps(historyItem.thoughts)
    const { toolCallChoices } = chatGenerationStore
    if (!waiting.length || !waiting.every((step) => step.id in toolCallChoices)) {
      return Promise.resolve()
    }

    const decisions: ToolCallDecision[] = waiting.map((step) => ({
      thought_id: step.id,
      action: toolCallChoices[step.id],
    }))
    const undo: ToolCallStepSnapshot[] = waiting.map((step) => ({
      thought_id: step.id,
      aborted: step.aborted ?? false,
      interrupted: step.interrupted ?? false,
      in_progress: step.in_progress,
      message: step.message,
    }))
    waiting.forEach((step, index) => {
      delete toolCallChoices[step.id]
      Object.assign(step, TOOL_CALL_DECISION_STATES[decisions[index].action])
    })
    historyItem.inProgress = true
    clearAuthPrompts(historyItem)

    const data: ChatRequest = {
      conversationId: chat.id,
      resume: { decisions, undo },
      text: null,
      contentRaw: '',
      file_names: [],
      llmModel: null,
      history: [],
      historyIndex: null,
      mcpServerSingleUsage: false,
      workflowExecutionId: null,
      stream: true,
      topK: 10,
      systemPrompt: '',
      backgroundTask: false,
      metadata: null,
      toolsConfig: [],
      outputSchema: null,
    }

    return chatGenerationStore._sendRequest(chat, historyIndex, messageIndex, data)
  },

  async _settleResume(chat, historyItem, controller, undo, outcome) {
    // The abort row refetches only after Stop's /abort settles, so the reload sees the stopped run.
    if (isAbortOutcome(outcome)) {
      await chatGenerationStore.abortRequests[chat.id]?.catch(() => undefined)
    }
    const { toast, action } = resolveResumeOutcome(outcome)
    if (toast) toaster.error(toast)
    if (action === 'restore') {
      restoreResumeSteps(historyItem, undo)
    } else {
      await chatGenerationStore._refetchAfterResume(chat, historyItem, controller, undo)
    }
  },

  async _refetchAfterResume(chat, historyItem, controller, undo) {
    // setOpenChat keeps the local copy while a message is in progress or has an auth prompt.
    historyItem.inProgress = false
    clearAuthPrompts(historyItem)
    if (chatGenerationStore.chatAbortControllers[chat.id] === controller) {
      delete chatGenerationStore.chatAbortControllers[chat.id]
    }
    if (chatsStore.currentChat?.id !== chat.id) return
    try {
      await chatsStore.getChat(chat.id)
    } catch {
      toaster.error(RESUME_REFETCH_FAILED_MESSAGE)
      restoreResumeSteps(historyItem, undo)
    }
  },

  async abortWorkflowChat(chatId) {
    try {
      const chat = chatsStore.currentChat
      if (!chat) return

      const lastMessage = chat.history.at(-1)?.at(-1)
      const workflowId = lastMessage?.assistantId
      const executionId = lastMessage?.executionId

      if (!workflowId || !executionId) return

      const response = await api.put(`v1/workflows/${workflowId}/executions/${executionId}/abort`, {
        conversation_id: chatId,
      })

      await chatsStore.getChat(chatId)
      await response.json()
    } catch (error) {
      toaster.error('Failed to abort chat')
      console.error('Failed to abort chat:', error)
      throw error
    }
  },

  async updateWorkflowChatOutput(_chatId, output) {
    const chat = chatsStore.currentChat
    if (!chat) throw new Error('No current chat')

    const lastMessage = chat.history.at(-1)?.at(-1)
    const workflowId = lastMessage?.assistantId
    const executionId = lastMessage?.executionId

    if (!workflowId || !executionId || !lastMessage) {
      throw new Error('No active execution found for this message')
    }

    try {
      const states = await workflowExecutionsStore.getExecutionStates(workflowId, executionId)
      const interruptedState = states?.find((s) => s.status === WORKFLOW_STATUSES.INTERRUPTED)
      if (!interruptedState) {
        throw new Error('No interrupted state found')
      }

      const result = await workflowExecutionsStore.updateWorkflowExecutionStateOutput(
        workflowId,
        executionId,
        interruptedState.id,
        output
      )

      lastMessage.response = output
      // The backend clears `truncated` on edit; a thought already streamed keeps its stale flag
      lastMessage.thoughts?.forEach((thought) => {
        if (thought.interrupted) thought.truncated = false
      })

      return result
    } catch (error) {
      console.error('Failed to update chat output:', error)
      throw error
    }
  },

  getAuthenticatingPromptIds(chatId) {
    const chat = getCurrentChatById(chatId)
    if (!chat || chat.isWorkflow) return []

    return getAuthenticatingPromptIdsFromChat(chat)
  },

  async initiatePromptAuth(chatId, historyIndex, messageIndex, mcpConfigId) {
    const chat = getCurrentChatById(chatId)
    if (!chat || chat.isWorkflow) return

    const message = getPromptMessage(chat, historyIndex, messageIndex)
    const row = getPromptRows(message).find((item) => item.mcp_config_id === mcpConfigId)

    if (!row?.initiate_url || row.status === 'authenticating' || row.pending_initiate) return

    try {
      const response = await api.post(row.initiate_url.replace(/^\//, ''), {
        mcp_config_id: row.mcp_config_id,
      })
      const payload = (await response.json()) as MCPAuthInitiateResponse

      if (!payload.auth_url) return

      if (row.auth_type === 'oauth2') {
        const pendingInitiate = getPendingInitiate(payload)

        if (!pendingInitiate) {
          toaster.error(MISSING_REDIRECT_HOSTNAME_MESSAGE)
          updatePromptRowsAtIndexes(chat, historyIndex, messageIndex, (rows) =>
            rows.map((item) =>
              item.mcp_config_id === mcpConfigId
                ? {
                    ...item,
                    pending_initiate: null,
                    error_context: MISSING_REDIRECT_HOSTNAME_MESSAGE,
                    recoverable_status: getPromptRecoverableStatus(item),
                  }
                : item
            )
          )
          return
        }

        updatePromptRowsAtIndexes(chat, historyIndex, messageIndex, (rows) =>
          rows.map((item) =>
            item.mcp_config_id === mcpConfigId
              ? {
                  ...item,
                  pending_initiate: pendingInitiate,
                  error_context: null,
                  recoverable_status: getPromptRecoverableStatus(item),
                }
              : item
          )
        )
        return
      }

      openPromptSignIn(chat, { historyIndex, messageIndex }, row, payload.auth_url)
    } catch (error) {
      console.error('Failed to initiate conversation authentication:', error)
    }
  },

  async continuePromptAuth(chatId, historyIndex, messageIndex, mcpConfigId) {
    const chat = getCurrentChatById(chatId)
    if (!chat || chat.isWorkflow) return

    const row = getPromptRows(getPromptMessage(chat, historyIndex, messageIndex)).find(
      (item) => item.mcp_config_id === mcpConfigId
    )
    if (!row?.pending_initiate) return

    openPromptSignIn(chat, { historyIndex, messageIndex }, row, row.pending_initiate.auth_url)
  },

  cancelPromptAuth(chatId, historyIndex, messageIndex, mcpConfigId) {
    const chat = getCurrentChatById(chatId)
    if (!chat || chat.isWorkflow) return

    stopSignInWatcher(
      getPromptRows(getPromptMessage(chat, historyIndex, messageIndex)).find(
        (item) => item.mcp_config_id === mcpConfigId
      )?.auth_config_id
    )
    updatePromptRowsAtIndexes(chat, historyIndex, messageIndex, (rows) =>
      rows.map((item) =>
        item.mcp_config_id === mcpConfigId
          ? {
              ...item,
              pending_initiate: null,
            }
          : item
      )
    )
  },

  markPromptAuthSuccess(chatId, authConfigId) {
    const chat = getOpenedChatById(chatId)
    if (!chat || chat.isWorkflow) return

    stopSignInWatcher(authConfigId)
    updatePromptAuthRow(chat, authConfigId, isLateCallbackTarget, (row) => ({
      ...row,
      status: 'authenticated',
      error_context: null,
    }))
  },

  rollbackPromptAuthRow(chatId, authConfigId, errorContext) {
    const chat = getOpenedChatById(chatId)
    if (!chat || chat.isWorkflow) return

    stopSignInWatcher(authConfigId)
    rollbackPromptRow(chat, authConfigId, errorContext)
  },

  // The hint only advises: the sign-in window is still open and its watcher is the sole way left
  // to learn of a completion, so unlike a real error the watcher keeps running.
  showPromptAuthHint(chatId, authConfigId, hint) {
    const chat = getOpenedChatById(chatId)
    if (!chat || chat.isWorkflow) return

    rollbackPromptRow(chat, authConfigId, hint)
  },

  async _sendRequest(
    chat: Conversation,
    historyIndex: number,
    messageIndex: number,
    data: ChatRequest
  ): Promise<void> {
    const historyItem = chat.history[historyIndex][messageIndex]
    const entityId = historyItem.assistantId ?? (chat as any).assistantID
    const { resume } = data

    const { endpoint, requestData, method } = chatGenerationStore._prepareRequestData(
      chat,
      entityId,
      data
    )

    const abortController = ref(new AbortController())
    const startTime = new Date()
    const resumeCtx = toResumeErrorContext(resume, chat, abortController)
    // Saved before the gate chain: no resume outcome may overwrite the paused message's text.
    const savedResponse = historyItem.response

    chatGenerationStore.chatAbortControllers[chat.id] = abortController

    // Handle file conversion if needed (legacy support) - only for non-workflow chats
    if (!chat.isWorkflow && requestData.file) {
      requestData.file_name = requestData.file.name
      requestData.file = await fileToBase64(requestData.file)
    }

    let reader: ReadableStreamDefaultReader | Response

    try {
      if (resume) {
        // A resume waits for this chat's pending Stop `/abort` (spec rule 4). The abort handle is
        // registered, so a Stop during the wait cancels the send through the abort row below.
        await chatGenerationStore.abortRequests[chat.id]?.catch(() => undefined)
        if (abortController.signal.aborted) {
          throw Object.assign(new Error('Resume cancelled by Stop'), { name: ABORT_ERROR })
        }
      }
      reader = await api.stream(
        endpoint,
        requestData,
        abortController,
        method ?? 'POST',
        ...resumeStreamArgs(resume)
      )
    } catch (error: any) {
      // pendingRename (set synchronously in _updateChatNameIfNeeded, before this
      // request ever started) is only ever cleared by the rename poll — which is
      // kicked off from _handleStreamResponse and never runs on this failure path.
      // Without this, a failed first message leaves the sidebar stuck on the
      // assistant-name placeholder forever instead of showing the optimistic name.
      chatGenerationStore._clearPendingRenameForFirstMessage(chat, historyIndex, messageIndex)

      if (applyAuthGate(historyItem, error, startTime)) {
        if (resumeCtx) {
          // A gate on resume shows today's gate UI but keeps the paused text and the buttons.
          historyItem.response = savedResponse
          await chatGenerationStore._settleResume(
            chat,
            historyItem,
            abortController,
            resumeCtx.undo,
            { kind: 'gate' }
          )
        }
        return
      }

      await chatGenerationStore._handleRequestError(historyItem, error, startTime, resumeCtx)
      return
    }

    // After the 200 headers the resume path has ended: the stream is an ordinary turn (rule 9).
    await chatGenerationStore._dispatchResponse(reader, historyItem, chat, startTime)
  },

  /** Route the api.stream result to its response handler and guarantee that a failure there
   *  still reaches the failure path - otherwise `inProgress` stays true and the message spins
   *  forever (EPMCDME-14855).
   *
   *  Deliberately its own try/catch instead of extending the one around api.stream in
   *  _sendRequest: that catch runs the MCP/OAuth/GitLab/Jira/Confluence gate parsers, which only
   *  make sense for a dispatch-time rejection - routing response-handling errors through them
   *  would change their semantics. */
  async _dispatchResponse(reader, historyItem, chat, startTime) {
    try {
      if (reader instanceof Response) {
        await chatGenerationStore._handleNonStreamResponse(reader, historyItem, chat, startTime)
      } else {
        await chatGenerationStore._handleStreamResponse(reader, historyItem, chat, startTime)
      }
    } catch (error: any) {
      // Aborts are already finalized by _handleGenerationAbort - keep their semantics exactly.
      if (error?.name === ABORT_ERROR) throw error

      // The turn was already finalized, so the response is delivered and what failed is
      // post-processing (workflow refresh, rename polling). Do not overwrite it with an error.
      // Rests on `inProgress === false` meaning "a response was delivered". Both handlers flip it
      // only after the response is read, so any finalization moved ahead of delivery turns this
      // guard into silent error swallowing.
      if (!historyItem.inProgress) {
        console.error(error)
        return
      }

      chatGenerationStore._handleRequestError(historyItem, error, startTime)
    }
  },

  _prepareRequestData(chat, entityId, data) {
    if (data.resume) {
      return {
        endpoint: `v1/assistants/${entityId}/model/tool-call/resume`,
        requestData: {
          conversation_id: data.conversationId,
          stream: true,
          decisions: data.resume.decisions,
        },
      }
    }

    if (!chat.isWorkflow) {
      return {
        endpoint: `v1/assistants/${entityId}/model`,
        // Unconditional capability declaration: without it the backend never
        // hands the agent the A2UI tool for this turn (spec §5).
        requestData: { ...data, a2uiSupportedCatalogs: [CATALOG_ID] },
      }
    }

    if (data.resumeExecution) {
      const hasInput = !!data.resumeExecutionInput
      const hasFiles = !!data.resumeExecutionFileNames?.length
      const requestData =
        hasInput || hasFiles
          ? {
              ...(hasInput ? { user_input: data.resumeExecutionInput } : {}),
              ...(hasFiles ? { file_names: data.resumeExecutionFileNames } : {}),
            }
          : undefined
      return {
        endpoint: `v1/workflows/${data.workflowId}/executions/${data.executionId}/resume?stream=true`,
        requestData,
        method: 'PUT',
      }
    }

    return {
      endpoint: `v1/workflows/${entityId}/executions`,
      requestData: {
        user_input: data.text ?? '',
        file_name: data.file_names?.[0] ?? null,
        stream: true,
        conversation_id: data.conversationId,
      },
    }
  },

  async _handleRequestError(historyItem, error, startTime, resume) {
    // A tool-call resume never writes the error into the paused message (spec "Resume errors").
    if (resume) {
      const { chat, controller, undo } = resume
      await chatGenerationStore._settleResume(chat, historyItem, controller, undo, {
        kind: 'error',
        error,
      })
      return
    }
    const errorText = chatGenerationStore._handleGenerationStreamError(error)
    // A rejected A2UI submission has its own retry affordance — the surface
    // re-activates (or can be re-unlocked via Edit). Remove the optimistic chip turn
    // entirely rather than nulling its structured answer (which would leave a stray
    // plain-text ghost message), and surface the error via a toast instead.
    if (historyItem.a2uiAction) {
      chatGenerationStore._removeOptimisticTurn(historyItem)
      toaster.error(errorText)
      // _removeOptimisticTurn is a no-op when the user switched chats, so the turn could
      // otherwise stay `inProgress` forever.
      finalizeFailedRequest(historyItem, startTime)
      return
    }
    historyItem.response = errorText
    historyItem.loginUrl = error?.error?.login_url ?? error?.login_url
    clearAuthPrompts(historyItem)
    finalizeFailedRequest(historyItem, startTime)
  },

  /** Remove an optimistically-added turn (by identity) from the current chat, and
   *  drop its group if it becomes empty. Used to roll back a failed A2UI
   *  submission cleanly. */
  _removeOptimisticTurn(historyItem: ChatMessage): void {
    const chat = chatsStore.currentChat
    if (!chat) return
    for (let groupIndex = chat.history.length - 1; groupIndex >= 0; groupIndex -= 1) {
      const messageIndex = chat.history[groupIndex].indexOf(historyItem)
      if (messageIndex === -1) continue
      stopWatchersForRows(historyItem)
      chat.history[groupIndex].splice(messageIndex, 1)
      if (chat.history[groupIndex].length === 0) chat.history.splice(groupIndex, 1)
      return
    }
  },

  async _handleNonStreamResponse(reader, historyItem, chat, startTime) {
    // An unusable response (HTTP error or no generated text) must still finalize the turn,
    // otherwise `inProgress` stays true and the message spins forever (EPMCDME-14855).
    if (!reader.ok) {
      chatGenerationStore._finalizeUnusableResponse(historyItem, startTime)
      return
    }

    const endTime = new Date()

    try {
      const data = await reader.json()
      if (data.generated?.trim()) {
        historyItem.response = data.generated
        if (isAgentEmptyAnswer(data)) historyItem.status = MessageStatus.Error
        const serverDuration = extractServerDuration(data)
        historyItem.processingTime =
          serverDuration ?? (endTime.getTime() - startTime.getTime()) / MS_PER_SECOND
        historyItem.inProgress = false
        historyItem.stream = null
        chatGenerationStore._finishThoughts(historyItem)
      } else {
        historyItem.inProgress = false
        if (isEmptyAnswerTurn(historyItem, emptyAnswerOptions(chat, historyItem))) {
          historyItem.status = MessageStatus.Error
        }
        chatGenerationStore._finalizeUnusableResponse(historyItem, startTime)
      }
    } catch (error) {
      console.error('Failed to parse response JSON:', error)
      // inProgress is only cleared once a response is read, so swallowing this would leave the
      // message spinning. Let _dispatchResponse route it to the failure path (EPMCDME-14855).
      throw error
    }

    if (chat.isWorkflow) chatsStore.getChat(chat.id)
  },

  _finalizeUnusableResponse(historyItem, startTime) {
    historyItem.response = DEFAULT_ERROR_MESSAGE
    finalizeFailedRequest(historyItem, startTime)
  },

  async _handleStreamResponse(reader, historyItem, chat, startTime) {
    const response = await chatGenerationStore._handleGenerationStream(
      historyItem,
      reader,
      chat.isWorkflow
    )
    // A stopped stream with no text (a pausing run made only of steps) would otherwise keep the
    // stream set and Allow/Deny inactive: this ends the inactive window (spec rule 4).
    if (response?.aborted) historyItem.stream = null

    const endTime = new Date()
    const serverDuration = extractServerDuration(response)
    const hasCompletedTurn = Boolean(
      response?.last || response?.generated || response?.capturedStreamText
    )

    // Assigned for every finalized turn, not only for the ones that produced text: an
    // A2UI-only response has no text but still needs its "Processed in" metadata,
    // and its terminal chunk carries `last`. A stream that ended without a terminal chunk
    // (server-side cut, proxy timeout) never finished, so it stays unlabelled.
    if (hasCompletedTurn) {
      historyItem.processingTime =
        serverDuration ?? (endTime.getTime() - startTime.getTime()) / MS_PER_SECOND
    }

    if (response?.generated) {
      historyItem.response = response.generated
      historyItem.debug = response.debug
    } else if (response?.capturedStreamText) {
      historyItem.response = response.capturedStreamText
    }

    if (hasCompletedTurn) {
      historyItem.inProgress = false
      historyItem.stream = null
      chatGenerationStore._finishThoughts(historyItem)
    }

    if (chat.isWorkflow) {
      if (response?.workflow_execution_id) {
        historyItem.executionId = response.workflow_execution_id
      }
      if (!response?.aborted && !historyItem.generationStopped) {
        await chatsStore.refreshWorkflowExecutionIds(chat.id).catch(console.error)
      }
      chat.isInterrupted = response?.workflow_state?.event_type === WORKFLOW_STATE_EVENT_INTERRUPTED
    }

    // The LLM-generated name (EPMCDME-11647) lands seconds after the stream
    // closes, via a backend BackgroundTasks rename — poll for it rather than
    // leaving the optimistic truncated name displayed indefinitely.
    const isFirstMessage = chat.history[0]?.[0] === historyItem
    if (isFirstMessage && !chat.isWorkflow && chat.name && isChatContextualNamingEnabled()) {
      // pendingRename was already set true in _updateChatNameIfNeeded, before
      // the stream started — this just picks up polling for the real name.
      chatGenerationStore._pollForRenamedChat(chat.id, chat.name)
    }

    // Only a finished, non-aborted, non-stopped, non-failed turn counts as a completed response.
    // The backend ends failed generations with `last: true` plus `execution_error` or an error thought.
    const isFailedTurn = Boolean(response?.execution_error || response?.thought?.error)
    const isCleanCompletion =
      hasCompletedTurn && !isFailedTurn && !response?.aborted && !historyItem.generationStopped
    if (isCleanCompletion) chatGenerationStore._completeCleanTurn(chat, historyItem)

    return response
  },

  // A clean finish with nothing to show is an empty-answer failure (EPMCDME-17345), not a response.
  // A file-only answer has no text yet: its file names arrive with the post-stream refresh, so an
  // otherwise-empty turn is neither shown as failed nor retryable until that check has finished.
  async _completeCleanTurn(chat, historyItem) {
    const mayBeFileOnly = isEmptyAnswerTurn(historyItem, emptyAnswerOptions(chat, historyItem))
    if (mayBeFileOnly) historyItem.filesCheck = 'pending'
    const filesChecked = chatGenerationStore._refreshTurnFiles(chat, historyItem)
    if (mayBeFileOnly) {
      if (await filesChecked) {
        historyItem.filesCheck = undefined
        if (markEmptyAnswerTurn(historyItem, chat)) return
      } else {
        // Unverified: do not call it empty, a published file may exist.
        historyItem.filesCheck = 'failed'
      }
    }
    responseReadyStore.markResponseReady()
  },

  // The turn's published files are stored on the saved message only; fetch them once the stream is
  // closed. Best effort: without them the inline chips and the text still work. Resolves to whether
  // the check ran to completion.
  async _refreshTurnFiles(chat, historyItem) {
    if (chat.isWorkflow) return true
    const historyIndex = chat.history.findIndex((group) => group.includes(historyItem))
    if (historyIndex === -1) return false
    const messageIndex = chat.history[historyIndex].indexOf(historyItem)
    try {
      await chatsStore.refreshTurnFiles(chat.id, historyIndex, messageIndex)
      return true
    } catch (error) {
      console.error(error)
      return false
    }
  },

  async _handleGenerationStream(
    historyItem: ChatMessage,
    reader: ReadableStreamDefaultReader,
    isWorkflow: boolean
  ): Promise<any> {
    historyItem.stream = new Stream()
    const state: StreamDrainState = {
      cachedValue: '',
      response: {},
      receivedFinalChunk: false,
      notificationTimeoutId: null,
    }

    /* eslint-disable no-constant-condition */
    while (true) {
      try {
        /* eslint-disable no-await-in-loop */
        const { done, value } = await reader.read()

        if (done) break

        // Keep draining the reader to `done` even after the final chunk is
        // received, so the HTTP response completes normally server-side and
        // any server-side response.background hook (e.g. FastAPI
        // BackgroundTasks) reliably runs.
        if (!state.receivedFinalChunk) {
          await chatGenerationStore._processStreamChunk(historyItem, value, state)
        } else {
          chatGenerationStore._applyTrailingThoughts(historyItem, value, state)
        }
      } catch (error: any) {
        // If we already received the final chunk, state.response is complete —
        // a drain-phase error (e.g. connection drop or user abort while waiting for `done`)
        // must not discard an already-successful generation.
        if (state.receivedFinalChunk) {
          console.error(error?.name ?? error)
          break
        }

        // Request was aborted by user (before final chunk received)
        if (error?.name === ABORT_ERROR) {
          return chatGenerationStore._handleGenerationAbort(historyItem, reader, isWorkflow)
        }

        console.error(error?.name ?? error)
        throw error
      }
    }

    chatGenerationStore._clearWaitingNotification(historyItem)
    return state.response
  },

  async _processStreamChunk(
    historyItem: ChatMessage,
    value: string,
    state: StreamDrainState
  ): Promise<void> {
    if (!historyItem?.stream?.isStreaming) historyItem.stream?.start()

    const { finalChunk, incompleteChunk } = await chatGenerationStore._handleChunk(
      historyItem,
      state.cachedValue + value
    )

    chatGenerationStore._clearWaitingNotification(historyItem, state.notificationTimeoutId!)
    state.notificationTimeoutId = chatGenerationStore._scheduleWaitingNotification(historyItem)

    if (finalChunk) {
      state.response = finalChunk
      state.receivedFinalChunk = true
      state.cachedValue = incompleteChunk ?? ''
      return
    }

    if (incompleteChunk) {
      state.cachedValue = incompleteChunk
      return
    }

    state.cachedValue = ''
  },

  // A pause streams each waiting step as its own `last` chunk (spec rule 1), so the steps after
  // the first one arrive past the final chunk. Only their thoughts are applied: the response and
  // the streamed text stay those of the final chunk.
  _applyTrailingThoughts(historyItem: ChatMessage, value: string, state: StreamDrainState): void {
    const { chunkObjects, incompleteChunk } = streamChunkToObject(state.cachedValue + value)
    state.cachedValue = incompleteChunk ?? ''
    applyThoughtChunks(historyItem, chunkObjects)
  },

  _scheduleWaitingNotification(historyItem: ChatMessage): NodeJS.Timeout {
    return setTimeout(() => {
      if (!historyItem.stream) return
      historyItem.stream.notification = STREAMING_NOTIFICATION
    }, STREAMING_NOTIFICATION_INTERVAL)
  },

  _clearWaitingNotification(historyItem: ChatMessage, timeoutId?: NodeJS.Timeout): void {
    if (timeoutId) clearTimeout(timeoutId)
    if (historyItem.stream) {
      historyItem.stream.notification = null
    }
  },

  async _handleChunk(
    historyItem: ChatMessage,
    value: string
  ): Promise<{ finalChunk: any; incompleteChunk: string | null }> {
    const { chunkObjects, incompleteChunk } = streamChunkToObject(value)

    for (const [index, chunk] of chunkObjects.entries()) {
      if (chunk.a2ui) {
        // A2UI envelopes stream after the turn's text chunks (2-3 per surface);
        // accumulate them in arrival order for the renderer's replay.
        if (!historyItem.a2uiEnvelopes) historyItem.a2uiEnvelopes = []
        historyItem.a2uiEnvelopes.push(chunk.a2ui)
      } else if (chunk.thought) {
        chatGenerationStore._handleThought(historyItem, chunk.thought)
      } else {
        historyItem.stream?.push(chunk.generated_chunk ?? '')
      }

      // Termination is decided by the chunk's `last` flag alone, independently of what the
      // chunk carries — a terminal chunk that also holds an A2UI envelope still ends
      // the stream.
      if (chunk.last) {
        const streamRef = historyItem.stream as Stream | null
        const capturedStreamText = (streamRef?.stream ?? '') + (streamRef?.streamBuffer ?? '')
        historyItem.stream?.finish()
        historyItem.inProgress = false

        // A terminal chunk can report a failed generation (`success: false` and/or an
        // `execution_error` code) while still looking like a normal completion. Surface it
        // here — termination itself stays keyed on `last` alone.
        surfaceTerminalChunkError(historyItem, chunk as StreamChunk)

        // Past the final chunk only the thoughts of further waiting steps apply (spec rule 1)
        applyThoughtChunks(historyItem, chunkObjects.slice(index + 1))
        return {
          finalChunk: capturedStreamText ? { ...chunk, capturedStreamText } : chunk,
          incompleteChunk,
        }
      }
    }

    return { finalChunk: null, incompleteChunk }
  },

  /** Classify the terminal chunk by the backend's `success` × `execution_error` outcome matrix.
   *  A missing `success` is not a failure (hedged/A2A responses omit it); an `execution_error`
   *  code is a failure on its own (AIToolsAgent reports it without flipping `success`).
   *  The message shown is the backend's short `agent_error.message`, else the generic default.
   *  `generated` is never used as error text: after partial output it holds the model's own answer. */
  _classifyTerminalChunk(chunk) {
    const executionError = chunk.execution_error ?? ''
    if (chunk.success !== false && executionError === '') {
      return { isError: false, errorText: null }
    }
    return {
      isError: true,
      errorText: chunk.agent_error?.message || DEFAULT_ERROR_MESSAGE,
    }
  },

  _handleThought(historyItem: ChatMessage, thought: Partial<Thought>): void {
    if (!historyItem.thoughts) historyItem.thoughts = []

    const existingThought = chatGenerationStore._findThought(historyItem.thoughts, thought.id!)

    if (existingThought) {
      if (existingThought.interrupted) {
        existingThought.message = thought.message ?? ''
      } else {
        existingThought.message += thought.message ?? ''
      }
      existingThought.input_text = thought.input_text ?? existingThought.input_text
      existingThought.author_name = thought.author_name ?? existingThought.author_name
      existingThought.tool_name = thought.tool_name ?? existingThought.tool_name
      existingThought.author_type = thought.author_type ?? existingThought.author_type
      existingThought.output_format = thought.output_format ?? existingThought.output_format
      existingThought.parent_id = thought.parent_id ?? existingThought.parent_id
      existingThought.children = thought.children?.length
        ? thought.children
        : existingThought.children
      existingThought.in_progress = thought.in_progress ?? existingThought.in_progress
      existingThought.error = thought.error ?? existingThought.error
      existingThought.interrupted = thought.interrupted ?? existingThought.interrupted
      existingThought.aborted = thought.aborted ?? existingThought.aborted
      existingThought.routing = thought.routing ?? existingThought.routing
      existingThought.truncated = thought.truncated ?? existingThought.truncated
    } else {
      let existingParentThought =
        (thought.parent_id && findThought(historyItem.thoughts, thought.parent_id)) || undefined

      if (thought.parent_id === 'latest') {
        existingParentThought = historyItem.thoughts[historyItem.thoughts.length - 1]
      }

      if (existingParentThought) {
        existingParentThought.children = existingParentThought.children ?? []
        existingParentThought.children.push(thought as Thought)
      } else {
        chatGenerationStore._finishThoughts(historyItem)
        historyItem.thoughts.push(thought as Thought)
      }
    }
  },

  _findThought(thoughts: Thought[], targetId: string): Thought | null {
    let foundThought: Thought | null = null

    thoughts.forEach((thought) => {
      if (thought.id === targetId) {
        foundThought = thought
      }
      if (thought.children && thought.children.length > 0 && !foundThought) {
        const foundInChildren = chatGenerationStore._findThought(thought.children, targetId)
        if (foundInChildren) {
          foundThought = foundInChildren
        }
      }
    })

    return foundThought
  },

  _handleGenerationStreamError(errorObj: any): string {
    if (errorObj?.name === ABORT_ERROR) return EMPTY_MESSAGE

    // Error payloads arrive in several shapes: { error: { message, details, help } }, a flat
    // { message, details, help }, an Error, or { error: '<code>' } with no text fields. Join only
    // the parts that exist so a missing field never renders as "undefined".
    const source = isPlainObject(errorObj?.error) ? errorObj.error : errorObj
    // A bare error code ({ error: 'some_code' }) is the only text such a payload has.
    const errorCode = typeof errorObj?.error === 'string' ? toErrorText(errorObj.error) : null
    const message = toErrorText(source?.message) ?? errorCode
    const details = toErrorText(source?.details)
    const help = toErrorText(source?.help)
    const summary = [message, details].filter(Boolean).join(': ')

    return [DEFAULT_ERROR_MESSAGE, summary, help].filter(Boolean).join(' \n ')
  },

  _finishThoughts(historyItem: ChatMessage): void {
    finishThoughts(historyItem)
  },

  _handleGenerationAbort(
    historyItem: ChatMessage,
    _reader: ReadableStreamDefaultReader,
    isWorkflow: boolean
  ): any {
    const generated = historyItem.stream?.getStream()

    historyItem.stream?.finish()
    historyItem.inProgress = false
    if (isWorkflow) {
      historyItem.generationStopped = true
      dropInProgressThoughts(historyItem)
    }
    chatGenerationStore._finishThoughts(historyItem)

    return {
      generated: isWorkflow ? generated || undefined : generated ?? EMPTY_MESSAGE,
      aborted: true,
    }
  },
})
