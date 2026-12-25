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
import { ROLE_USER, workspaceSendRefusalText } from '@/constants'
import { GENERATION_CANCELLED_MESSAGE } from '@/constants/chats'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  isChatActiveWorkflowStatus,
  WORKFLOW_STATE_EVENT_INTERRUPTED,
  WORKFLOW_STATUSES,
} from '@/constants/workflows'
import {
  ChatGenerationOptions,
  ChatRequest,
  DynamicToolsConfig,
  HistoryMessage,
  ToolCallAction,
} from '@/types/chatGeneration'
import { Assistant } from '@/types/entity/assistant'
import {
  ChatListItem,
  ChatMessage,
  Conversation,
  type HistoryRef,
  MessageStatus,
  StreamChunk,
  Thought,
} from '@/types/entity/conversation'
import type { FrameOrigin } from '@/types/entity/conversationStream'
import {
  MCPAuthGateServer,
  MCPAuthInitiateResponse,
  MCPAuthRecoverableStatus,
} from '@/types/entity/mcpAuth'
import api, {
  ABORT_ERROR,
  DEFAULT_ERROR_MESSAGE,
  formatErrorMessage,
  StreamOptions,
} from '@/utils/api'
import { emptyAnswerOptions, isAgentEmptyAnswer, isEmptyAnswerTurn } from '@/utils/chatEmptyAnswer'
import {
  nextServerHistoryIndex,
  resolveServerHistoryIndex,
  transformChatHistoryFEtoBE,
} from '@/utils/chatHelpers'
import {
  ContextOverrideItem,
  DEFAULT_TOOLS_CONFIG,
  saveChatContextOverride,
  saveChatTools,
} from '@/utils/chatStorageUtils'
import { buildCodeMinionAnswer, findQuestionHeaders } from '@/utils/codeminionCards'
import { isCodeMinionMessage } from '@/utils/codeminionChat'
import {
  AGENT_TEXT_ID,
  appendBackgroundMessage,
  backgroundTaskMeta,
  canAcceptBackgroundMeta,
  closeBackgroundStep,
  isBackgroundRunning,
  isBackgroundStep,
  isTerminalBackgroundMeta,
  isTerminalBackgroundUpdate,
  mergeBackgroundTaskMeta,
  resolveBackgroundAuthorName,
  stripUntrustedBackgroundMeta,
} from '@/utils/codeminionSteps'
import { ConfluenceConnectRequired, parseConfluenceConnectRequired } from '@/utils/confluenceAuth'
import { isChatContextualNamingEnabled, isFeatureEnabled } from '@/utils/featureFlags'
import { GitLabConnectRequired, parseGitLabConnectRequired } from '@/utils/gitlabAuth'
import { fileToBase64, sleep } from '@/utils/helpers'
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
import { minionAssistantSupportsFiles } from '@/utils/minionAssistantSupportsFiles'
import { OAuthConnectAggregate, parseOAuthConnectRequired } from '@/utils/oauthConnectAggregate'
import { openSignInWindow } from '@/utils/openSignInWindow'
import { parseWorkspaceRefusal } from '@/utils/sandboxWorkspaceAdapter'
import Stream, { streamChunkToObject } from '@/utils/stream'
import {
  canDecide,
  collectDecidableSteps,
  collectThoughts,
  findThought,
  walkThoughts,
} from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'
import { watchSignInWindow } from '@/utils/watchSignInWindow'
import {
  STALE_AFTER_RESET,
  typedRefusal,
  workspaceErrorDetails,
} from '@/utils/workspaceErrorDetails'

import { refreshWorkspaceFor } from './agentWorkspace'
import { assistantsStore } from './assistants'
import { chatsStore } from './chats'
import { appliedFrames, conversationPlacement } from './conversationPlacement'
import { conversationStateStore } from './conversationState'
import {
  type ConversationStopScope,
  conversationEventsStore,
  conversationStreamClient,
  keptEntries,
  sendEnded,
  settleDecision,
  takeSendFrames,
  waitForDecision,
} from './conversationStream'
import { clearOldRuntimeLock, setOldRuntimeLock } from './oldRuntimeLock'
import { resetEpoch } from './resetEpoch'
import { responseReadyStore } from './responseReady'
import { clearSendRefusal, sendRefusalStore, sendRefusalText } from './sendRefusal'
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
  /** The chat of the entry the stream feeds: its first line's `history_ref` keys the entry there */
  chatId?: string
  cachedValue: string
  response: any
  receivedFinalChunk: boolean
  notificationTimeoutId: NodeJS.Timeout | null
  /** When the turn started: a kept entry that settles as a stop is labelled from it */
  startTime?: Date
}

interface ChatGenerationStoreType {
  chatAbortControllers: Record<string, AbortController>
  retryingChats: Record<string, boolean>
  /** Stop's in-flight `/stop` request per chat */
  abortRequests: Record<string, Promise<unknown>>
  /**
   * Allow/Deny choices per waiting step id, recorded or being recorded through the decide endpoint
   * and shown on the step; cleared once the decision is answered or refused.
   */
  toolCallChoices: Record<string, ToolCallAction>

  createChatGeneration: (options: ChatGenerationOptions) => Promise<void>

