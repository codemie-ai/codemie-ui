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

import { proxy } from 'valtio'

import {
  CHAT_POLL_INTERVAL_MS,
  DEFAULT_CHAT_FOLDER,
  MAX_CHAT_POLL_ATTEMPTS,
} from '@/constants/chats'
import {
  isChatActiveWorkflowStatus,
  WORKFLOW_FINAL_STATUSES,
  WORKFLOW_STATUSES,
} from '@/constants/workflows'
import { router } from '@/hooks/useVueRouter'
import { asksLiveState } from '@/pages/chat/hooks/chatKindPolicy'
import {
  AssistantFolderDeleteAction,
  AssistantFolderDeleteResponse,
  AssistantFolderListItem,
  ChatExportFormat,
  RecentChat,
  SearchResultItem,
} from '@/types/chats'
import {
  ChatFolder,
  ChatListItem,
  ChatMetrics,
  Conversation,
  FeedbackSubmission,
  FolderListItem,
} from '@/types/entity'
import { LLMRouterOption, ModelOption } from '@/types/entity/configuration'
import { AssistantData, MessageStatus } from '@/types/entity/conversation'
import api, { DEFAULT_ERROR_MESSAGE, sanitizeFileName } from '@/utils/api'
import { findTurnInChat, resolveServerHistoryIndex, transformChatBEtoFE } from '@/utils/chatHelpers'
import {
  chatContextOverrideKey,
  chatSkillsKey,
  removeChatStorage,
  sweepOrphanedChatKeys,
} from '@/utils/chatStorageUtils'
import { isSessionStopped } from '@/utils/codeminionChat'
import { readLive } from '@/utils/codeminionChatContract'
import { clearSharedFileGrants, setSharedFileGrants } from '@/utils/sharedFileGrants'
import storage from '@/utils/storage'
import toaster from '@/utils/toaster'
import { getRootPath } from '@/utils/utils'
import { getStopKind, getStopNodeName } from '@/utils/workflowStopPayload'

import { appInfoStore } from './appInfo'
import { codeMinionsEnabledWhenReady } from './codeMinionsFlag'
import { conversationEventsStore } from './conversationEvents'
import { conversationStateStore } from './conversationState'
import { moveOrderStore } from './moveOrder'
import { pinOrderStore } from './pinOrder'
import { premiumModelTipStore } from './premiumModelTip'
import { recentChatsStore } from './recentChats'
import { resetEpoch } from './resetEpoch'
import { responseReadyStore } from './responseReady'
import { sendRefusalStore } from './sendRefusal'
import { userStore } from './user'
import {
  getChatBEMessageIndex,
  transformChatListItemDTOs,
  transformFolderListItemsDTOs,
} from './utils/chats'
import { HISTORY_READ_TIMEOUT_MS, withDeadline } from './utils/deadline'
import { workflowExecutionsStore } from './workflowExecutions'

type HistoryMessage = Conversation['history'][number][number]

/**
 * Merges a GET turn that has no response into a local turn that already holds streamed text.
 * A terminal status is authoritative, but a lagging running status must not revive a finished
 * turn. Replacing thoughts is safe here only because no live stream owns them (the caller
 * returns earlier for those) and only when GET has some: an empty list would erase the tree.
 */
type HistoryThought = NonNullable<HistoryMessage['thoughts']>[number]

// Same outcome as the hydrate (normaliseThought in chatHelpers): a thought still running when
// the turn ended stops spinning, and it is aborted unless the run succeeded. chatGeneration's
// finishThoughts is not reused: chatGeneration imports this store.
const finishLocalThoughts = (thoughts: HistoryThought[] | undefined, aborted: boolean): void => {
  thoughts?.forEach((thought) => {
    if (thought.in_progress) {
      thought.in_progress = false
      if (aborted) thought.aborted = true
    }
    finishLocalThoughts(thought.children, aborted)
  })
}

const KNOWN_WORKFLOW_STATUSES = new Set<string>(Object.values(WORKFLOW_STATUSES))

// Status and stop kind always change together; the stop payload is the fresh response.
const applyExecutionStatus = (existing: HistoryMessage, fresh: HistoryMessage): void => {
  existing.executionStatus = fresh.executionStatus
  const freshKind = getStopKind(fresh.executionStatus, fresh.response)
  // Without a fresh payload the kind is not known: keep the previous one, never read streamed text.
  existing.stopKind = fresh.response ? freshKind : freshKind && (existing.stopKind ?? freshKind)
  // The step name travels with the kind: taken from the fresh payload, kept while there is none.
  existing.stopNodeName = fresh.response
    ? getStopNodeName(fresh.executionStatus, fresh.response)
    : freshKind && (existing.stopNodeName ?? null)
}

const mergeEmptyResponseTurn = (existing: HistoryMessage, fresh: HistoryMessage): void => {
  const hasFreshThoughts = Boolean(fresh.thoughts?.length)
  if (fresh.executionStatus && WORKFLOW_FINAL_STATUSES.includes(fresh.executionStatus)) {
    applyExecutionStatus(existing, fresh)
    existing.inProgress = false
    if (hasFreshThoughts) existing.thoughts = fresh.thoughts
    else
      finishLocalThoughts(existing.thoughts, fresh.executionStatus !== WORKFLOW_STATUSES.SUCCEEDED)
  } else if (isChatActiveWorkflowStatus(fresh.executionStatus)) {
    if (!existing.inProgress) return
    applyExecutionStatus(existing, fresh)
    if (hasFreshThoughts) existing.thoughts = fresh.thoughts
  } else {
    // No status, Not Started or unknown: a lagging GET must not end a chat-active turn; the
    // next poll retries. A known non-active status (NEEDS_TRIAGE) ends the spinner but stays
    // on the turn, and so does nothing on a turn without an active status.
    const isKnownStatus = KNOWN_WORKFLOW_STATUSES.has(fresh.executionStatus ?? '')
    if (!isKnownStatus && isChatActiveWorkflowStatus(existing.executionStatus)) return
    applyExecutionStatus(existing, fresh)
    existing.inProgress = false
    finishLocalThoughts(existing.thoughts, true)
  }
}

const mapConversationUpdatePayload = (data: Partial<Conversation>) => {
  const payload: Record<string, unknown> = {}

  Object.entries(data).forEach(([key, value]) => {
    switch (key) {
      case 'llmModel':
        payload.llm_model = value
        break
      case 'enableImageGeneration':
        payload.enable_image_generation = value
        break
      case 'imageGenerationModel':
        payload.image_generation_model = value
        break
      case 'toolCallPolicy':
        payload.tool_call_policy = value
        break
      default:
        payload[key] = value
    }
  })

  return payload
}

const LAST_CHAT_ID = 'last-chat-id'
const chatPollTimeouts = new Map<string, ReturnType<typeof setTimeout>>()
/** The live poll chain of each chat: a chain whose token was replaced or deleted (Stop, delete) is stale */
const chatPollTokens = new Map<string, object>()

// A turn that is still streaming, OR one that finalized into an auth gate. The gate fields
// (gitlab/jira/confluence/mcp) are reconstructed client-side from a `*_connect_required` /
// `authentication_required` error and are never persisted, so a late `getChat` refetch would
// return a gate-less history and silently drop the prompt the user still has to act on.
const isMessagePending = (message: any): boolean =>
  Boolean(
    message.inProgress ||
      message.gitlabAuthPrompt ||
      message.jiraAuthPrompt ||
      message.confluenceAuthPrompt ||
      message.mcpAuthPromptRows?.length
  )

const isChatPending = (chat?: Pick<Conversation, 'history'> | null): boolean =>
  chat?.history.some((messages: any[]) => messages.some(isMessagePending)) ?? false