  updateCurrentChatAssistants: (
    chat: Conversation,
    assistant: Assistant,
    keepAssistantOrder?: boolean
  ) => void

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
    options?: Pick<
      ChatGenerationOptions,
      'skillIds' | 'dynamicToolsConfig' | 'messageIndex' | 'contextOverride'
    >
  ) => Promise<void>

  stopChatGeneration: (chatId: string, scope?: ConversationStopScope) => void
  decideToolCall: (thoughtId: string, action: ToolCallAction) => Promise<void>
  submitA2uiAction: (
    surfaceId: string,
    actionName: string,
    sourceComponentId: string | undefined,
    dataModel: A2uiDataModel | null,
    displayText: string,
    replaceHistoryIndex?: number
  ) => Promise<void>
  resumeWorkflowExecution: (
    userInput?: string,
    fileNames?: string[],
    executionId?: string
  ) => Promise<void>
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
    assistant: Assistant,
    historyIndex?: number | null
  ) => ChatMessage
  _addMessageToHistory: (
    chat: Conversation,
    historyItem: ChatMessage,
    historyIndex: number | null,
    messageIndex: number | null
  ) => { historyIndex: number; messageIndex: number }
  _updateChatMetadata: (
    chat: Conversation,
    assistant: Assistant,
    keepAssistantOrder?: boolean
  ) => Partial<ChatListItem> & { id: string }
  _updateChatNameIfNeeded: (
    chat: Conversation,
    message: string,
    historyIndex: number,
    messageIndex: number
  ) => void
  _clearPendingRenameForFirstMessage: (
    chat: Conversation,
    historyIndex?: number,
    messageIndex?: number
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
    isWorkflow: boolean,
    chatId?: string,
    startTime?: Date,
    onAccepted?: () => void
  ) => Promise<any>
  _endedStream: (
    historyItem: ChatMessage,
    reader: ReadableStreamDefaultReader,
    isWorkflow: boolean,
    state: StreamDrainState
  ) => any
  _processStreamChunk: (
    historyItem: ChatMessage,
    value: string,
    state: StreamDrainState
  ) => Promise<void>
  _handleChunk: (
    historyItem: ChatMessage,
    value: string,
    chatId?: string
  ) => Promise<{ finalChunk: any; incompleteChunk: string | null }>
  _takeLocalFrames: (
    historyItem: ChatMessage,
    frames: any[],
    chatId?: string
  ) => { fresh: any[]; last: any }
  _classifyTerminalChunk: (
    chunk: StreamChunk
  ) => { isError: false; errorText: null } | { isError: true; errorText: string }
  _applyTrailingThoughts: (historyItem: ChatMessage, value: string, state: StreamDrainState) => void
  _applyFrames: (historyItem: ChatMessage, frames: any[], source?: FrameOrigin) => any
  _clearFrames: (historyItem: ChatMessage) => void
  _handleThought: (
    historyItem: ChatMessage,
    thought: Partial<Thought>,
    source?: FrameOrigin
  ) => void
  _stampProvenance: (
    historyItem: ChatMessage,
    thought: Partial<Thought>,
    origin?: FrameOrigin
  ) => void
  _findThought: (thoughts: Thought[], targetId: string) => Thought | null
  _handleGenerationStreamError: (errorObj: any) => string
  _finishThoughts: (historyItem: ChatMessage) => void
  _finalizeStoppedTurn: (historyItem: ChatMessage, response: any, processingSeconds: number) => void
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
    chat?: Conversation
  ) => Promise<void>
  _removeOptimisticTurn: (historyItem: ChatMessage, chat?: Conversation | null) => void
  _dispatchResponse: (
    reader: ReadableStreamDefaultReader | Response,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date,
    historyIndex?: number,
    messageIndex?: number,
    onAccepted?: () => void
  ) => Promise<void>
  _readDispatchedResponse: (
    reader: ReadableStreamDefaultReader | Response,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date,
    onAccepted?: () => void
  ) => Promise<void>
  _finalizeUnusableResponse: (historyItem: ChatMessage, startTime: Date) => void
  _handleNonStreamResponse: (
    reader: Response,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date
  ) => Promise<boolean>
  _refreshTurnFiles: (chat: Conversation, historyItem: ChatMessage) => Promise<boolean>
  _isCleanTerminal: (terminal: any, historyItem: ChatMessage, chat: Conversation) => boolean
  _completeCleanTurn: (chat: Conversation, historyItem: ChatMessage) => Promise<void>
  _handleStreamResponse: (
    reader: ReadableStreamDefaultReader,
    historyItem: ChatMessage,
    chat: Conversation,
    startTime: Date,
    onAccepted?: () => void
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

// Turns whose answer text arrived as `generated_chunk` frames: their thoughts are not the answer, and
// a response that the fetched history filled is not a sign of it
const chunkAnswered = new WeakSet<ChatMessage>()

// A live CodeMinion turn streams its answer only as text thoughts, so the last top-level one is the
// answer itself when its text matches (file links aside): drop it, as the stored history does
const answerText = (text?: string): string =>
  (text ?? '').replaceAll(/\[([^[\]]*)\]\([^()]*\)/g, '$1').trim()

const dropAnswerTextThought = (historyItem: ChatMessage, generated: string): void => {
  const thoughts = historyItem.thoughts ?? []
  const index = thoughts.findLastIndex((thought) => AGENT_TEXT_ID.test(thought.id))
  if (index < 0 || answerText(thoughts[index].message) !== answerText(generated)) return
  historyItem.thoughts = thoughts.filter((_, i) => i !== index)
}

/** The text a stream's drained response left on the entry */
const applyStreamedResponse = (historyItem: ChatMessage, response: any): void => {
  if (response?.generated) {
    // The send stream of this tab ends here, not in setAnswer: its answer is the text thought too
    if (!response.capturedStreamText && !chunkAnswered.has(historyItem)) {
      dropAnswerTextThought(historyItem, response.generated)
    }
    historyItem.response = response.generated
    historyItem.debug = response.debug
  } else if (response?.capturedStreamText) {
    historyItem.response = response.capturedStreamText
  }
}

const getPromptRows = (message: ChatMessage | null): MCPAuthGateServer[] =>
  message?.mcpAuthPromptRows ?? []

// A running background step outlives the turn: only its own closing frame, or the session
// stopping, closes it. A turn ending, a new step or a failed turn leave it open
const markThoughtDone = (thoughts: Thought[] | undefined): void => {
  walkThoughts(thoughts, (thought) => {
    if (!isBackgroundRunning(thought)) thought.in_progress = false
  })
}

// Mark every thought still live when the run failed (parallel sub-agents included) as errored
// so a failed generation stops looking like it is still running. finishThoughts() only clears
// `in_progress`, so this flag survives it. Finished thoughts are never guessed at: the backend
// flags the failing thought itself (error=true on the thought chunk, merged by _handleThought).
const flagThoughtError = (historyItem: ChatMessage, errorText: string): void => {
  collectThoughts(
    historyItem.thoughts,
    (thought) => Boolean(thought.in_progress) && !isBackgroundRunning(thought)
  ).forEach((thought) => {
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

// The answer of a turn is its last frame's `generated`; that frame's `generated_chunk` of a failed
// generation is error text, kept after it on its own paragraph. A send stream sets it when it ends;
// a last frame from the events stream sets it even while a send stream is open
const setAnswer = (
  historyItem: ChatMessage,
  chunk: any,
  sendStream: Stream | null,
  source?: FrameOrigin,
  streamedText = false
): void => {
  if ((sendStream && !source) || typeof chunk.generated !== 'string' || !chunk.generated) return
  if (!streamedText && !chunkAnswered.has(historyItem)) {
    dropAnswerTextThought(historyItem, chunk.generated)
  }
  const errorText = chatGenerationStore._classifyTerminalChunk(chunk).isError
    ? chunk.generated_chunk
    : ''
  historyItem.response = [chunk.generated, errorText].filter(Boolean).join('\n\n')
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

// Clamps a late thought (and its descendants) once at ingestion when the chat or entry is stopped.
const clampStoppedThought = (thought: Partial<Thought>): void => {
  if (thought.in_progress) thought.in_progress = false
  const meta = backgroundTaskMeta(thought)
  if (meta?.state === 'running') {
    closeBackgroundStep(thought as Thought, 'stopped')
  }
  thought.children?.forEach(clampStoppedThought)
}

/**
 * Clamps late frames once at ingestion when a chat or pre-stop entry is stopped:
 * drops non-terminal background updates so they never reopen stopped steps, and clamps
 * remaining `in_progress` flags to false.
 */
export const clampStoppedFrames = <T extends { thought?: Record<string, any> | null }>(
  frames: T[]
): T[] => {
  const out: T[] = []
  for (const frame of frames) {
    const thought = frame.thought as Partial<Thought> | null | undefined
    if (!thought) {
      out.push(frame)
      continue
    }
    const meta = backgroundTaskMeta(thought)
    const isNonTerminalBg =
      meta !== null && !isTerminalBackgroundUpdate(thought, meta) && thought.in_progress !== false
    if (isNonTerminalBg) continue
    clampStoppedThought(thought)
    out.push(frame)
  }
  return out
}

// Applies only the thoughts of chunks streamed after the final one
const applyThoughtChunks = (
  historyItem: ChatMessage,
  chunks: any[],
  source?: FrameOrigin
): void => {
  chunks.forEach((chunk) => {
    if (chunk.thought) chatGenerationStore._handleThought(historyItem, chunk.thought, source)
  })
}

// Children merge by id: a matched child merges recursively, one the frame's origin may not touch
// stays as it is, and new ones append. A frame without children leaves the list alone
const mergeChildren = (
  existingThought: Thought,
  incoming?: Thought[],
  source?: FrameOrigin
): void => {
  if (!incoming?.length) return
  const children = existingThought.children ?? []
  incoming.forEach((child) => {
    const childSource = source ?? child.source
    const match = children.find((c) => c.id === child.id)
    if (!match) {
      stripUntrustedBackgroundMeta(child, childSource)
      children.push(child)
    } else if (!isProtectedFrom(match, childSource)) {
      if (childSource === 'gateway' && match.source !== 'gateway' && !isBackgroundStep(match)) {
        takeOverThought(match, child)
      } else {
        mergeThought(match, child, childSource)
      }
    }
  })
  existingThought.children = children
}

const applyCommonThoughtFields = (existing: Thought, incoming: Partial<Thought>): void => {
  existing.input_text = incoming.input_text ?? existing.input_text
  existing.tool_name = incoming.tool_name ?? existing.tool_name
  existing.author_type = incoming.author_type ?? existing.author_type
  existing.output_format = incoming.output_format ?? existing.output_format
  existing.parent_id = existing.parent_id ?? incoming.parent_id
  existing.routing = incoming.routing ?? existing.routing
  existing.truncated = incoming.truncated ?? existing.truncated
  existing.error = incoming.error ?? existing.error
  existing.aborted = incoming.aborted ?? existing.aborted
  // A denied/expired frame carries aborted alone: the decision closes the wait
  existing.interrupted = incoming.interrupted ?? (incoming.aborted ? false : existing.interrupted)
}

const resolveBackgroundInProgress = (
  existing: Thought,
  incoming: Partial<Thought>,
  mergedMeta: ReturnType<typeof backgroundTaskMeta>,
  incomingMeta: ReturnType<typeof backgroundTaskMeta>
): boolean => {
  if (isTerminalBackgroundMeta(mergedMeta) || existing.aborted || existing.error) return false
  if (mergedMeta?.state === 'running' && incomingMeta === null && incoming.in_progress === false) {
    return existing.in_progress
  }
  return incoming.in_progress ?? existing.in_progress
}

const mergeBackgroundPolicies = (
  existingThought: Thought,
  thought: Partial<Thought>,
  source?: FrameOrigin
): boolean => {
  const incomingSource = source ?? thought.source
  const existingMeta = backgroundTaskMeta(existingThought)
  const incomingMeta = backgroundTaskMeta(thought)

  if (
    !existingMeta &&
    incomingMeta &&
    !canAcceptBackgroundMeta(existingThought.id, incomingSource)
  ) {
    return false
  }

  const existingTerminal =
    Boolean(existingThought.aborted) ||
    Boolean(existingThought.error) ||
    isTerminalBackgroundMeta(existingMeta)
  const revertsToRunning = incomingMeta?.state === 'running' || thought.in_progress === true
  if (
    existingTerminal &&
    (revertsToRunning || !isTerminalBackgroundUpdate(thought, incomingMeta))
  ) {
    return false
  }

  const mergedMeta = mergeBackgroundTaskMeta(existingMeta, incomingMeta)
  existingThought.message = appendBackgroundMessage(existingThought.message, thought.message)
  if (thought.metadata || mergedMeta) {
    const nextMetadata: Record<string, unknown> = {
      ...existingThought.metadata,
      ...thought.metadata,
    }
    if (mergedMeta) nextMetadata.background_task = mergedMeta
    existingThought.metadata = nextMetadata
  }
  existingThought.author_name = resolveBackgroundAuthorName(
    existingThought.author_name,
    thought.author_name
  )
  applyCommonThoughtFields(existingThought, thought)
  existingThought.in_progress = resolveBackgroundInProgress(
    existingThought,
    thought,
    mergedMeta,
    incomingMeta
  )
  if (incomingSource === 'gateway' || (!existingThought.source && incomingSource)) {
    existingThought.source = incomingSource
  }
  return true
}

// Merges a later frame of the same thought into the one already in the tree
const mergeThought = (
  existingThought: Thought,
  thought: Partial<Thought>,
  source?: FrameOrigin
): void => {
  if (isBackgroundStep(existingThought) || isBackgroundStep(thought)) {
    if (mergeBackgroundPolicies(existingThought, thought, source)) {
      mergeChildren(existingThought, thought.children, source)
    }
    return
  }

  if (existingThought.interrupted) {
    existingThought.message = thought.message ?? ''
  } else {
    existingThought.message += thought.message ?? ''
  }
  existingThought.metadata = thought.metadata ?? existingThought.metadata
  existingThought.author_name = thought.author_name ?? existingThought.author_name
  applyCommonThoughtFields(existingThought, thought)
  mergeChildren(existingThought, thought.children, source)
  existingThought.in_progress = thought.in_progress ?? existingThought.in_progress
}

// Provenance comes from the event, never from the frame: stamps the thought and every child
const stampSource = (thought: Partial<Thought>, source?: FrameOrigin): void => {
  if (source) thought.source = source
  else delete thought.source
  thought.children?.forEach((child) => stampSource(child, source))
}

// A gateway frame takes over a thought another source claimed first, keeping its place in the tree
const takeOverThought = (existingThought: Thought, thought: Partial<Thought>): void => {
  const target = existingThought as unknown as Record<string, unknown>
  Object.keys(target).forEach((key) => delete target[key])
  Object.assign(target, thought)
}

// An agent frame never alters, nor nests under, a thought the gateway produced
const isProtectedFrom = (thought: Thought, source?: FrameOrigin): boolean =>
  thought.source === 'gateway' && source !== 'gateway'

// The thought a new one nests under; a gateway thought is never a parent of an agent one
const findParentThought = (
  thoughts: Thought[],
  thought: Partial<Thought>,
  source?: FrameOrigin
): Thought | undefined => {
  let parent = (thought.parent_id && findThought(thoughts, thought.parent_id)) || undefined

  if (thought.parent_id === 'latest') {
    parent = thoughts[thoughts.length - 1]
  }

  return parent && !isProtectedFrom(parent, source) ? parent : undefined
}

// A step can arrive after a step that names it as parent (a gateway record decided before its
// setup step was ingested): that early step waits at the top level and moves under its parent here
const adoptEarlyChildren = (historyItem: ChatMessage, parentId: string): void => {
  const thoughts = historyItem.thoughts ?? []
  // The tree's own copy: a store proxy does not see changes to the frame object it was given
  const parent = findThought(thoughts, parentId)
  if (!parent) return
  const earlyIds = new Set(
    thoughts
      .filter((t) => t.id !== parent.id && t.parent_id === parent.id)
      .filter((t) => !isProtectedFrom(parent, t.source))
      .map((t) => t.id)
  )
  if (!earlyIds.size) return
  parent.children = [...(parent.children ?? []), ...thoughts.filter((t) => earlyIds.has(t.id))]
  historyItem.thoughts = thoughts.filter((t) => !earlyIds.has(t.id))
}

// Closes every open background step of the chat (its session has stopped; one an earlier turn
// opened too). 'idle' (it sleeps, no reply runs): every open step but a waiting one; background
// steps become 'unknown' while plain steps clear in_progress.
export const closeProcessSteps = (chatId: string, scope: 'process' | 'idle' = 'process'): void => {
  const messages = getOpenedChatById(chatId)?.history.flat() ?? []
  messages
    .flatMap((message) =>
      collectThoughts(message.thoughts, (thought) => Boolean(thought.in_progress))
    )
    .filter((thought) => (scope === 'idle' ? !thought.interrupted : isBackgroundRunning(thought)))
    .forEach((thought) => {
      if (isBackgroundStep(thought)) {
        closeBackgroundStep(thought, scope === 'idle' ? 'unknown' : 'stopped')
      } else {
        thought.in_progress = false
      }
    })
}

/** Shared local-stop cleanup: marks optimistic stop, closes pre-stop refs, purges held frames, closes running steps. */
export const applyLocalStop = (chatId: string, chat?: Conversation | null): void => {
  conversationStateStore.markOptimisticStop(chatId)
  conversationPlacement.closePreStopRefs(chat ?? getOpenedChatById(chatId))
  conversationPlacement.purgeHeld(chatId)
  closeProcessSteps(chatId)
}

const finishThoughts = (historyItem: ChatMessage): void => {
  if (!historyItem.thoughts) return
  markThoughtDone(historyItem.thoughts)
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

// Preserve partial text and stop the typing timer once an unterminated reader closes.
const preserveClosedWorkflowStream = (historyItem: ChatMessage): void => {
  const stream = historyItem.stream as Stream | null | undefined
  if (!stream) return
  const partialText = stream.stream + stream.streamBuffer
  if (partialText) historyItem.response = partialText
  stream.finish()
  historyItem.stream = null
}

const WORKFLOW_REFRESH_ATTEMPTS = 5
const WORKFLOW_REFRESH_BACKOFF_MS = 1000

// The refresh can fail while the pod that served the stream restarts, so retry it with a doubling
// pause (1, 2, 4, 8 s). Returns false when every attempt failed.
const refreshWorkflowExecutionIdsWithRetry = async (
  chatId: string,
  attempt = 1
): Promise<boolean> => {
  try {
    await chatsStore.refreshWorkflowExecutionIds(chatId)
    return true
  } catch (error) {
    console.error(error)
    if (attempt >= WORKFLOW_REFRESH_ATTEMPTS) return false
    await sleep(WORKFLOW_REFRESH_BACKOFF_MS * 2 ** (attempt - 1))
    return refreshWorkflowExecutionIdsWithRetry(chatId, attempt + 1)
  }
}

// Workflow part of a finished stream: execution id, id refresh, interrupted flag.
const finalizeWorkflowTurn = async (
  response: any,
  historyItem: ChatMessage,
  chat: Conversation,
  finishThoughts: (historyItem: ChatMessage) => void
): Promise<void> => {
  if (response?.workflow_execution_id) {
    historyItem.executionId = response.workflow_execution_id
  }
  if (!response?.aborted && !historyItem.generationStopped) {
    const refreshed = await refreshWorkflowExecutionIdsWithRetry(chat.id)
    // Without a running-like status the poll hook never starts, so nothing else
    // would clear the spinner of a closed stream. Keep its partial response.
    if (
      !refreshed &&
      historyItem.inProgress &&
      !isChatActiveWorkflowStatus(historyItem.executionStatus)
    ) {
      historyItem.inProgress = false
      finishThoughts(historyItem)
    }
  }
  chat.isInterrupted = response?.workflow_state?.event_type === WORKFLOW_STATE_EVENT_INTERRUPTED
}

const finalizeFailedRequest = (historyItem: ChatMessage, startTime: Date): void => {
  historyItem.inProgress = false
  historyItem.stream = null
  finishThoughts(historyItem)

  const endTime = new Date()
  historyItem.processingTime = (endTime.getTime() - startTime.getTime()) / MS_PER_SECOND
}

const markTurnFailed = (historyItem: ChatMessage): void => {
  if (historyItem.a2uiAction) return
  historyItem.status = MessageStatus.Error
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

// Extra api.stream arguments: a workflow resume turns off the generic "Failed to generate answer"
// toast, because it reports its own failure.
const resumeStreamArgs = (data: ChatRequest): [StreamOptions] | [] =>
  data.resumeExecution ? [{ errorToast: false }] : []

// The backend refusal text of a resume-execution call, or null when the error carries none
// (network failure, abort).
const toResumeRefusalText = (error: any): string | null => {
  const body = error?.parsedError ?? (isPlainObject(error?.error) ? error.error : null)
  return body ? formatErrorMessage({ error: body }, true, true) : null
}

const isClientErrorStatus = (status: unknown): boolean =>
  typeof status === 'number' && status >= 400 && status < 500

/** The refusal slot of a chat that is not created yet (its id is empty) */
export const NEW_CHAT_REFUSAL_KEY = ''

/**
 * A prompt send that failed before any turn existed keeps the typed text: it goes back into the
 * prompt with the reason. True when it did; an edit or an interactive answer has no prompt to refill.
 */
const keepTypedText = (key: string, error: any, options: ChatGenerationOptions): boolean => {
  if (Number.isInteger(options.historyIndex) || options.a2uiAction) return false
  const { message, messageRaw = message, files = [] } = options
  sendRefusalStore.byChat[key] = {
    text: error?.parsedError?.message ?? DEFAULT_ERROR_MESSAGE,
    message,
    messageRaw,
    fileNames: files,
  }
  return true
}

// Absent unless this tab picked the model: the server keeps the one it stored. A pick of Default is null
const pickedModelField = (chat: Conversation): { llmModel?: string | null } =>
  chatsStore.isModelPickedHere(chat.id) ? { llmModel: chat.llmModel ?? null } : {}

// Creates the not-yet-saved chat and carries over what the user picked on it.
const createPendingChat = async (
  chat: Conversation,
  dynamicToolsConfig: ChatGenerationOptions['dynamicToolsConfig'],
  contextOverride: ChatGenerationOptions['contextOverride']
): Promise<void> => {
  const pendingLlmModel = chat.llmModel
  const pendingToolCallPolicy = chat.toolCallPolicy
  await chatsStore.createChat()
  const newId = chatsStore.currentChat!.id
  persistNewChatSettings(newId, dynamicToolsConfig, contextOverride)
  const pendingUpdates = buildPendingChatUpdates(pendingLlmModel, pendingToolCallPolicy)
  if (Object.keys(pendingUpdates).length) {
    await chatsStore.updateChat(newId, pendingUpdates)
    // The copied pick goes with the first message whatever the save did
    if (pendingUpdates.llmModel) chatsStore.markModelPickedHere(newId)
  }
}

/** Creates the pending chat; false when that failed and the typed text went back to the prompt */
const createPendingChatKeepingText = async (
  chat: Conversation,
  options: ChatGenerationOptions
): Promise<boolean> => {
  clearSendRefusal({ id: NEW_CHAT_REFUSAL_KEY })
  try {
    await createPendingChat(chat, options.dynamicToolsConfig, options.contextOverride)
    return true
  } catch (error) {
    // The chat may exist by now (only its settings failed): the prompt of whichever is shown
    const key = chatsStore.isNewChat ? NEW_CHAT_REFUSAL_KEY : chatsStore.currentChat?.id
    if (keepTypedText(key ?? NEW_CHAT_REFUSAL_KEY, error, options)) return false
    throw error
  }
}

/** The chat a queued send left behind; null when it cannot be read: nothing is sent to any chat */
const readOriginKeepingText = async (
  chatId: string,
  options: ChatGenerationOptions
): Promise<Conversation | null> => {
  try {
    return await chatsStore.readUnshownChat(chatId)
  } catch (error) {
    keepTypedText(chatId, error, options)
    toaster.error('The message was not sent: the chat could not be loaded.')
    return null
  }
}

/**
 * The chat a send goes to once a running Clear has ended: the one it was typed in, whichever is shown
 * by then. Null when that one can no longer be read.
 */
const awaitSendTarget = async (
  options: ChatGenerationOptions
): Promise<{ chat: Conversation; isUnsaved: boolean } | null> => {
  const target = await resolveSendTarget(options)
  // An edit of a turn a Clear emptied while the send waited has nothing to attach to
  const { historyIndex = null } = options
  if (target && !target.isUnsaved && historyIndex !== null && !target.chat.history[historyIndex]) {
    toaster.error('The message was not sent: the chat was cleared.')
    return null
  }
  return target
}

const resolveSendTarget = async (
  options: ChatGenerationOptions
): Promise<{ chat: Conversation; isUnsaved: boolean } | null> => {
  // An unsaved chat has nothing to wait for
  const originId = chatsStore.isNewChat ? undefined : chatsStore.currentChat?.id
  // A Clear still running would empty the new turn together with the old history
  await resetEpoch.whenReleased(chatsStore.currentChat?.id ?? '')

  if (originId && chatsStore.currentChat?.id !== originId) {
    const origin = await readOriginKeepingText(originId, options)
    if (origin) await chatsStore.awaitPendingSave(origin.id)
    return origin && { chat: origin, isUnsaved: false }
  }
  const chat = chatsStore.currentChat
  if (!chat) {
    toaster.error('No chat available')
    throw new Error('No current chat')
  }
  const isUnsaved = chatsStore.isNewChat
  if (!isUnsaved) await chatsStore.awaitPendingSave(chat.id)
  return { chat, isUnsaved }
}

/** The assistant to send to; null when it cannot be read and the typed text went back to the prompt */
const getAssistantKeepingText = async (
  chat: Conversation,
  options: ChatGenerationOptions
): Promise<Assistant | null> => {
  try {
    return chat.isWorkflow
      ? await chatGenerationStore._getWorkflowAsAssistant(options.assistantId, chat)
      : await chatGenerationStore._getAssistant(options.assistantId)
  } catch (error) {
    if (keepTypedText(chat.id, error, options)) return null
    throw error
  }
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

export const NO_PENDING_DECISION_MESSAGE =
  'This tool call is no longer waiting for a decision. Reload the chat.'

/** `execution_error` code of a decide stream whose resumed turn the backend refused */
export const RESUME_REFUSED = 'resume_refused'

/** The backend's text of a `stale_after_reset` refusal, or null for any other error */
const staleAfterResetText = (error: unknown): string | null => {
  const refusal = typedRefusal(error)
  return refusal?.code === STALE_AFTER_RESET ? refusal.text : null
}

/** A refusal that says what this tab shows is out of date: the chat is read again, errors only logged */
const readChatAfterRefusal = async (chatId: string, error: unknown): Promise<void> => {
  const code = typedRefusal(error)?.code
  try {
    if (code === STALE_AFTER_RESET) await chatsStore.takeServerHistory(chatId)
  } catch (readError) {
    console.error('Failed to reload the chat after a refusal', readError)
  }
}

/** Message of a failed decide request: the thrown body of `api.stream` is the parsed JSON
 *  (`{ message, details, status }`), so its own `message` is the backend's text. */
export const decideErrorMessage = (error: any): string | undefined =>
  error?.parsedError?.message ?? error?.error?.message ?? error?.message ?? error?.detail

/** `details.reason` of a decide refused because a turn still runs in the conversation */
const TURN_RUNNING = 'turn_running'

/** How long a decide refused with `turn_running` waits before its one retry: right after a pause
 *  the paused turn may still be releasing the conversation */
export const DECIDE_RETRY_DELAY_MS = 1_000

const isTurnRunningRefusal = (error: any): boolean =>
  workspaceErrorDetails(error, 409)?.reason === TURN_RUNNING

/** The decide request, tried once more after a short delay when the turn is still running */
const decideWithRetry = async (
  chatId: string,
  itemId: string,
  action: ToolCallAction,
  controller: AbortController
) => {
  try {
    return await conversationStreamClient().decide(chatId, itemId, action, controller)
  } catch (error) {
    if (!isTurnRunningRefusal(error)) throw error
    await new Promise((resolve) => {
      setTimeout(resolve, DECIDE_RETRY_DELAY_MS)
    })
    return conversationStreamClient().decide(chatId, itemId, action, controller)
  }
}

/** A decide-stream line before the ack: blank or a keep-alive, skipped; else the parsed line, or
 *  an empty object when it does not parse, which records no decision */
const parseAckLine = (raw: string): any => {
  const text = raw.trim()
  if (!text) return null
  const line = streamChunkToObject(text).chunkObjects[0]
  if (!line) return {}
  const isKeepAlive = !line.context && !line.execution_error && takeSendFrames([line]).length === 0
  return isKeepAlive ? null : line
}

/**
 * Reads a stream up to its first line that is not blank or a keep-alive: that line parsed, the
 * text after it, whether the stream ended, and a reader that yields that text first and then the
 * rest of the stream.
 */
export const peelFirstLine = async (
  reader: ReadableStreamDefaultReader<string>
): Promise<{
  line: any
  leftover: string
  done: boolean
  reader: ReadableStreamDefaultReader<string>
}> => {
  let text = ''
  let done = false
  let line: any = null
  while (line === null) {
    const newline = text.indexOf('\n')
    if (newline !== -1) {
      line = parseAckLine(text.slice(0, newline))
      text = text.slice(newline + 1)
    } else if (done) {
      line = parseAckLine(text)
      text = ''
      break
    } else {
      // biome-ignore lint/performance/noAwaitInLoops: stream events must be read in order
      const result = await reader.read()
      if (result.done) done = true
      else text += result.value
    }
  }
  let pending = text
  const prefixed = {
    read: async () => {
      if (pending) {
        const value = pending
        pending = ''
        return { done: false, value }
      }
      if (done) return { done: true, value: undefined }
      return reader.read()
    },
    cancel: (reason?: unknown) => reader.cancel(reason),
    releaseLock: () => reader.releaseLock(),
    closed: reader.closed,
  } as ReadableStreamDefaultReader<string>
  return { line, leftover: text, done, reader: prefixed }
}

/**
 * The ack of a decide answer. A 2xx answer that is not NDJSON, or a first line that records no
 * decision, refuses the decision: its error carries the backend's message, or the refusal text of
 * a failure line.
 */
const readDecideAck = async (answer: ReadableStreamDefaultReader<string> | Response) => {
  if (answer instanceof Response) {
    const body = await answer.json().catch(() => undefined)
    throw Object.assign(new Error(DEFAULT_ERROR_MESSAGE), { parsedError: body })
  }
  const ack = await peelFirstLine(answer)
  if (ack.line?.context?.decision && !ack.line.execution_error) return ack
  throw new Error(
    chatGenerationStore._classifyTerminalChunk(ack.line ?? {}).errorText || DEFAULT_ERROR_MESSAGE
  )
}

// A failed answer of a chat turn that can be re-asked in place. A turn sent with attachments only
// has no text, as ChatUserMessage.canSubmit allows.
const canRetryInPlace = (chat: Conversation, variant: ChatMessage): boolean =>
  (!!variant.request || !!variant.fileNames?.length) &&
  !chat.isWorkflow &&
  isEmptyAnswerTurn(variant, emptyAnswerOptions(chat, variant))

// The request that re-asks a failed variant as one more variant of its turn. Only historyIndex is
// sent (as Resend does): with messageIndex too, the new variant would not be added to the turn.
const inPlaceRetryRequest = (
  chat: Conversation,
  variant: ChatMessage,
  historyIndex: number,
  options: Pick<ChatGenerationOptions, 'skillIds' | 'dynamicToolsConfig' | 'contextOverride'>
): ChatGenerationOptions => {
  const message = variant.request ?? ''
  return {
    message,
    messageRaw: variant.requestRaw || message,
    files: variant.fileNames ?? [],
    assistantId: variant.assistantId ?? chat.assistantIds?.[0],
    isWorkFlow: chat.isWorkflow,
    skillIds: options.skillIds ?? [],
    dynamicToolsConfig: options.dynamicToolsConfig,
    // The caller passes the chat's data source selection only where Resend would send it
    contextOverride: options.contextOverride,
    // A failed form submission is replayed as the submission, as submitA2uiAction sends it
    ...(variant.a2uiAction
      ? { a2uiAction: variant.a2uiAction, a2uiDataModel: variant.a2uiDataModel ?? null }
      : {}),
    historyIndex,
    // The older turn's assistant answers the retry but does not take over the chat's default
    keepAssistantOrder: true,
  }
}

/** The waiting step with this id and its entry, newest entry first */
const findWaitingStep = (
  chat: Conversation,
  thoughtId: string
): {
  turn: ChatMessage
  step: Thought
  waiting: Thought[]
  historyIndex: number
  messageIndex: number
} | null => {
  for (let historyIndex = chat.history.length - 1; historyIndex >= 0; historyIndex -= 1) {
    const group = chat.history[historyIndex]
    for (let messageIndex = group.length - 1; messageIndex >= 0; messageIndex -= 1) {
      const turn = group[messageIndex]
      const waiting = collectDecidableSteps(turn.thoughts)
      const step = waiting.find((candidate) => candidate.id === thoughtId)
      if (step) return { turn, step, waiting, historyIndex, messageIndex }
    }
  }
  return null
}

const refreshAssistantData = (chat: Conversation, assistant: Assistant): void => {
  const existing = chat.assistantData.find((data) => data.id === assistant.id)
  if (!existing) return
  if (assistant.hide_tool_outputs !== undefined) {
    existing.hideToolOutputs = assistant.hide_tool_outputs
  }
  // A detail that arrives after the assistant was added still tells whether it takes files
  const supportsFiles = minionAssistantSupportsFiles(assistant)
  if (supportsFiles !== undefined) existing.supportsFiles = supportsFiles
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

    const target = await awaitSendTarget(options)
    if (!target) return
    const { chat, isUnsaved } = target

    if (isUnsaved) {
      if (await createPendingChatKeepingText(chat, options)) {
        await chatGenerationStore.createChatGeneration(options)
      }
      return
    }

    clearSendRefusal(chat)

    // Validate workflow availability before creating a history item; assistant data comes from chat.
    const assistant = await getAssistantKeepingText(chat, options)
    if (!assistant) return

    const history = transformChatHistoryFEtoBE(chat, historyIndex)
    const resolvedHistoryIndex = Number.isInteger(historyIndex)
      ? resolveServerHistoryIndex(chat, historyIndex as number)
      : nextServerHistoryIndex(chat.history)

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
      history: history as HistoryMessage[],
      historyIndex: resolvedHistoryIndex,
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
      ...pickedModelField(chat),
    }

    const historyItem = chatGenerationStore._createHistoryItem(
      message,
      messageRaw,
      assistantId!,
      fileNames,
      assistant,
      resolvedHistoryIndex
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

    const chatListItemUpdate = chatGenerationStore._updateChatMetadata(
      chat,
      assistant,
      options.keepAssistantOrder
    )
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
    assistant: Assistant,
    historyIndex?: number | null
  ): ChatMessage {
    return {
      role: ROLE_USER,
      request: message,
      requestRaw: messageRaw,
      createdAt: new Date().toISOString(),
      inProgress: true,
      assistantId,
      executionId: null,
      ...(Number.isInteger(historyIndex) ? { historyIndex: historyIndex as number } : {}),
      ...(fileNames ? { fileNames } : {}),
      assistant: {
        id: assistant.id,
        name: assistant.name,
        iconUrl: assistant.icon_url,
        type: assistant.type,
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
    assistant: Assistant,
    keepAssistantOrder = false
  ): Partial<ChatListItem> & { id: string } {
    if (!chat.isWorkflow) {
      assistantsStore.updateRecentAssistants(assistant)
    }
    // Capture names before updateCurrentChatAssistants may reset assistantData (history.length===1)
    const assistantNameMap = new Map<string, string>([
      ...(chat.assistantData ?? []).map((a): [string, string] => [a.id, a.name]),
      [assistant.id, assistant.name],
    ])
    chatGenerationStore.updateCurrentChatAssistants(chat, assistant, keepAssistantOrder)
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
    historyIndex?: number,
    messageIndex?: number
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

  // keepAssistantOrder: the assistant joins the chat's list without becoming its default (the
  // first id an untagged message goes to)
  updateCurrentChatAssistants(
    chat: Conversation,
    assistant: Assistant,
    keepAssistantOrder = false
  ): void {
    if (chat.history.length === 1 && !keepAssistantOrder) {
      chat.assistantIds = []
      chat.assistantData = []
    }
    if (!chat.assistantIds.includes(assistant.id)) {
      if (keepAssistantOrder) chat.assistantIds.push(assistant.id)
      else chat.assistantIds.unshift(assistant.id)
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
        supportsFiles: minionAssistantSupportsFiles(assistant),
      })
    } else {
      if (!keepAssistantOrder) {
        chat.assistantIds = chat.assistantIds.filter((id) => id !== assistant.id)
        chat.assistantIds.unshift(assistant.id)
      }
      refreshAssistantData(chat, assistant)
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
    const serverHistoryIndex = resolveServerHistoryIndex(getOpenedChatById(chatId), historyIndex)
    await api.put(`v1/conversations/${chatId}/history/${serverHistoryIndex}`, {
      message,
      messageIndex,
    })
    await chatsStore.getChat(chatId)
  },

  async deleteChatMessage(chatId: string, historyIndex: number): Promise<void> {
    const serverHistoryIndex = resolveServerHistoryIndex(getOpenedChatById(chatId), historyIndex)
    await api.delete(`v1/conversations/${chatId}/history/${serverHistoryIndex}`)
    // Otherwise setOpenChat takes the shorter server copy for a lost failed turn and keeps ours.
    chatsStore.openedChatsHistory.find(({ id }) => id === chatId)?.history.splice(historyIndex, 1)
    const chat = await chatsStore.getChat(chatId)
    chatsStore.updateChatListItem(chat)
  },

  // Retries a failed answer. The last single-variant turn is replaced by a fresh one
  // (EPMCDME-17345); any other failed answer (an earlier turn, or a variant of a multi-variant
  // turn) gets the new answer as one more variant of its turn (EPMCDME-17960).
  async retryChatTurn(
    chatId: string,
    historyIndex: number,
    options: Pick<
      ChatGenerationOptions,
      'skillIds' | 'dynamicToolsConfig' | 'messageIndex' | 'contextOverride'
    > = {}
  ): Promise<void> {
    const chat = chatsStore.currentChat
    if (chat?.id !== chatId) return
    if (chatGenerationStore.retryingChats[chatId]) return

    const group = chat.history[historyIndex]
    const replacesLastTurn = historyIndex === chat.history.length - 1 && group?.length === 1
    if (!replacesLastTurn) {
      const variant = group?.[options.messageIndex ?? 0]
      if (!variant || !canRetryInPlace(chat, variant)) return

      chatGenerationStore.retryingChats[chatId] = true
      try {
        await chatGenerationStore.createChatGeneration(
          inPlaceRetryRequest(chat, variant, historyIndex, options)
        )
      } finally {
        delete chatGenerationStore.retryingChats[chatId]
      }
      return
    }
    const failed = group[0]

    const message = failed.request ?? ''
    const messageRaw = failed.requestRaw || message
    const files = failed.fileNames ?? []
    const assistantId = failed.assistantId ?? chat.assistantIds?.[0]

    const serverHistoryIndex = failed.historyIndex ?? historyIndex

    chatGenerationStore.retryingChats[chatId] = true
    try {
      let deleted = true
      try {
        await api.delete(`v1/conversations/${chatId}/history/${serverHistoryIndex}`)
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

  stopChatGeneration(chatId: string, scope: ConversationStopScope = 'session'): void {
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

    // A turn can run with nothing in flight here (another tab, a session between turns): it still takes a Stop
    const state = conversationStateStore.get(chatId)
    const canStopRemote = scope === 'turn' ? state?.reply === 'running' : Boolean(state?.can_stop)

    if (
      !controller &&
      !isCurrentChatInProgress &&
      !isOpenedChatInProgress &&
      !frozeProgress &&
      !canStopRemote
    )
      return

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

    if (scope !== 'turn') {
      applyLocalStop(chatId)
    }

    // `'turn'` interrupts only the active reply (keeping sandbox and running background tasks
    // alive); `'session'` stops the whole session/sandbox.
    const stopCall =
      scope === 'turn'
        ? conversationStreamClient().stop(chatId, 'turn')
        : conversationStreamClient().stop(chatId)
    const abortRequest = ref(stopCall)
    chatGenerationStore.abortRequests[chatId] = abortRequest
    abortRequest
      .catch((err) => {
        console.error('Failed to stop generation on backend:', err)
      })
      .finally(() => {
        if (chatGenerationStore.abortRequests[chatId] === abortRequest) {
          delete chatGenerationStore.abortRequests[chatId]
        }
      })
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

    // A CodeMinion question card's answers read as one text, each under its question's label
    const headers =
      owningMessage && isCodeMinionMessage(chat, owningMessage)
        ? findQuestionHeaders(owningMessage.a2uiEnvelopes, surfaceId)
        : []
    const message = (headers.length && buildCodeMinionAnswer(headers, dataModel)) || displayText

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
        message,
        messageRaw: message,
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

  async resumeWorkflowExecution(userInput?: string, fileNames?: string[], executionId?: string) {
    const chat = chatsStore.currentChat
    if (!chat) return Promise.resolve()

    chat.isInterrupted = false

    // The message the user acted on; without an id (or a match) the last message.
    let targetHistoryIndex = chat.history.length - 1
    let targetMessageIndex = chat.history[targetHistoryIndex].length - 1
    if (executionId) {
      chat.history.forEach((turn, historyIndex) =>
        turn.forEach((item, messageIndex) => {
          if (item.executionId === executionId) {
            targetHistoryIndex = historyIndex
            targetMessageIndex = messageIndex
          }
        })
      )
    }
    const targetItem = chat.history[targetHistoryIndex][targetMessageIndex]

    targetItem.thoughts?.forEach((thought) => {
      if (thought.interrupted) thought.interrupted = false
    })

    const data: ChatRequest = {
      conversationId: chat.id,
      resumeExecution: true,
      workflowId: targetItem.assistantId ?? undefined,
      executionId: targetItem.executionId ?? undefined,
      ...(userInput ? { resumeExecutionInput: userInput } : {}),
      ...(fileNames?.length ? { resumeExecutionFileNames: fileNames } : {}),
    } as ChatRequest

    // Leaving the stop state is optimistic; a refused resume puts it back.
    const previousStatus = targetItem.executionStatus
    const previousStopKind = targetItem.stopKind
    if (targetItem.stopKind) {
      targetItem.stopKind = null
      targetItem.executionStatus = WORKFLOW_STATUSES.RUNNING
    }

    const send = async (historyIndex: number, messageIndex: number) => {
      // Take the item from the store: the proxied entry, not the plain object that was pushed.
      const historyItem = chat.history[historyIndex][messageIndex]
      const startTime = new Date()
      try {
        await chatGenerationStore._sendRequest(chat, historyIndex, messageIndex, data)
      } catch (error: any) {
        targetItem.executionStatus = previousStatus
        targetItem.stopKind = previousStopKind
        if (userInput) chatGenerationStore._removeOptimisticTurn(historyItem, chat)
        finalizeFailedRequest(historyItem, startTime)
        toaster.error(toResumeRefusalText(error) ?? DEFAULT_ERROR_MESSAGE)
      }
    }

    if (userInput) {
      const newHistoryItem: ChatMessage = {
        role: ROLE_USER,
        request: userInput,
        requestRaw: userInput,
        createdAt: new Date().toISOString(),
        inProgress: true,
        assistantId: targetItem.assistantId,
        assistant: targetItem.assistant,
        executionId: null,
        ...(fileNames?.length ? { fileNames } : {}),
      }
      chat.history.push([newHistoryItem])
      const newHistoryIndex = chat.history.length - 1
      return send(newHistoryIndex, 0)
    }

    if (fileNames?.length) targetItem.fileNames = fileNames
    targetItem.inProgress = true
    return send(targetHistoryIndex, targetMessageIndex)
  },

  // Decides one waiting step through the conversation's decide endpoint, the same for every
  // conversation; the choice shows on the step meanwhile. The decision's own NDJSON stream answers:
  // its first line (the ack) settles the step; when the decision completes the pause, the resumed
  // turn's lines follow on that stream and render on the paused entry. A refusal clears the choice
  // and rejects.
  async decideToolCall(thoughtId: string, action: ToolCallAction): Promise<void> {
    const chat = chatsStore.currentChat
    if (!chat) return Promise.resolve()

    const found = findWaitingStep(chat, thoughtId)
    const { toolCallChoices } = chatGenerationStore
    if (!found || thoughtId in toolCallChoices || !canDecide(found.turn)) {
      return Promise.resolve()
    }

    toolCallChoices[thoughtId] = action
    const controller = ref(new AbortController())
    resetEpoch.streamStarted(chat.id)
    try {
      // With no events stream open, the state read opens it for a waiting reply: its decisions follow
      if (!conversationEventsStore.isAttached(chat.id)) {
        await conversationEventsStore.refreshState(chat)
      }
      let ack: Awaited<ReturnType<typeof peelFirstLine>>
      try {
        const item = await waitForDecision(chat.id, found.waiting, found.step)
        if (!item) throw new Error(NO_PENDING_DECISION_MESSAGE)
        const answer = await decideWithRetry(chat.id, item.item_id, action, controller)
        ack = await readDecideAck(answer)
        settleDecision(chat, ack.line.context.decision)
      } catch (error) {
        // Closes a decide stream left open by a refused or unreadable answer
        controller.abort()
        delete toolCallChoices[thoughtId]
        toaster.error([decideErrorMessage(error)].find(Boolean) ?? DEFAULT_ERROR_MESSAGE)
        if (staleAfterResetText(error)) {
          // The reset ended the stream's session: the reload reads the state and listens again
          conversationEventsStore.detach(chat.id)
          await readChatAfterRefusal(chat.id, error)
        }
        throw error
      }
      delete toolCallChoices[thoughtId]

      // Ack-only: the pause still waits for other decisions, nothing follows
      if (ack.done || ack.line.last === true) return Promise.resolve()

      // The decision completed the pause: the resumed turn streams onto the paused entry
      const entry = found.turn
      entry.inProgress = true
      sendEnded.forget(entry)
      chatGenerationStore.chatAbortControllers[chat.id] = controller
      await chatGenerationStore._dispatchResponse(ack.reader, entry, chat, new Date())
      return Promise.resolve()
    } finally {
      if (chatGenerationStore.chatAbortControllers[chat.id] === controller) {
        delete chatGenerationStore.chatAbortControllers[chat.id]
      }
      resetEpoch.streamEnded(chat.id)
      conversationEventsStore.settleState(chat)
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

    const { endpoint, requestData, method } = chatGenerationStore._prepareRequestData(
      chat,
      entityId,
      data
    )

    const abortController = ref(new AbortController())
    const startTime = new Date()

    chatGenerationStore.chatAbortControllers[chat.id] = abortController
    resetEpoch.streamStarted(chat.id)
    try {
      sendEnded.forget(historyItem)

      // Handle file conversion if needed (legacy support) - only for non-workflow chats
      if (!chat.isWorkflow && requestData.file) {
        requestData.file_name = requestData.file.name
        requestData.file = await fileToBase64(requestData.file)
      }

      let reader: ReadableStreamDefaultReader | Response

      try {
        reader = await api.stream(
          endpoint,
          requestData,
          abortController,
          method ?? 'POST',
          ...resumeStreamArgs(data)
        )
      } catch (error: any) {
        // The send carried the whole turn: one state read settles what the chat shows next
        conversationEventsStore.settleState(chat)
        // pendingRename (set synchronously in _updateChatNameIfNeeded, before this
        // request ever started) is only ever cleared by the rename poll — which is
        // kicked off from _handleStreamResponse and never runs on this failure path.
        // Without this, a failed first message leaves the sidebar stuck on the
        // assistant-name placeholder forever instead of showing the optimistic name.
        chatGenerationStore._clearPendingRenameForFirstMessage(chat, historyIndex, messageIndex)

        if (applyAuthGate(historyItem, error, startTime)) return

        // A workflow resume reports a refusal itself (one toast, no error text in the turn).
        // Only a 4xx answer is a refusal; a network or 5xx failure takes the ordinary error path.
        if (
          data.resumeExecution &&
          error?.name !== ABORT_ERROR &&
          isClientErrorStatus(error?.status)
        )
          throw error

        await chatGenerationStore._handleRequestError(historyItem, error, startTime, chat)
        return
      }

      // The send is accepted at its first stream response without an old-runtime refusal; a send that
      // carried files then ends the old-runtime lock of its chat
      const onAccepted = () => {
        // The pick this send carried is stored with the turn, unless another pick came after it
        if (data.llmModel !== undefined && data.llmModel === (chat.llmModel ?? null)) {
          chatsStore.clearModelPickedHere(chat.id)
        }
        if (data.file_names?.length) clearOldRuntimeLock(chat.id)
      }

      try {
        await chatGenerationStore._dispatchResponse(
          reader,
          historyItem,
          chat,
          startTime,
          historyIndex,
          messageIndex,
          onAccepted
        )
      } finally {
        // The send carried the whole turn, ended, failed or stopped: one state read settles the chat
        conversationEventsStore.settleState(chat)
      }
    } finally {
      resetEpoch.streamEnded(chat.id)
    }
  },

  /** Route the api.stream result to its response handler and guarantee that a failure there
   *  still reaches the failure path - otherwise `inProgress` stays true and the message spins
   *  forever (EPMCDME-14855).
   *
   *  Deliberately its own try/catch instead of extending the one around api.stream in
   *  _sendRequest: that catch runs the MCP/OAuth/GitLab/Jira/Confluence gate parsers, which only
   *  make sense for a dispatch-time rejection - routing response-handling errors through them
   *  would change their semantics. */
  async _dispatchResponse(
    reader,
    historyItem,
    chat,
    startTime,
    historyIndex,
    messageIndex,
    onAccepted
  ) {
    // The events stream does not rebuild the entry while this stream feeds it
    sendEnded.feed(historyItem)
    try {
      await chatGenerationStore._readDispatchedResponse(
        reader,
        historyItem,
        chat,
        startTime,
        onAccepted
      )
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

      chatGenerationStore._clearPendingRenameForFirstMessage(chat, historyIndex, messageIndex)

      try {
        await chatGenerationStore._handleRequestError(historyItem, error, startTime, chat)
      } catch (secondaryError) {
        console.error(secondaryError)
        if (historyItem.a2uiAction) {
          finalizeFailedRequest(historyItem, startTime)
        } else {
          chatGenerationStore._finalizeUnusableResponse(historyItem, startTime)
        }
      }
    } finally {
      sendEnded.unfeed(historyItem)
    }
  },

  /** Reads a dispatched response, a plain one or a stream, and tells `onAccepted` once the send is accepted */
  async _readDispatchedResponse(reader, historyItem, chat, startTime, onAccepted) {
    if (!(reader instanceof Response)) {
      await chatGenerationStore._handleStreamResponse(
        reader,
        historyItem,
        chat,
        startTime,
        onAccepted
      )
      return
    }
    const accepted = await chatGenerationStore._handleNonStreamResponse(
      reader,
      historyItem,
      chat,
      startTime
    )
    if (accepted) onAccepted?.()
  },

  _prepareRequestData(chat, entityId, data) {
    if (!chat.isWorkflow) {
      return {
        // One send for every conversation: the backend picks who handles the addressed assistant
        endpoint: `v1/conversations/${encodeURIComponent(chat.id)}/messages`,
        // Unconditional capability declaration: without it the backend never
        // hands the agent the A2UI tool for this turn (spec §5).
        requestData: { ...data, assistant_id: entityId, a2uiSupportedCatalogs: [CATALOG_ID] },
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

  async _handleRequestError(historyItem, error, startTime, chat) {
    // A workspace refusal (old runtime, sync limit) reads like a listed refusal: the typed text goes
    // back, and an old runtime locks the workspace of this chat until it is restarted
    const workspaceRefusal = parseWorkspaceRefusal(error)
    const workspaceText = workspaceSendRefusalText(workspaceRefusal)
    if (workspaceRefusal?.kind === 'old_runtime' && chat) {
      setOldRuntimeLock(chat.id)
    }
    // An interactive answer from a tab that outlived a reset: the backend's text, then the chat as
    // it is now (it has no typed text to give back)
    const stale = staleAfterResetText(error)
    if (stale && chat && historyItem.a2uiAction) {
      chatGenerationStore._removeOptimisticTurn(historyItem, chat)
      toaster.error(stale)
      finalizeFailedRequest(historyItem, startTime)
      // The reset ended the stream's session: the reload reads the state and listens again
      conversationEventsStore.detach(chat.id)
      await readChatAfterRefusal(chat.id, error)
      return
    }
    // A listed refusal leaves nothing of the send behind: no turn, the typed text back in the
    // prompt and the reason under it. A tab that outlived a reset is one: it gets the backend's text,
    // then the chat as it is now.
    const refusal = stale ?? workspaceText ?? sendRefusalText(error)
    if (refusal && chat) {
      chatGenerationStore._removeOptimisticTurn(historyItem, chat)
      sendRefusalStore.byChat[chat.id] = {
        text: refusal,
        message: historyItem.request ?? '',
        messageRaw: historyItem.requestRaw ?? '',
        fileNames: historyItem.fileNames ?? [],
      }
      finalizeFailedRequest(historyItem, startTime)
      await readChatAfterRefusal(chat.id, error)
      return
    }
    const errorText = chatGenerationStore._handleGenerationStreamError(error)
    // A rejected A2UI submission has its own retry affordance — the surface
    // re-activates (or can be re-unlocked via Edit). Remove the optimistic chip turn
    // entirely rather than nulling its structured answer (which would leave a stray
    // plain-text ghost message), and surface the error via a toast instead.
    if (historyItem.a2uiAction) {
      chatGenerationStore._removeOptimisticTurn(historyItem, chat)
      toaster.error(errorText)
      // Finalized even when no history holds the turn any more
      finalizeFailedRequest(historyItem, startTime)
      return
    }
    historyItem.response = errorText
    historyItem.loginUrl = error?.error?.login_url ?? error?.login_url
    clearAuthPrompts(historyItem)
    finalizeFailedRequest(historyItem, startTime)
    markTurnFailed(historyItem)
  },

  /** Remove an optimistically-added turn (by identity) from the current chat, and
   *  drop its group if it becomes empty. Used to roll back a failed A2UI
   *  submission cleanly. */
  _removeOptimisticTurn(historyItem: ChatMessage, chat = chatsStore.currentChat): void {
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
      refreshWorkspaceFor(chat.id, { throttled: false })
      return false
    }

    const endTime = new Date()
    // Only a response with generated text is the backend taking the send
    let accepted = false

    try {
      const data = await reader.json()
      if (data.generated?.trim()) {
        accepted = true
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
        refreshWorkspaceFor(chat.id, { throttled: false })
      }
    } catch (error) {
      console.error('Failed to parse response JSON:', error)
      // inProgress is only cleared once a response is read, so swallowing this would leave the
      // message spinning. Let _dispatchResponse route it to the failure path (EPMCDME-14855).
      throw error
    }

    if (chat.isWorkflow) chatsStore.getChat(chat.id)
    return accepted
  },

  _finalizeUnusableResponse(historyItem, startTime) {
    historyItem.response = DEFAULT_ERROR_MESSAGE
    finalizeFailedRequest(historyItem, startTime)
    markTurnFailed(historyItem)
  },

  async _handleStreamResponse(reader, historyItem, chat, startTime, onAccepted) {
    const response = await chatGenerationStore._handleGenerationStream(
      historyItem,
      reader,
      chat.isWorkflow,
      chat.id,
      startTime,
      onAccepted
    )
    // A stopped stream with no text (a pausing run made only of steps) would otherwise keep the
    // stream set and Allow/Deny inactive: this ends the inactive window (spec rule 4).
    if (response?.aborted) historyItem.stream = null

    const endTime = new Date()
    const serverDuration = extractServerDuration(response)
    const hasCompletedTurn = Boolean(
      response?.last || response?.generated || response?.capturedStreamText
    )

    // A2UI-only responses have no text but still need "Processed in", and their terminal chunk
    // carries `last`. A stream that ended without a terminal chunk (server-side cut, proxy timeout)
    // never finished, so it stays unlabelled.
    if (hasCompletedTurn) {
      chatGenerationStore._finalizeStoppedTurn(
        historyItem,
        response,
        serverDuration ?? (endTime.getTime() - startTime.getTime()) / MS_PER_SECOND
      )
    } else {
      applyStreamedResponse(historyItem, response)
      if (chat.isWorkflow) preserveClosedWorkflowStream(historyItem)
    }

    if (chat.isWorkflow) {
      await finalizeWorkflowTurn(response, historyItem, chat, (item) =>
        chatGenerationStore._finishThoughts(item)
      )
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
    if (hasCompletedTurn && chatGenerationStore._isCleanTerminal(response, historyItem, chat)) {
      chatGenerationStore._completeCleanTurn(chat, historyItem)
    } else if (hasCompletedTurn || response?.aborted) {
      // A stopped, failed, aborted or paused stream end: the turn may have written files
      refreshWorkspaceFor(chat.id, { throttled: false })
    }

    return response
  },

  // A terminal chunk ends the turn cleanly unless it failed (`execution_error` or an error thought),
  // was aborted, the user stopped the generation, or an assistant turn ended on a pause the user
  // decides (waiting steps): that turn resumes and finalizes on its own end. A workflow interrupt
  // still counts as a finished response.
  _isCleanTerminal(terminal, historyItem, chat) {
    const isFailedTurn = Boolean(terminal?.execution_error || terminal?.thought?.error)
    const isPausedOnUser =
      !chat.isWorkflow && collectDecidableSteps(historyItem.thoughts).length > 0
    return !isFailedTurn && !terminal?.aborted && !historyItem.generationStopped && !isPausedOnUser
  },

  // A clean finish with nothing to show is an empty-answer failure (EPMCDME-17345), not a response.
  // A file-only answer has no text yet: its file names arrive with the post-stream refresh, so an
  // otherwise-empty turn is neither shown as failed nor retryable until that check has finished.
  async _completeCleanTurn(chat, historyItem) {
    // A turn may have written files to the open workspace: list them again, without waiting for it
    refreshWorkspaceFor(chat.id, { throttled: false })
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
    isWorkflow: boolean,
    chatId?: string,
    startTime?: Date,
    onAccepted?: () => void
  ): Promise<any> {
    historyItem.stream = new Stream()
    const state: StreamDrainState = {
      chatId,
      cachedValue: '',
      response: {},
      receivedFinalChunk: false,
      notificationTimeoutId: null,
      startTime,
    }
    // A stream that reaches its end without a refusal was accepted too
    let accepted = false
    const accept = () => {
      if (accepted) return
      accepted = true
      onAccepted?.()
    }

    while (true) {
      try {
        // biome-ignore lint/performance/noAwaitInLoops: stream chunks must be read in order
        const { done, value } = await reader.read()

        if (done) break

        // Keep draining the reader to `done` even after the final chunk is
        // received, so the HTTP response completes normally server-side and
        // any server-side response.background hook (e.g. FastAPI
        // BackgroundTasks) reliably runs.
        if (!state.receivedFinalChunk) {
          await chatGenerationStore._processStreamChunk(historyItem, value, state)
          // A refusal in the first response throws above and keeps the lock
          accept()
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

    accept()
    chatGenerationStore._clearWaitingNotification(historyItem)
    return chatGenerationStore._endedStream(historyItem, reader, isWorkflow, state)
  },

  // A send or decide stream that closes without `last` is a stop, or a turn that goes on (the rest
  // comes on `/events`): the entry stays in progress, its empty live buffer does not stand in for the
  // turn's text, and the chat's state settles it (`keptEntries`)
  _endedStream(historyItem, _reader, isWorkflow, state) {
    if (state.receivedFinalChunk || isWorkflow) return state.response
    const stream = historyItem.stream as Stream | null
    if (stream && !stream.getStream() && !stream.streamBuffer) {
      stream.finish()
      historyItem.stream = null
    }
    keptEntries.mark(historyItem, state.startTime ?? new Date(), state.chatId)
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
      state.cachedValue + value,
      state.chatId
    )

    chatGenerationStore._clearWaitingNotification(historyItem, state.notificationTimeoutId!)
    state.notificationTimeoutId = chatGenerationStore._scheduleWaitingNotification(historyItem)

    if (finalChunk) {
      // Its turn's later frames on the events stream do not reopen the entry
      sendEnded.mark(historyItem)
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
    const { fresh } = chatGenerationStore._takeLocalFrames(historyItem, chunkObjects, state.chatId)
    const frames =
      state.chatId && conversationPlacement.isClosedPreStop(state.chatId, historyItem.entryKey)
        ? clampStoppedFrames(fresh)
        : fresh
    applyThoughtChunks(historyItem, frames)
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
    value: string,
    chatId?: string
  ): Promise<{ finalChunk: any; incompleteChunk: string | null }> {
    const { chunkObjects, incompleteChunk } = streamChunkToObject(value)
    const { fresh, last } = chatGenerationStore._takeLocalFrames(historyItem, chunkObjects, chatId)
    // The same applier as the events stream; send lines carry no origin. The turn ends on its
    // `last` line even when the events stream applied that frame first.
    const frames =
      chatId && conversationPlacement.isClosedPreStop(chatId, historyItem.entryKey)
        ? clampStoppedFrames(fresh)
        : fresh
    const finalChunk = chatGenerationStore._applyFrames(historyItem, frames) ?? last
    // A batch that ends the turn is refetched by the turn's end, not throttled
    if (chatId && fresh.length && !finalChunk) refreshWorkspaceFor(chatId, { throttled: true })

    return { finalChunk, incompleteChunk }
  },

  /**
   * The send or decide stream's lines to apply to its entry: a line whose `frame_id` the entry
   * already holds (the events stream brought it first) is skipped, a line without one is applied.
   * A line's `history_ref` keys the entry in its chat, a keep-alive line's included. `last` is the
   * turn's end line, read before the skip.
   */
  _takeLocalFrames(historyItem, frames, chatId) {
    const ref = (frames as Array<{ history_ref?: HistoryRef | null } | null>).find(
      (frame) => frame?.history_ref
    )?.history_ref
    const lines = takeSendFrames(frames, { withoutGateway: true })
    sendEnded.noteLine(historyItem)
    if (ref && chatId && !conversationPlacement.keyEntry(chatId, historyItem, ref)) {
      // The stream still renders on its own entry
      console.warn('Stream history_ref held by another entry', ref)
    }
    return {
      fresh: appliedFrames.take(historyItem, lines, { requireId: false }),
      last: lines.find((line) => line.last) ?? null,
    }
  },

  /** Empty what `_applyFrames` built, before the frames are applied again from the turn's start.
   *  The inverse of _applyFrames: keep the two lists equal. */
  _clearFrames(historyItem: ChatMessage): void {
    chunkAnswered.delete(historyItem)
    historyItem.response = ''
    historyItem.thoughts = []
    historyItem.a2uiEnvelopes = []
    historyItem.stream?.clear()
  },

  /** Apply parsed stream frames to a turn; returns the terminal frame, or null when none is `last`.
   *  `source` (the events item's origin) tags new thoughts; omitted (the send stream), none is set. */
  _applyFrames(historyItem: ChatMessage, frames: any[], source?: FrameOrigin): any {
    for (const [index, chunk] of frames.entries()) {
      if (chunk.a2ui) {
        // A2UI envelopes stream after the turn's text chunks (2-3 per surface);
        // accumulate them in arrival order for the renderer's replay.
        if (!historyItem.a2uiEnvelopes) historyItem.a2uiEnvelopes = []
        historyItem.a2uiEnvelopes.push(chunk.a2ui)
      } else if (chunk.thought) {
        chatGenerationStore._handleThought(historyItem, chunk.thought, source)
      } else if (historyItem.stream) {
        historyItem.stream.push(chunk.generated_chunk ?? '')
      } else if (chunk.generated_chunk) {
        chunkAnswered.add(historyItem)
        historyItem.response = (historyItem.response ?? '') + chunk.generated_chunk
      }

      // Termination is decided by the chunk's `last` flag alone, independently of what the
      // chunk carries — a terminal chunk that also holds an A2UI envelope still ends
      // the stream.
      if (chunk.last) {
        const streamRef = historyItem.stream as Stream | null
        const capturedStreamText = (streamRef?.stream ?? '') + (streamRef?.streamBuffer ?? '')
        historyItem.stream?.finish()
        historyItem.inProgress = false
        // The answer is the last frame's `generated` (§7.3)
        setAnswer(historyItem, chunk, streamRef, source, !!capturedStreamText)

        // A terminal chunk can report a failed generation (`success: false` and/or an
        // `execution_error` code) while still looking like a normal completion. Surface it
        // here — termination itself stays keyed on `last` alone.
        surfaceTerminalChunkError(historyItem, chunk as StreamChunk)

        // Past the final chunk only the thoughts of further waiting steps apply (spec rule 1)
        applyThoughtChunks(historyItem, frames.slice(index + 1), source)
        return capturedStreamText ? { ...chunk, capturedStreamText } : chunk
      }
    }

    return null
  },

  /** Classify the terminal chunk by the backend's `success` × `execution_error` outcome matrix.
   *  A missing `success` is not a failure (hedged/A2A responses omit it); an `execution_error`
   *  code is a failure on its own (AIToolsAgent reports it without flipping `success`).
   *  The message shown is the backend's short `agent_error.message`, else the generic default;
   *  a `resume_refused` chunk shows its `error_details.message` first.
   *  `generated` is never used as error text: after partial output it holds the model's own answer. */
  _classifyTerminalChunk(chunk) {
    const executionError = chunk.execution_error ?? ''
    if (chunk.success !== false && executionError === '') {
      return { isError: false, errorText: null }
    }
    const refusal = executionError === RESUME_REFUSED ? chunk.error_details?.message : undefined
    return {
      isError: true,
      errorText: [refusal, chunk.agent_error?.message].find(Boolean) ?? DEFAULT_ERROR_MESSAGE,
    }
  },

  _handleThought(historyItem: ChatMessage, thought: Partial<Thought>, source?: FrameOrigin): void {
    if (!historyItem.thoughts) historyItem.thoughts = []

    const existingThought = findThought(historyItem.thoughts, thought.id!)

    if (existingThought && isProtectedFrom(existingThought, source)) return

    stampSource(thought, source)

    if (
      existingThought &&
      source === 'gateway' &&
      existingThought.source !== 'gateway' &&
      !isBackgroundStep(existingThought)
    ) {
      takeOverThought(existingThought, thought)
    } else if (existingThought) {
      mergeThought(existingThought, thought, source)
    } else {
      stripUntrustedBackgroundMeta(thought, source)
      const existingParentThought = findParentThought(historyItem.thoughts, thought, source)

      if (existingParentThought) {
        existingParentThought.children = existingParentThought.children ?? []
        existingParentThought.children.push(thought as Thought)
      } else {
        chatGenerationStore._finishThoughts(historyItem)
        historyItem.thoughts.push(thought as Thought)
      }
      adoptEarlyChildren(historyItem, thought.id!)
    }
  },

  /**
   * A thought already applied from another stream takes the events origin, its content untouched;
   * a gateway thought keeps its gateway origin
   */
  _stampProvenance(
    historyItem: ChatMessage,
    thought: Partial<Thought>,
    origin?: FrameOrigin
  ): void {
    const existing = findThought(historyItem.thoughts ?? [], thought.id!)
    if (existing && origin && existing.source !== origin && !isProtectedFrom(existing, origin)) {
      stampSource(existing, origin)
    }
  },

  _findThought(thoughts: Thought[], targetId: string): Thought | null {
    return findThought(thoughts, targetId)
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

  // The one end of a turn that is over: the stream path and a kept entry that settles as a stop
  _finalizeStoppedTurn(historyItem: ChatMessage, response: any, processingSeconds: number): void {
    historyItem.processingTime = processingSeconds
    applyStreamedResponse(historyItem, response)
    historyItem.inProgress = false
    historyItem.stream = null
    chatGenerationStore._finishThoughts(historyItem)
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

// A kept entry (its send or decide stream ended without `last`) that the chat's state says is over
// ends as a stop does, labelled with the time since its turn started
keptEntries.onSettle((entry, startTime, chatId) => {
  // A rebuilt entry's replayed text can still sit in the stream buffer, not yet drained
  const streamRef = entry.stream as Stream | null
  const capturedText = (streamRef?.stream ?? '') + (streamRef?.streamBuffer ?? '')
  const ended = chatGenerationStore._handleGenerationAbort(entry, null as never, false)
  chatGenerationStore._finalizeStoppedTurn(
    entry,
    { ...ended, generated: entry.response ? undefined : capturedText || ended.generated },
    (Date.now() - startTime.getTime()) / MS_PER_SECOND
  )
  if (chatId) refreshWorkspaceFor(chatId, { throttled: false })
})