// Only a reply still streaming: an auth-prompt-only entry is pending but has nothing to poll.
const hasInProgressMessage = (chat?: Pick<Conversation, 'history'> | null): boolean =>
  chat?.history.some((messages: any[]) => messages.some((message) => message.inProgress)) ?? false

/** A turn that failed here and is not saved: the fetched history, being shorter, would drop it */
const keepsFailedLocalTurnOver = (
  existing: Conversation | undefined | null,
  fetched: Pick<Conversation, 'history'>
): boolean => {
  const lastTurn = existing?.history[existing.history.length - 1]
  return (
    !!existing &&
    !existing.isWorkflow &&
    !!lastTurn?.some((message: any) => message.status === MessageStatus.Error) &&
    fetched.history.length < existing.history.length
  )
}

/** `setOpenChat` keeps the cached transcript over the fetched one: a turn in progress, or an unsaved failed turn */
const keepsCachedHistory = (
  existing: Conversation | undefined | null,
  fetched: Pick<Conversation, 'history'>
): boolean => isChatPending(existing) || keepsFailedLocalTurnOver(existing, fetched)

const clearPollTimer = (id: string): void => {
  if (chatPollTimeouts.has(id)) {
    clearTimeout(chatPollTimeouts.get(id))
    chatPollTimeouts.delete(id)
  }
}

const getAssistantFolderChats = (chats: ChatListItem[], assistantId: string) =>
  chats.filter(
    (chat) =>
      (chat.initialAssistantId === assistantId ||
        (!chat.initialAssistantId && chat.assistantIds?.includes(assistantId))) &&
      !chat.folder &&
      !chat.isWorkflow &&
      chat.importSource == null &&
      !chat.pinned
  )

const deleteConversations = (conversationIds: string[]) =>
  Promise.all(conversationIds.map((id) => api.delete(`v1/conversations/${id}`)))

const parseAssistantFolderDeleteResponse = async (
  response: Response,
  fallback: AssistantFolderDeleteResponse
) => {
  if (typeof response.text === 'function') {
    const responseBody = await response.text()
    return responseBody.trim()
      ? (JSON.parse(responseBody) as AssistantFolderDeleteResponse)
      : fallback
  }
  return typeof response.json === 'function'
    ? ((await response.json()) as AssistantFolderDeleteResponse)
    : fallback
}

const deleteRegisteredAssistantFolder = async (
  assistantId: string,
  action: AssistantFolderDeleteAction,
  fallback: AssistantFolderDeleteResponse
): Promise<AssistantFolderDeleteResponse | null> => {
  try {
    const response = await api.delete(
      `v1/assistant-folders/${encodeURIComponent(assistantId)}`,
      undefined,
      { params: { remove_conversations: true }, skipErrorHandling: true }
    )
    const deleted = await parseAssistantFolderDeleteResponse(response, fallback)
    // Both actions delete the chats. They differ only in whether the emptied folder stays
    // listed, which the backend cannot decide for us: its folders are derived from the chats,
    // so once the chats are gone the folder is gone too unless the sidebar keeps showing it.
    return { ...deleted, folder_deleted: action === 'delete_folder_and_chats' }
  } catch (error) {
    if (error instanceof Response && error.status === 404) return null
    toaster.error('Failed to delete assistant folder')
    throw error
  }
}

const getFallbackAssistantFolder = (
  assistantId: string,
  chats: ChatListItem[]
): AssistantFolderListItem => {
  const firstChat = chats[0]
  const assistantIndex = firstChat?.assistantIds?.indexOf(assistantId) ?? -1
  return {
    assistant_id: assistantId,
    name:
      (assistantIndex >= 0 ? firstChat?.assistantNames?.[assistantIndex] : undefined) ??
      firstChat?.assistantNames?.[0] ??
      assistantId,
    icon_url: firstChat?.iconUrl,
  }
}

interface MoveChatToFolderOptions {
  successMessage?: string
}

interface NewChatParams {
  assistantId: string
  folder: string
  isWorkflow: boolean
}

let chatsAndFoldersRefreshCount = 0
let modelListsRequestId = 0

const refreshChatsAndFolders = async () => {
  chatsAndFoldersRefreshCount += 1
  chatsStore.isChatsAndFoldersRefreshing = true
  try {
    const results = await Promise.allSettled([chatsStore.getFolders(), chatsStore.getChats()])
    const rejectedResult = results.find((result) => result.status === 'rejected')
    if (rejectedResult) throw rejectedResult.reason
  } finally {
    chatsAndFoldersRefreshCount -= 1
    chatsStore.isChatsAndFoldersRefreshing = chatsAndFoldersRefreshCount > 0
  }
}

export interface ChatsStoreType {
  // State
  metrics: ChatMetrics | null
  isChatsLoading: boolean
  chats: ChatListItem[]
  chatFolders: FolderListItem[]
  assistantFolders: AssistantFolderListItem[]
  currentChat: Conversation | null
  openedChatsHistory: Conversation[]
  abortControllers: Record<string, AbortController>
  isInitialDataFetched: boolean
  isChatsAndFoldersRefreshing: boolean
  isMovingChatsToFolder: boolean
  isNewChat: boolean
  newChatParams: NewChatParams | null
  filteredModels: ModelOption[]
  filteredRouters: LLMRouterOption[]
  filteredModelsProjectId: string | null
  loading: boolean
  error: string | null

  // Chat management methods
  getLastChat(): string | null
  getChats(): Promise<ChatListItem[]>
  findChat(id: string): ChatListItem | undefined
  getChat(id: string, options?: { saveAsRecent?: boolean }): Promise<Conversation>
  /** `onlyIfStillShown`: resolves `undefined`, with no side effect, when the chat is no longer shown */
  getChat(
    id: string,
    options: { saveAsRecent?: boolean; onlyIfStillShown: true }
  ): Promise<Conversation | undefined>
  /**
   * Reads a chat that need not be shown and puts the server's history into its cached entry. Unlike
   * `getChat` it selects nothing, saves no last chat and starts no poll.
   */
  readUnshownChat(chatId: string): Promise<Conversation>
  /** Resolves once the pending save of the chat has settled, or its time limit has passed */
  awaitPendingSave(chatId: string): Promise<void>
  /** True while this tab holds a model pick of the chat that the server may not have stored yet */
  isModelPickedHere(chatId: string): boolean
  /** Marks the model of the chat as picked in this tab, so the next send carries it */
  markModelPickedHere(chatId: string): void
  /** Drops the "picked here" mark: the pick is stored or was sent */
  clearModelPickedHere(chatId: string): void
  pollIncompleteChat(id: string, immediate?: boolean): void
  stopChatCompletionPoll(id: string): void
  getSharedChat(token: string): Promise<Conversation>
  searchChats(query: string, signal?: AbortSignal): Promise<SearchResultItem[]>
  setOpenChat(newChat: Conversation, saveToOpenedChatsHistory?: boolean): Conversation
  clearCurrentChat(): void
  startNewChat(assistantId?: string, folder?: string, isWorkflow?: boolean): Promise<Conversation>
  createChat(): Promise<Conversation>
  createChat(assistantId?: string, folder?: string, isWorkflow?: boolean): Promise<Conversation>
  pinChat(id: string): Promise<void>
  renameChat(id: string, name: string): Promise<void>
  updateChat(id: string, data: Partial<Conversation>): Promise<any>
  updateChatWithAssistantData(assistant: any): void
  deleteChat(id: string): Promise<any>
  exportChat(format: ChatExportFormat, includeToolOutputs?: boolean): any
  shareChat(chatId: string): Promise<string | null>
  clearChatHistory(chatId: string): Promise<void>
  /**
   * The server's history wins: drops the cached one, detaches the stream and, only while the chat is
   * still shown, reads it again. Rejects when that read fails.
   */
  takeServerHistory(chatId: string): Promise<void>
  deleteAllConversations(): Promise<void>
  exportConversationAIMessage(
    chatId: string,
    historyIndex: number,
    messageIndex: number,
    format: string
  ): Promise<any>
  updateChatListItem(newChatListItem: Partial<ChatListItem> & { id: string }): void
  refreshWorkflowExecutionIds(id: string): Promise<void>
  refreshTurnFiles(id: string, historyIndex: number, messageIndex: number): Promise<void>
  getConversationName(id: string): Promise<string | null>
  getModelsForCurrentChat(): Promise<ModelOption[]>

  // Folder management methods
  createFolder(folder: string): Promise<any>
  getFolders(): Promise<ChatFolder[]>
  getAssistantFolders(): Promise<AssistantFolderListItem[]>
  deleteAssistantFolder(
    assistantId: string,
    action: AssistantFolderDeleteAction
  ): Promise<AssistantFolderDeleteResponse>
  deleteChatFolder(folder: string, deleteChats?: boolean, localUpdate?: boolean): Promise<void>
  renameChatFolder(oldFolder: string, newFolder: string): Promise<void>
  moveChatToFolder(
    chatId: string,
    targetFolder: string,
    options?: MoveChatToFolderOptions
  ): Promise<void>
  moveChatsToFolder(chatIds: string[], targetFolder: string): Promise<void>

  // Additional features
  getMetrics(chatId: string): Promise<ChatMetrics>
  recognizeSpeech(
    audioBlob: Blob,
    modelName?: string,
    conversationId?: string
  ): Promise<{ message?: string }>

  // Feedback methods
  submitFeedback(
    conversationId: string,
    feedbackData: Partial<FeedbackSubmission>,
    historyIndex: number,
    messageIndex: number
  ): Promise<void>
  deleteFeedback(
    conversationId: string,
    assistantId: string,
    feedbackId: string | number,
    historyIndex: number,
    messageIndex: number
  ): Promise<void>

  // ===== Recent Chats Methods =====
  getRecentChats(): RecentChat[]
  addRecentChat(chat: Omit<RecentChat, 'openedAt'>): void
}

/** A listener that cannot reach its stream never learns the turn ended: the state is read once */
const settleStateAfterPoll = (chat: Conversation): void => {
  if (conversationEventsStore.isAttached(chat.id)) conversationEventsStore.settleState(chat)
}

/**
 * A live snapshot re-seeds the stream: it reopens on the snapshot's cursor, and the entries just
 * installed are the ones that cursor covers
 */
const reseedStreamFromPoll = (
  id: string,
  chat: Conversation,
  body: Parameters<typeof transformChatBEtoFE>[0]
): void => {
  if (!body.live || !conversationEventsStore.isAttached(id)) return
  const live = readLive(body)
  // A listener already seeded from this cursor (still connecting) is not reset on every poll tick
  if (live.cursor !== null && conversationEventsStore.lastEventId(id) === live.cursor) return
  conversationEventsStore.detach(id)
  conversationEventsStore.refreshState(chat, live).catch((error) => {
    console.error('Reading the chat state after the poll failed:', error)
  })
}

const syncPolledChatHistory = (id: string, freshChat: Conversation): void => {
  const existingChat = chatsStore.openedChatsHistory.find((chat) => chat.id === id)
  if (existingChat) {
    existingChat.history = freshChat.history
    existingChat.isInterrupted = freshChat.isInterrupted
  }
  if (chatsStore.currentChat?.id === id) {
    chatsStore.currentChat.history = freshChat.history
    chatsStore.currentChat.isInterrupted = freshChat.isInterrupted
  }
}

// The turn that just finished is the last message; an older successful reply elsewhere in the chat does not count.
// ponytail: text-less (A2UI-only) turns stay silent here; the poll payload cannot tell them from a failed turn.
const lastTurnFinishedWithResponse = (chat: Conversation): boolean => {
  const last = chat.history.at(-1)?.at(-1)
  return Boolean(
    last &&
      !last.inProgress &&
      last.response &&
      !last.generationStopped &&
      last.status !== MessageStatus.Error &&
      last.status !== MessageStatus.Interrupted
  )
}

const finalizeTimedOutPoll = (id: string, freshChat: Conversation): void => {
  freshChat.history.forEach((group) => {
    group.forEach((msg) => {
      if (msg.inProgress) msg.inProgress = false
    })
  })
  syncPolledChatHistory(id, freshChat)
}

/** Ends the spinner of the shown entry of a chat whose poll gave up and nothing else feeds it */
const clearShownInProgress = (id: string): void => {
  const shown = [
    chatsStore.openedChatsHistory.find((chat) => chat.id === id),
    chatsStore.currentChat?.id === id ? chatsStore.currentChat : null,
  ]
  shown.forEach((chat) =>
    chat?.history.forEach((group) =>
      group.forEach((msg) => {
        if (msg.inProgress) msg.inProgress = false
      })
    )
  )
}

/**
 * The events stream is live on a cursor: the transcript shown is the one that cursor covers, a poll
 * snapshot would replace it. That holds while a frame landed on an entry or the stream is connected;
 * a connected stream that goes silent is resynced by its own watchdog. A seeded cursor of a stream
 * that never connected backs nothing.
 */
const isCursorBacked = (id: string): boolean =>
  conversationEventsStore.lastEventId(id) !== null &&
  (conversationEventsStore.carriesTurns(id) || conversationEventsStore.isConnected(id))

/** A send stream started or frames landed since the request began: the snapshot is older than the live history */
const isPollSnapshotStale = (id: string, framesBefore: number): boolean =>
  conversationEventsStore.ownedLocally(id) ||
  conversationEventsStore.framesLanded(id) !== framesBefore ||
  isCursorBacked(id)

/** The events stream or a send stream of this tab follows the chat's turn: reloading it would replace it */
const isTranscriptFollowed = (id: string): boolean =>
  conversationEventsStore.carriesTurns(id) || conversationEventsStore.ownedLocally(id)

/**
 * A stale snapshot is dropped: the next attempt is scheduled, or after the last one, with no owner
 * or carrying listener left, nothing else ends the spinner.
 */
const dropPollSnapshot = (id: string, attempt: number, next: () => void): void => {
  if (attempt < MAX_CHAT_POLL_ATTEMPTS) {
    chatPollTimeouts.set(id, setTimeout(next, CHAT_POLL_INTERVAL_MS))
    return
  }
  chatPollTimeouts.delete(id)
  if (!isTranscriptFollowed(id) && !isCursorBacked(id)) clearShownInProgress(id)
}

/** A failed request is tried again while the chat is shown; the shown check is repeated when the timer fires */

/** Otherwise setOpenChat keeps a cached turn that the server no longer has */
const dropCachedHistory = (chatID: string): void => {
  chatsStore.openedChatsHistory.find(({ id }) => id === chatID)?.history.splice(0)
  if (chatsStore.currentChat?.id === chatID) chatsStore.currentChat.history.splice(0)
}

/** The model settings of a fresh read, without touching the transcript */
export const mergeModelSettings = (
  existing: Conversation,
  fresh: Pick<Conversation, 'llmModel' | 'effectiveModel'>
): void => {
  Object.assign(existing, { llmModel: fresh.llmModel, effectiveModel: fresh.effectiveModel })
  // The server's model is what the chat shows now: no local pick is left to send
  modelPickedHere.delete(existing.id)
}

/** The latest in-flight save of a chat, so a send can wait for the model it saves */
const pendingSaves = new Map<string, Promise<unknown>>()

/** Chats whose model this tab picked and the server may not have stored: only their sends carry `llm_model` */
const modelPickedHere = new Set<string>()

const runClear = async (chatID: string): Promise<void> => {
  await api.delete(`v1/conversations/${chatID}/history`)
  workflowExecutionsStore.removeExecutionsByConversationId(chatID)
  await chatsStore.takeServerHistory(chatID)
}

/**
 * `live` asks for the open turn's cursor and approvals (`include_live`); the response carries them
 * only for a chat that has a live feed.
 */
const readChatHistory = (
  id: string,
  { live = false }: { live?: boolean } = {}
): Promise<Parameters<typeof transformChatBEtoFE>[0]> =>
  withDeadline(
    async (signal) => {
      const response = await api.get(`v1/conversations/${id}`, {
        signal,
        ...(live ? { params: { include_live: true } } : {}),
      })
      return response.json()
    },
    HISTORY_READ_TIMEOUT_MS,
    `History read timed out after ${HISTORY_READ_TIMEOUT_MS} ms`
  )

/**
 * The assistants of a chat known before its read: the cached chat's, none for a workflow chat of the list.
 * Undefined when the kind is unknown (a chat opened cold).
 */
const knownAssistants = (id: string): Pick<AssistantData, 'type'>[] | undefined => {
  const cached = chatsStore.openedChatsHistory.find((item) => item.id === id)
  if (cached) return cached.assistantData
  return chatsStore.chats.find((item) => item.id === id)?.isWorkflow ? [] : undefined
}

/**
 * One read of a chat for the shown chat. A chat known to have a CodeMinion asks for its live state; any other
 * reads the plain URL. A chat of unknown kind reads plain first and, when it turns out to have a CodeMinion,
 * once more with the live state (the first render needs the saved turn and the pending approvals).
 */
const readChat = async (id: string): Promise<Parameters<typeof transformChatBEtoFE>[0]> => {
  const enabled = await codeMinionsEnabledWhenReady()
  const known = knownAssistants(id)
  if (known) return readChatHistory(id, { live: asksLiveState(known, enabled) })
  const plain = await readChatHistory(id)
  const assistants = plain.assistant_data?.map((data) => ({ type: data.assistant_type }))
  return asksLiveState(assistants, enabled) ? readChatHistory(id, { live: true }) : plain
}

const retryFailedPoll = (
  id: string,
  attempt: number,
  isLive: () => boolean,
  next: () => void
): void => {
  if (attempt >= MAX_CHAT_POLL_ATTEMPTS || chatsStore.currentChat?.id !== id) {
    chatPollTimeouts.delete(id)
    return
  }
  const timeoutId = setTimeout(() => {
    if (!isLive()) return
    if (chatsStore.currentChat?.id === id) next()
    else chatPollTimeouts.delete(id)
  }, CHAT_POLL_INTERVAL_MS)
  chatPollTimeouts.set(id, timeoutId)
}

export const chatsStore = proxy<ChatsStoreType>({
  chats: [],
  chatFolders: [],
  assistantFolders: [],
  currentChat: null,
  openedChatsHistory: [],
  metrics: null,
  isChatsLoading: false,
  isInitialDataFetched: false,
  isChatsAndFoldersRefreshing: false,
  isMovingChatsToFolder: false,
  isNewChat: false,
  newChatParams: null,
  abortControllers: {},
  filteredModels: [],
  filteredRouters: [],
  filteredModelsProjectId: null,
  loading: false,
  error: null,

  getLastChat() {
    return storage.get(userStore.user!.userId, LAST_CHAT_ID) as unknown as string
  },

  getChats: async () => {
    if (!chatsStore.isInitialDataFetched) chatsStore.isChatsLoading = true
    try {
      const response = await api.get('v1/conversations')
      const chats = transformChatListItemDTOs(await response.json())
      chatsStore.chats = chats
      const userId = userStore.user?.userId
      if (userId)
        sweepOrphanedChatKeys(
          userId,
          chats.map((c) => c.id)
        )
      // One-time backfill: a chat pinned before pinOrderStore existed has no recorded pin
      // timestamp yet. Without this, its Pinned-section position would fall back to its live
      // updateDate indefinitely, letting real activity reorder Pinned for exactly these chats.
      for (const chat of chats) {
        if (chat.pinned) pinOrderStore.ensurePinOrder(chat.id, chat.updateDate ?? chat.date)
      }
      return chats
    } finally {
      chatsStore.isChatsLoading = false
      chatsStore.isInitialDataFetched = true
    }
  },

  findChat: (id) => {
    return chatsStore.chats.find((chat) => chat.id === id)
  },

  searchChats: async (query, signal) => {
    const response = await api.get('v1/conversations/search', {
      params: { query },
      signal,
    })

    const data = await response.json()
    return data.items.map((v: SearchResultItem) => ({ ...v, name: v.name || 'New chat' }))
  },

  getChat: (async (
    id: string,
    options?: { saveAsRecent?: boolean; onlyIfStillShown?: boolean }
  ) => {
    const raw = await readChat(id)
    const liveState = raw.live?.state
    const sessionStopped = isSessionStopped(liveState ?? conversationStateStore.get(id))
    const chat = transformChatBEtoFE(raw, { sessionStopped })
    // Another tab emptied the history: this response replaces the cached one, no further read
    if (raw.live && resetEpoch.observeHistory(id, raw.live?.state?.reset_epoch))
      dropCachedHistory(id)
    // A reload that outlived the user's switch must not select the chat they left
    if (options?.onlyIfStillShown && chatsStore.currentChat?.id !== id) return undefined
    storage.put(userStore.user?.userId ?? '', LAST_CHAT_ID, id)

    if (liveState) {
      conversationStateStore.apply(id, liveState)
    }

    if (options?.saveAsRecent) {
      chatsStore.addRecentChat({
        id: chat.id,
        name: chat.name,
        folder: chat.folder,
      })
    }

    // Decided once, before `setOpenChat` installs or keeps: the cursor only covers installed history
    const installsFetched = !keepsCachedHistory(
      chatsStore.openedChatsHistory.find((item) => item.id === id),
      chat
    )
    const openedChat = chatsStore.setOpenChat(chat)

    // Turn lines arrive on the request that caused them; the events stream opens only while the
    // reply is running or waiting, which the state read decides.
    if (openedChat) {
      const seed = raw.live ? readLive(raw) : undefined
      conversationEventsStore.refreshState(
        openedChat,
        seed && { ...seed, cursor: installsFetched ? seed.cursor : null }
      )
    }

    // The poll is the fallback for a reply the events stream does not deliver (it fails, is
    // refused, or stays silent): it stops at its first attempt once the stream carries a turn
    // It is read from the transcript shown: `setOpenChat` may keep a cached partial reply over the
    // fetched one, and that reply still has to be polled to its end
    const shown = chatsStore.currentChat?.id === id ? chatsStore.currentChat : null
    const hasInProgress = hasInProgressMessage(shown)
    // A send or decide stream of this tab feeds the chat: its reply is not fetched again
    if (hasInProgress && !chat.isWorkflow && !conversationEventsStore.ownedLocally(id)) {
      chatsStore.pollIncompleteChat(id)
    }

    return openedChat
  }) as ChatsStoreType['getChat'],

  readUnshownChat: async (id) => {
    const raw = await readChat(id)
    const sessionStopped = isSessionStopped(raw.live?.state ?? conversationStateStore.get(id))
    const chat = transformChatBEtoFE(raw, { sessionStopped })
    if (raw.live) resetEpoch.observeHistory(id, raw.live?.state?.reset_epoch)
    const cached = chatsStore.openedChatsHistory.find((item) => item.id === id)
    if (!cached) return chat
    mergeModelSettings(cached, chat)
    // A reply streaming into the cached history is newer than this read
    // A failed turn not saved yet is kept as `setOpenChat` keeps it
    if (!hasInProgressMessage(cached) && !keepsFailedLocalTurnOver(cached, chat)) {
      cached.history.splice(0, Infinity, ...chat.history)
    }
    return cached
  },

  stopChatCompletionPoll(id: string): void {
    chatPollTokens.delete(id)
    clearPollTimer(id)
  },

  pollIncompleteChat(id: string, immediate = false): void {
    clearPollTimer(id)
    const token = {}
    chatPollTokens.set(id, token)
    const isLive = () => chatPollTokens.get(id) === token

    let attempt = 0

    const poll = async () => {
      // Stopped or replaced while the timer was pending: the new owner of the chat's poll state stays untouched
      if (!isLive()) return
      attempt += 1
      const activeChat =
        chatsStore.openedChatsHistory.find((chat) => chat.id === id) ||
        (chatsStore.currentChat?.id === id ? chatsStore.currentChat : null)
      // A turn the events stream carries is followed there: reloading it here would replace it
      if (!activeChat || attempt > MAX_CHAT_POLL_ATTEMPTS || isTranscriptFollowed(id)) {
        chatPollTimeouts.delete(id)
        return
      }

      // Left in place while the stream holds a cursor for it; the next attempt finds the stream gone or not
      if (isCursorBacked(id)) {
        dropPollSnapshot(id, attempt, poll)
        return
      }

      const framesBefore = conversationEventsStore.framesLanded(id)

      try {
        const body = await readChat(id)
        if (!isLive()) return
        const sessionStopped = isSessionStopped(body.live?.state ?? conversationStateStore.get(id))
        const freshChat = transformChatBEtoFE(body, { sessionStopped })

        // Checked after the awaits: a send stream may have started or frames landed meanwhile. The
        // snapshot is older than that live history, so it is dropped whole, never merged. (A frame
        // held by placement has not landed yet; it is applied later on top of the synced history.)
        if (isPollSnapshotStale(id, framesBefore)) {
          dropPollSnapshot(id, attempt, poll)
          return
        }

        const stillInProgress = freshChat.history.some((group) =>
          group.some((msg) => msg.inProgress)
        )

        if (stillInProgress && attempt >= MAX_CHAT_POLL_ATTEMPTS) {
          finalizeTimedOutPoll(id, freshChat)
          chatPollTimeouts.delete(id)
          chatsStore.updateChatListItem(freshChat)
          return
        }

        syncPolledChatHistory(id, freshChat)
        reseedStreamFromPoll(id, activeChat, body)

        if (stillInProgress) {
          const timeoutId = setTimeout(poll, CHAT_POLL_INTERVAL_MS)
          chatPollTimeouts.set(id, timeoutId)
        } else {
          chatPollTimeouts.delete(id)
          chatsStore.updateChatListItem(freshChat)
          if (lastTurnFinishedWithResponse(freshChat)) responseReadyStore.markResponseReady()
          settleStateAfterPoll(activeChat)
        }
      } catch (err) {
        if (!isLive()) return
        console.error(`Error polling incomplete chat ${id}:`, err)
        retryFailedPoll(id, attempt, isLive, poll)
      }
    }

    if (immediate) {
      poll()
    } else {
      const timeoutId = setTimeout(poll, CHAT_POLL_INTERVAL_MS)
      chatPollTimeouts.set(id, timeoutId)
    }
  },

  /**
   * Refreshes workflow execution identity and progress from GET conversation
   * without `setOpenChat` (which ignores payloads while a message is in progress).
   */
  refreshWorkflowExecutionIds: async (id) => {
    const response = await api.get(`v1/conversations/${id}`)
    const freshChat = transformChatBEtoFE(await response.json())

    const existingChat = chatsStore.openedChatsHistory.find((chat) => chat.id === id)
    if (!existingChat) return

    existingChat.isInterrupted = freshChat.isInterrupted

    freshChat.history.forEach((historyGroup, historyIndex) => {
      historyGroup.forEach((message, messageIndex) => {
        const conversation = existingChat.history[historyIndex]
        const existingMessage = conversation?.[messageIndex]
        if (!existingMessage) return

        existingMessage.executionId = message.executionId
        existingMessage.supersededExecutionTurn = message.supersededExecutionTurn
        existingMessage.workflowExecutionRef = message.workflowExecutionRef
        // Live SSE owns the thought tree; GET hydrate uses different ids/names
        // and would duplicate step cards if applied mid-stream.
        if (existingMessage.stream) {
          applyExecutionStatus(existingMessage, message)
          return
        }
        // Stop on this page froze the turn; keep local progress hidden until reload.
        if (existingMessage.generationStopped) return
        // Preserve local streamed text while GET has no response.
        if (existingMessage.response && !message.response) {
          mergeEmptyResponseTurn(existingMessage, message)
          return
        }
        applyExecutionStatus(existingMessage, message)
        existingMessage.response = message.response
        existingMessage.inProgress = message.inProgress
        existingMessage.thoughts = message.thoughts ?? []
      })
    })
  },

  /**
   * Picks up the files a just-finished turn published. `file_names` exist only once the turn is
   * saved, which the back end does before it closes the stream, so the live message has none.
   * Only that field is copied: the live message keeps owning its stream, thoughts and response.
   */
  refreshTurnFiles: async (id, historyIndex, messageIndex) => {
    const existingChat = chatsStore.openedChatsHistory.find((chat) => chat.id === id)
    const existingMessage = existingChat?.history[historyIndex]?.[messageIndex]

    const response = await api.get(`v1/conversations/${id}`)
    const freshChat = transformChatBEtoFE(await response.json())

    const freshMessage = findTurnInChat(freshChat, existingMessage, historyIndex, messageIndex)
    const generatedFileNames = freshMessage?.generatedFileNames
    if (!generatedFileNames?.length) return

    const target =
      existingMessage ??
      chatsStore.openedChatsHistory.find((chat) => chat.id === id)?.history[historyIndex]?.[
        messageIndex
      ]
    if (target) target.generatedFileNames = generatedFileNames
  },

  /**
   * Reads a conversation's current name without the `setOpenChat` side effects
   * `getChat` has (which would force-switch `currentChat` if the caller has
   * since navigated away) — safe to poll for a chat that isn't open anymore.
   */
  getConversationName: async (id) => {
    const response = await api.get(`v1/conversations/${id}`)
    const data = await response.json()
    return data.conversation_name ?? null
  },

  getSharedChat: async (token) => {
    const response = await api.get(`v1/share/conversations/${token}`)
    const data = await response.json()
    // File references in a shared conversation stay bare tokens; the download grant travels in
    // this map, and every file request has to be resolved through it.
    setSharedFileGrants(data.shared_file_urls)
    const chatFE = transformChatBEtoFE(data.conversation, { sessionStopped: true })
    return chatsStore.setOpenChat(chatFE, false)
  },

  setOpenChat: (newChat, saveToOpenedChatsHistory = true) => {
    const existingChat = chatsStore.openedChatsHistory.find((chat) => chat.id === newChat.id)
    const hasMessagesInProgress = isChatPending(existingChat)

    const keepsFailedLocalTurn = keepsFailedLocalTurnOver(existingChat, newChat)

    if (hasMessagesInProgress) {
      chatsStore.currentChat = existingChat!
    } else if (keepsFailedLocalTurn) {
      Object.assign(existingChat, { ...newChat, history: existingChat!.history })
      chatsStore.currentChat = existingChat!
    } else if (existingChat) {
      Object.assign(existingChat, newChat)
      chatsStore.currentChat = existingChat
    } else {
      if (saveToOpenedChatsHistory) chatsStore.openedChatsHistory.push(newChat)
      chatsStore.currentChat = newChat
    }
    return chatsStore.currentChat
  },

  clearCurrentChat: () => {
    chatsStore.currentChat = null
    clearSharedFileGrants()
  },

  startNewChat: async (assistantId = '', folder = '', isWorkflow = false) => {
    const folderValue = folder === DEFAULT_CHAT_FOLDER ? '' : folder

    const params = new URLSearchParams()
    if (assistantId) params.set('initial_assistant_id', assistantId)
    if (folderValue) params.set('folder', folderValue)
    params.set('is_workflow', String(isWorkflow))

    const templateResponse = await api.get(`v1/conversations/new?${params.toString()}`)
    const fullChatDto = await templateResponse.json()

    const newConversation = transformChatBEtoFE(fullChatDto)

    newConversation.id = ''

    chatsStore.isNewChat = true
    // A refusal kept for the abandoned new chat is not this one's
    delete sendRefusalStore.byChat['']
    // Every new chat re-arms the premium tip: a dismissal on the previous
    // unsaved chat must not carry over to this one.
    premiumModelTipStore.clearPendingDismissals()
    // The "" sentinel is a single global slot for a not-yet-created chat's
    // selected skills. Without clearing it here, skills picked on an
    // abandoned placeholder chat would migrate onto the next one (CR-001).
    const userId = userStore.user?.userId
    if (userId) {
      storage.remove(userId, chatSkillsKey(''))
      storage.remove(userId, chatContextOverrideKey(''))
    }
    chatsStore.newChatParams = { assistantId, folder: folderValue, isWorkflow }
    chatsStore.currentChat = newConversation

    return newConversation
  },

  createChat: async () => {
    const params = chatsStore.newChatParams ?? {
      assistantId: '',
      folder: '',
      isWorkflow: false,
    }

    const folderValue = params.folder === DEFAULT_CHAT_FOLDER ? '' : params.folder
    const response = await api.post(`v1/conversations`, {
      initial_assistant_id: params.assistantId,
      folder: folderValue,
      is_workflow: params.isWorkflow,
    })
    const newChat = await response.json()
    const transformedChat = transformChatListItemDTOs([newChat])[0]

    if (chatsStore.chats.length) {
      chatsStore.chats.unshift(transformedChat)
    } else {
      chatsStore.getChats()
    }
    chatsStore.getFolders()
    chatsStore.getAssistantFolders()

    const fullChat = await chatsStore.getChat(newChat.id)

    chatsStore.isNewChat = false
    chatsStore.newChatParams = null

    // The chat the user dismissed the tip on has just acquired a real id;
    // carry the dismissal across so the tip does not pop back on promotion.
    premiumModelTipStore.promotePendingDismissals(newChat.id)

    router.replace({ name: 'chats', params: { id: newChat.id } })

    return fullChat
  },

  pinChat: async (id) => {
    const chat = chatsStore.findChat(id)
    if (!chat) return

    await api.put(`v1/conversations/${id}`, { pinned: !chat.pinned }).then(() => {
      chat.pinned = !chat.pinned
      // Pin/unpin is a menu action, not usage — it must not touch updateDate. The Pinned
      // section's own order comes from pinOrderStore instead.
      if (chat.pinned) pinOrderStore.recordPin(id)
      else pinOrderStore.clearPin(id)
    })
  },

  renameChat: async (id, name) => {
    const chat = chatsStore.findChat(id)
    if (!chat) return

    const trimmedName = name?.trim()
    if (!trimmedName) {
      toaster.error('Chat name cannot be empty')
      return
    }

    await api.put(`v1/conversations/${id}`, { name: trimmedName }).then(() => {
      chat.name = trimmedName
      recentChatsStore.updateRecentChatName(id, trimmedName)
    })
  },

  updateChat: (id, data) => {
    const chat = chatsStore.currentChat as Conversation

    if (chatsStore.isNewChat) {
      if (chat) Object.assign(chat, data)
      return Promise.resolve(null)
    }

    if ('llmModel' in data) {
      // The pick is the model the next send carries, whatever the save does
      modelPickedHere.add(id)
      if (chat?.id === id) chat.llmModel = data.llmModel
    }
    // One save after another: an older request must not land after a later pick
    const previous = pendingSaves.get(id)
    const saving = (previous ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => api.put(`v1/conversations/${id}`, mapConversationUpdatePayload(data)))
      .then((response) => {
        // A stored pick needs no sending, unless a later pick replaced it; a failed save keeps the
        // mark so the send carries the pick
        const isLatestPick = chat?.id !== id || (chat.llmModel ?? null) === (data.llmModel ?? null)
        if ('llmModel' in data && isLatestPick) modelPickedHere.delete(id)
        // Back to Default: the model the chat ran on is unknown until the next read
        const local = data.llmModel === null ? { ...data, effectiveModel: null } : data
        const chatListItem = chatsStore.chats.find((item) => item.id === id)
        if (chatListItem) Object.assign(chatListItem, local)
        // The pick is on the chat since it was made: a save that ended late must not undo a later one
        if (chat) Object.assign(chat, local, 'llmModel' in data ? { llmModel: chat.llmModel } : {})

        if (data.name) {
          recentChatsStore.updateRecentChatName(id, data.name)
        }

        return response.json()
      })
    pendingSaves.set(id, saving)
    const settle = () => {
      if (pendingSaves.get(id) === saving) pendingSaves.delete(id)
    }
    saving.then(settle, settle)
    return saving
  },

  awaitPendingSave: async (chatId) => {
    const saving = pendingSaves.get(chatId)
    if (!saving) return
    await withDeadline(
      () => saving,
      HISTORY_READ_TIMEOUT_MS,
      `Model save timed out after ${HISTORY_READ_TIMEOUT_MS} ms`
    ).catch(() => {
      // A save that outlived its limit must not hold every later send
      if (pendingSaves.get(chatId) === saving) pendingSaves.delete(chatId)
    })
  },

  isModelPickedHere: (chatId) => modelPickedHere.has(chatId),
  markModelPickedHere: (chatId) => {
    modelPickedHere.add(chatId)
  },
  clearModelPickedHere: (chatId) => {
    modelPickedHere.delete(chatId)
  },

  updateChatWithAssistantData: (assistant) => {
    const { currentChat } = chatsStore
    if (currentChat?.assistantData) {
      currentChat.assistantData = currentChat.assistantData.map((item: any) =>
        item.id === assistant.id
          ? {
              ...item,
              name: assistant.name,
              conversationStarters: assistant.conversation_starters,
              context: assistant.context?.map((context: any) => context.name),
              tools: assistant.tools?.map((tool: any) => tool.name),
            }
          : item
      )
    }
  },

  deleteChat: (id) => {
    chatsStore.stopChatCompletionPoll(id)
    return api.delete(`v1/conversations/${id}`).then((response) => {
      chatsStore.chats = chatsStore.chats.filter((chat) => chat.id !== id)
      recentChatsStore.removeRecentChat(id)
      workflowExecutionsStore.removeExecutionsByConversationId(id)
      removeChatStorage(userStore.user?.userId, id)
      pinOrderStore.clearPin(id)
      moveOrderStore.clearMove(id)
      conversationEventsStore.detach(id)
      return response.json()
    })
  },

  exportChat: (format, includeToolOutputs) => {
    const chat = chatsStore.currentChat
    if (!chat) return null
    const name = sanitizeFileName(chat.name) || 'chat_export'
    const includesToolOutputs =
      Boolean(includeToolOutputs) && (format === 'docx' || format === 'pdf')
    const toolOutputsParam = includesToolOutputs ? '&include_tool_outputs=true' : ''
    const fileName = includesToolOutputs
      ? `${name}_with_tool_outputs.${format}`
      : `${name}.${format}`
    return api.downloadFileStream(
      `v1/conversations/${chat.id}/export?export_format=${format}${toolOutputsParam}`,
      undefined,
      fileName
    )
  },

  shareChat: async (chatId) => {
    try {
      const response = await api.post('v1/share/conversations', { chat_id: chatId })
      const data = await response.json()
      return `${getRootPath()}/share/conversations/${data.token}`
    } catch (error) {
      toaster.error('Failed to share chat. Please try again later.')
      console.error('Failed to share chat:', error)
      return null
    }
  },

  clearChatHistory: async (chatID) => {
    // This tab reloads the chat itself: the epoch its Clear raises must not start a second reload
    const release = resetEpoch.hold(chatID)
    let failed = true
    try {
      await runClear(chatID)
      failed = false
    } finally {
      release(failed)
    }
  },

  takeServerHistory: async (chatID) => {
    chatsStore.stopChatCompletionPoll(chatID)
    dropCachedHistory(chatID)
    conversationEventsStore.detach(chatID)
    if (chatsStore.currentChat?.id !== chatID) return
    const chat = await chatsStore.getChat(chatID, { onlyIfStillShown: true })
    if (chat) chatsStore.updateChatListItem(chat)
  },

  deleteAllConversations: async () => {
    chatPollTimeouts.forEach((timeoutId) => clearTimeout(timeoutId))
    chatPollTimeouts.clear()
    chatPollTokens.clear()
    const chatIds = chatsStore.chats.map((c) => c.id)
    await api.delete(`v1/conversations`).then((response) => response.json())
    chatIds.forEach((id) => {
      removeChatStorage(userStore.user?.userId, id)
      pinOrderStore.clearPin(id)
      moveOrderStore.clearMove(id)
    })
    chatsStore.chats = []
    chatsStore.chatFolders = []
    chatsStore.assistantFolders = []
    chatsStore.currentChat = null
    chatsStore.openedChatsHistory = []
    workflowExecutionsStore.removeAllChatLinkedExecutions()
    toaster.info('All conversations have been successfully deleted.')
  },

  exportConversationAIMessage: (chatID, historyIndex, messageIndex, format) => {
    const chat =
      chatsStore.openedChatsHistory.find((item) => item.id === chatID) ??
      (chatsStore.currentChat?.id === chatID ? chatsStore.currentChat : null)
    const serverHistoryIndex = resolveServerHistoryIndex(chat, historyIndex)
    return api.downloadFileStream(
      `v1/conversations/${chatID}/history/${serverHistoryIndex}/${messageIndex}/export?export_format=${format}`,
      undefined,
      `message_export.${format}`
    )
  },

  updateChatListItem: (newItem) => {
    const existingItemIndex = chatsStore.chats.findIndex((item) => item.id === newItem.id)

    if (existingItemIndex !== -1) {
      const existingItem = chatsStore.chats[existingItemIndex]
      const definedUpdates = Object.fromEntries(
        Object.entries(newItem).filter(([, v]) => v !== undefined)
      )
      chatsStore.chats[existingItemIndex] = { ...existingItem, ...definedUpdates }
    }
  },

  createFolder: (folder) => {
    return api.post('v1/conversations/folder', { folder }).then(() => chatsStore.getFolders())
  },

  getFolders: () => {
    return api
      .get('v1/conversations/folders/list')
      .then((response) => response.json())
      .then((dtos) => {
        const folders = transformFolderListItemsDTOs(dtos)
        chatsStore.chatFolders = folders.reduce((acc: FolderListItem[], current) => {
          if (!acc.find((item) => item.name === current.name)) acc.push(current)
          return acc
        }, [])
        return chatsStore.chatFolders
      })
  },

  getAssistantFolders: () => {
    return api
      .get('v1/assistant-folders')
      .then((response) => response.json())
      .then((folders: AssistantFolderListItem[] | null) => {
        const normalizedFolders = Array.isArray(folders) ? folders : []
        chatsStore.assistantFolders = normalizedFolders
        return normalizedFolders
      })
  },

  deleteAssistantFolder: async (assistantId, action) => {
    const fallbackChats = getAssistantFolderChats(chatsStore.chats, assistantId)
    const fallbackDeletedConversationIds = fallbackChats.map((chat) => chat.id)
    const fallbackResult: AssistantFolderDeleteResponse = {
      deleted_conversation_ids: fallbackDeletedConversationIds,
      folder_deleted: action === 'delete_folder_and_chats',
    }
    const registeredFolder = chatsStore.assistantFolders.find(
      (folder) => folder.assistant_id === assistantId
    )
    let result: AssistantFolderDeleteResponse

    if (registeredFolder) {
      const registeredResult = await deleteRegisteredAssistantFolder(
        assistantId,
        action,
        fallbackResult
      )
      if (!registeredResult) {
        await deleteConversations(fallbackDeletedConversationIds)
      }
      result = registeredResult ?? fallbackResult
    } else {
      await deleteConversations(fallbackDeletedConversationIds)
      result = fallbackResult
      if (action === 'delete_chats_only') {
        chatsStore.assistantFolders.push(getFallbackAssistantFolder(assistantId, fallbackChats))
      }
    }

    result.deleted_conversation_ids.forEach((id) => {
      recentChatsStore.removeRecentChat(id)
      workflowExecutionsStore.removeExecutionsByConversationId(id)
      removeChatStorage(userStore.user?.userId, id)
      pinOrderStore.clearPin(id)
      moveOrderStore.clearMove(id)
    })
    chatsStore.chats = chatsStore.chats.filter(
      (chat) => !result.deleted_conversation_ids.includes(chat.id)
    )
    chatsStore.openedChatsHistory = chatsStore.openedChatsHistory.filter(
      (chat) => !result.deleted_conversation_ids.includes(chat.id)
    )

    if (result.folder_deleted) {
      chatsStore.assistantFolders = chatsStore.assistantFolders.filter(
        (folder) => folder.assistant_id !== assistantId
      )
    }

    return result
  },

  deleteChatFolder: (folder, deleteChats = false) => {
    const folderChatIds = deleteChats
      ? chatsStore.chats.filter((c) => c.folder === folder).map((c) => c.id)
      : []
    return api
      .delete(
        `v1/conversations/folder/${encodeURIComponent(folder)}?remove_conversations=${deleteChats}`
      )
      .then(() => {
        if (deleteChats) {
          recentChatsStore.removeRecentChatsByFolder(folder)
          folderChatIds.forEach((id) => {
            removeChatStorage(userStore.user?.userId, id)
            pinOrderStore.clearPin(id)
            moveOrderStore.clearMove(id)
          })
        }
        return refreshChatsAndFolders()
      })
  },

  renameChatFolder: (oldFolder, newFolder) => {
    return api
      .put(`v1/conversations/folder/${encodeURIComponent(oldFolder)}`, { folder: newFolder })
      .then(() => refreshChatsAndFolders())
  },

  moveChatToFolder: async (chatId, targetFolder, options) => {
    const chat = chatsStore.findChat(chatId)

    if (!chat) return

    const folderValue = targetFolder === DEFAULT_CHAT_FOLDER ? '' : targetFolder
    await api
      .put(`v1/conversations/${chatId}`, { folder: folderValue })
      .then((response) => {
        chat.folder = folderValue
        // A move into a folder must land at the top of that folder regardless of the chat's
        // actual last activity, without treating the move itself as activity — moveOrderStore
        // records this independently of updateDate (EPMCDME-15009 reopened AC). Moving back to
        // the Chats section has no folder list to head, and Recent orders on activity alone
        // (EPMCDME-15007), so the entry is dropped instead.
        if (folderValue) moveOrderStore.recordMove(chatId)
        else moveOrderStore.clearMove(chatId)
        return response.json()
      })
      .then(() => {
        const displayName = targetFolder === DEFAULT_CHAT_FOLDER ? 'Chats section' : targetFolder
        if (options?.successMessage) toaster.success(options.successMessage)
        else toaster.info(`Chat moved to ${displayName || 'Chats section'}`)
        return chatsStore.getChats()
      })
      .catch((error) => {
        toaster.error('Failed to move chat')
        console.error('Failed to move chat:', error)
      })
  },

  moveChatsToFolder: async (chatIds, targetFolder) => {
    if (chatIds.length === 0) return

    const folderValue = targetFolder === DEFAULT_CHAT_FOLDER ? '' : targetFolder
    chatsStore.isMovingChatsToFolder = true
    try {
      await api.put('v1/conversations/folders/move', {
        conversation_ids: chatIds,
        target_folder: folderValue,
      })
      chatsStore.chats.forEach((chat) => {
        if (chatIds.includes(chat.id)) chat.folder = folderValue
      })
      chatIds.forEach((id) =>
        folderValue ? moveOrderStore.recordMove(id) : moveOrderStore.clearMove(id)
      )
      await refreshChatsAndFolders()
      toaster.success(
        `${chatIds.length} ${chatIds.length === 1 ? 'chat' : 'chats'} moved to ${targetFolder}`
      )
    } catch (error) {
      await refreshChatsAndFolders()
      toaster.error('Failed to move selected chats')
      throw error
    } finally {
      chatsStore.isMovingChatsToFolder = false
    }
  },

  getMetrics: async (chatId) => {
    const response = await api
      .get(`v1/assistants/metrics/${chatId}`)
      .then((response) => response.json())

    chatsStore.metrics = response
    return response
  },

  recognizeSpeech: (audioBlob, modelName, conversationId) => {
    const body = new FormData()
    body.append('file', audioBlob)
    if (modelName) body.append('model', modelName)
    if (conversationId) body.append('conversation_id', conversationId)

    return api
      .postMultipart('v1/speech-recognition', body)
      .then((response) => response.json())
      .catch((_err) => {
        toaster.error('Failed parse provided audio. Please try again.')
      })
  },

  submitFeedback: async (conversationId, feedbackData, historyIndex, messageIndex) => {
    if (!chatsStore.currentChat) return

    const agentMessageIndexBE = getChatBEMessageIndex(
      chatsStore.currentChat,
      historyIndex,
      messageIndex
    )
    const feedback = {
      conversationId,
      messageIndex: agentMessageIndexBE,
      author: 'user',
      mark: feedbackData.mark,
      comments: feedbackData.comments,
      request: feedbackData.request,
      response: feedbackData.response,
      type: feedbackData.type,
      assistant_id: feedbackData.assistant_id,
    }

    await api
      .post('v1/feedback', feedback)
      .then((response) => {
        return response.json()
      })
      .then((responseData) => {
        const chat = chatsStore.currentChat

        if (
          chat?.id === conversationId &&
          chat.history[historyIndex] &&
          chat.history[historyIndex][messageIndex]
        ) {
          chat.history[historyIndex][messageIndex].userMark = {
            feedback_id: responseData.feedback_id || responseData.id,
            mark: feedback.mark,
            comments: feedback.comments,
            type: feedback.type,
          }
        }

        return responseData
      })
  },

  deleteFeedback: async (conversationId, assistantId, feedbackId, historyIndex, messageIndex) => {
    if (!chatsStore.currentChat) return

    const agentMessageIndexBE = getChatBEMessageIndex(
      chatsStore.currentChat,
      historyIndex,
      messageIndex
    )
    const feedback = {
      conversationId,
      feedbackId,
      assistant_id: assistantId,
      messageIndex: agentMessageIndexBE,
      author: 'user',
    }

    await api.delete('v1/feedback', feedback).then(() => {
      const chat = chatsStore.currentChat

      if (chat?.id === conversationId) {
        // Search through all history to find and remove the feedback with matching feedback_id
        chat.history.forEach((historyGroup) => {
          historyGroup.forEach((message) => {
            if (message.userMark && message.userMark.feedback_id === feedbackId) {
              message.userMark = null
            }
          })
        })
      }
    })
  },

  // ===== Recent Chats Methods =====

  getRecentChats(): RecentChat[] {
    return recentChatsStore.getRecentChats()
  },

  addRecentChat(chat: Omit<RecentChat, 'openedAt'>) {
    recentChatsStore.addRecentChat(chat)
  },

  async getModelsForCurrentChat() {
    modelListsRequestId += 1
    const requestId = modelListsRequestId
    const projectId = chatsStore.currentChat?.projectId
    const isCurrentRequest = () =>
      requestId === modelListsRequestId && chatsStore.currentChat?.projectId === projectId

    try {
      chatsStore.loading = true
      chatsStore.error = null
      if (!appInfoStore.llmModels || appInfoStore.llmModels.length === 0) {
        await appInfoStore.getLLMModels()
      }
      // Fetched together so the two lists always commit atomically — awaiting them one after
      // another would leave a render window where one list reflects the new project and the
      // other still holds the previous (or empty) one.
      let filteredModels = appInfoStore.llmModels
      let filteredRouters = appInfoStore.llmRouters
      if (projectId) {
        // The backend list is already narrowed to the project; routers come back mixed in with
        // the models and are matched by id to the project's full router options. A failed request
        // names none, so routers kept from an earlier response are not offered.
        const projectModels = await appInfoStore.getProjectLLMModels(projectId)
        const routerIds = new Set(
          projectModels.filter((model) => model.isRouter).map((model) => model.value)
        )
        filteredModels = projectModels.filter((model) => !model.isRouter)
        filteredRouters = (appInfoStore.projectLlmRouters[projectId] ?? []).filter((router) =>
          routerIds.has(router.value)
        )
      }
      // A late response must not replace the lists for the newly opened project.
      if (isCurrentRequest()) {
        chatsStore.filteredModels = filteredModels as ModelOption[]
        chatsStore.filteredRouters = filteredRouters as LLMRouterOption[]
        chatsStore.filteredModelsProjectId = projectId ?? null
      }
      return filteredModels as ModelOption[]
    } catch (error) {
      if (isCurrentRequest()) {
        chatsStore.error = error instanceof Error ? error.message : 'Failed to filter models'
        console.error('Error filtering models for chat:', error)
        toaster.error(chatsStore.error)
      }
      throw error
    } finally {
      if (requestId === modelListsRequestId) chatsStore.loading = false
    }
  },
})

// A higher `reset_epoch` seen for a chat: the server's history wins, read only while the chat is shown
resetEpoch.onChange((chatID) => {
  chatsStore.takeServerHistory(chatID).catch((error) => {
    console.error('Failed to reload the chat after its history was emptied', error)
    toaster.error(
      (error as { parsedError?: { message?: string } } | null)?.parsedError?.message ??
        DEFAULT_ERROR_MESSAGE
    )
  })
})
