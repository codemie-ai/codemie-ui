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

import { ROLE_ASSISTANT, ROLE_USER } from '@/constants'
import {
  ImportSourceKind,
  isValidImportSourceKind,
  resolveImportDisplay,
} from '@/constants/chatImportSources'
import { isChatActiveWorkflowStatus } from '@/constants/workflows'
import type {
  AssistantData,
  AssistantDataBackend,
  ChatBackend,
  Conversation,
  HistoryItemBackend,
  Thought,
  ThoughtBackend,
} from '@/types/entity/conversation'
import { isCodeMinionMessage } from '@/utils/codeminionChat'
import { readModelState } from '@/utils/codeminionChatContract'
import { minionAssistantSupportsFiles } from '@/utils/minionAssistantSupportsFiles'
import { getStopKind, getStopNodeName } from '@/utils/workflowStopPayload'

export const transformChatBEtoFE = (chatBE: ChatBackend): Conversation => {
  const importSource = isValidImportSourceKind(chatBE.import_source) ? chatBE.import_source : null
  const transformedChat: Conversation = {
    id: chatBE.id,
    name: chatBE.conversation_name,
    llmModel: chatBE.llm_model,
    ...readModelState(chatBE),
    enableImageGeneration: chatBE.enable_image_generation,
    imageGenerationModel: chatBE.image_generation_model,
    isWorkflow: chatBE.is_workflow_conversation ?? chatBE.is_workflow ?? false,
    isInterrupted: chatBE.history.some((item) => item.thoughts?.some((t) => t.interrupted)),
    isGroup: (chatBE.assistant_ids?.length ?? 0) > 1,
    folder: chatBE.folder || undefined,
    assistantIds: chatBE.assistant_ids ?? [],
    initialAssistantId: chatBE.initial_assistant_id,
    toolCallPolicy: chatBE.tool_call_policy ?? null,
    importSource,
    project: chatBE.project ?? null,
    projectId: chatBE.project ?? undefined,
    assistantData:
      chatBE.assistant_data?.map((data) => ({
        id: data.assistant_id,
        name: data.assistant_name,
        iconUrl: data.assistant_icon,
        conversationStarters: data.conversation_starters,
        context: data.context?.map((context) => context.name),
        tools: data.tools?.map((tool) => tool.name),
        type: data.assistant_type,
        hideToolOutputs: data.hide_tool_outputs ?? false,
        supportsFiles: minionAssistantSupportsFiles(data),
      })) ?? [],
    history: [], // We'll populate this shortly
  }

  transformedChat.history = groupAndTransformHistory(chatBE.history, {
    assistantData: chatBE.assistant_data,
    folder: chatBE.folder || undefined,
    importSource,
  })

  return transformedChat
}

interface WorkflowExecution {
  workflow_id: string
  execution_id: string
}

interface LocalChat {
  assistantID: string
  history: any[][]
}

export const transformWorkflowExecutionHistoryBEtoFE = (
  execution: WorkflowExecution,
  historyBE: HistoryItemBackend[],
  localChats: LocalChat[] = []
): any[][] => {
  let history = groupAndTransformHistory(historyBE, {})

  if (!history.length) {
    const localWFChats = localChats.filter((chat) => chat.assistantID === execution.workflow_id)
    const localExecutionHistory = localWFChats
      .map((localChat) =>
        localChat.history
          .flat()
          .filter((item) => item.workflowExecution?.id === execution.execution_id)
      )
      .flat()

    history = localExecutionHistory.length ? [localExecutionHistory] : []
  }

  return history
}

const normaliseThought = (t: ThoughtBackend, isAssistantInProgress: boolean): Thought => ({
  id: t.id,
  author_name: t.author_name,
  tool_name: t.tool_name,
  author_type: t.author_type ?? 'Tool',
  message: t.message,
  input_text: t.input_text,
  children: t.children?.map((child) => normaliseThought(child, isAssistantInProgress)),
  output_format: t.output_format,
  in_progress: isAssistantInProgress ? t.in_progress ?? false : false,
  error: t.error ?? false,
  // Non-workflow (or finished) hydrate: backend in_progress:true means the stream was cut — treat as aborted
  interrupted: t.interrupted ?? false,
  parent_id: t.parent_id,
  aborted: isAssistantInProgress
    ? t.aborted ?? false
    : (t.aborted ?? false) || (t.in_progress ?? false),
  routing: t.routing ?? null,
  truncated: t.truncated ?? false,
  metadata: t.metadata,
  source: t.source,
})

/**
 * Returns the last item per key. The order is the list order: a later item replaces an
 * earlier item with the same key. Items without a key are skipped.
 */
export const latestByKey = <T>(
  items: readonly T[],
  keyOf: (item: T) => string | null | undefined
): Map<string, T> => {
  const latest = new Map<string, T>()
  items.forEach((item) => {
    const key = keyOf(item)
    if (key) latest.set(key, item)
  })
  return latest
}

/**
 * The latest assistant turn per executionId, in backend append order. The backend copies the
 * run's status onto every turn that references the execution, and its resume path appends a
 * turn that reuses the execution's own historyIndex, so historyIndex order is not enough.
 * Items of one historyIndex alternate user, assistant, so the odd ones are assistant turns.
 */
export const latestTurnPerExecution = (
  history: readonly HistoryItemBackend[]
): Map<string, HistoryItemBackend> => {
  const seenPerIndex = new Map<number, number>()
  const assistantTurns = history.filter((item) => {
    if (!Number.isInteger(item.historyIndex)) return false
    const position = seenPerIndex.get(item.historyIndex) ?? 0
    seenPerIndex.set(item.historyIndex, position + 1)
    return position % 2 === 1
  })
  return latestByKey(assistantTurns, (item) => item.executionId)
}

function groupAndTransformHistory(
  history: HistoryItemBackend[],
  {
    assistantData = [],
    folder,
    importSource,
  }: {
    assistantData?: AssistantDataBackend[]
    folder?: string
    importSource?: ImportSourceKind | null
  }
): any[][] {
  const groupedHistory = history.reduce((acc: Record<number, HistoryItemBackend[]>, item) => {
    if (!Number.isInteger(item.historyIndex)) {
      return acc
    }
    acc[item.historyIndex] = acc[item.historyIndex] ?? []
    acc[item.historyIndex].push(item)
    return acc
  }, {})

  const groups = Object.values(groupedHistory)
  const latestTurns = latestTurnPerExecution(history)
  return groups.map((group) =>
    transformHistoryGroup(group, { assistantData, folder, importSource, latestTurns })
  )
}

function transformHistoryGroup(
  group: HistoryItemBackend[],
  {
    assistantData,
    folder,
    importSource,
    latestTurns,
  }: {
    assistantData?: AssistantDataBackend[]
    folder?: string
    importSource?: ImportSourceKind | null
    latestTurns: Map<string, HistoryItemBackend>
  }
): any[] {
  // Imported chats (e.g. Claude Desktop) reference an assistant that isn't in the
  // workspace, so fall back to the import source's name and icon instead of "?".
  const importDisplay = resolveImportDisplay({ importSource, folder })
  return Array.from({ length: Math.ceil(group.length / 2) }, (_, i) => {
    const userItem = group[2 * i]
    const assistantItem = group[2 * i + 1] ?? {
      historyIndex: userItem.historyIndex,
      message: '',
      date: userItem.date,
      assistantId: '',
      in_progress: true,
      executionId: null,
      thoughts: [],
    }
    const assistant =
      assistantData?.find((assistant) => assistant.assistant_id === assistantItem.assistantId) ?? {}
    const supersededExecutionTurn = Boolean(
      assistantItem.executionId && latestTurns.get(assistantItem.executionId) !== assistantItem
    )
    const isAssistantInProgress =
      !supersededExecutionTurn &&
      (isChatActiveWorkflowStatus(assistantItem.executionStatus) ||
        Boolean(assistantItem.in_progress ?? (assistantItem as any).inProgress ?? false))
    return {
      request: userItem.message ?? '',
      requestRaw: userItem.messageRaw,
      // The backend's turn index: the events stream names a turn's frames by it
      historyIndex: userItem.historyIndex,
      entryKey: assistantItem.entryKey ?? userItem.entryKey ?? null,
      response: assistantItem.message,
      createdAt: userItem.date,
      fileNames: userItem.fileNames,
      // The assistant row's `fileNames` are files the turn published, not uploads — keep them apart
      generatedFileNames: assistantItem.fileNames,
      thoughts: assistantItem.thoughts
        ? assistantItem.thoughts.map((thought) => normaliseThought(thought, isAssistantInProgress))
        : [],
      assistantId: assistantItem.assistantId,
      assistant: assistant
        ? {
            id: (assistant as any).assistant_id ?? assistantItem.assistantId ?? '',
            name: (assistant as any).assistant_name || importDisplay?.name || '',
            iconUrl: (assistant as any).assistant_icon || importDisplay?.iconUrl || '',
            context: ((assistant as any).context ?? []).map((context: any) => context.name),
            tools: ((assistant as any).tools ?? []).map((tool: any) => tool.name),
          }
        : {},
      processingTime: isAssistantInProgress ? undefined : assistantItem.responseTime, // Add FE response
      userMark: assistantItem.userMark, // Include userMark data from backend
      inProgress: isAssistantInProgress,
      status: assistantItem.status,
      stream: null,
      executionId: assistantItem.executionId,
      executionStatus: assistantItem.executionStatus ?? null,
      stopKind: getStopKind(assistantItem.executionStatus, assistantItem.message),
      stopNodeName: getStopNodeName(assistantItem.executionStatus, assistantItem.message),
      supersededExecutionTurn,
      workflowExecutionRef: assistantItem.workflowExecutionRef ?? false,
      stateId: assistantItem.stateId,
      a2uiEnvelopes: assistantItem.a2uiEnvelopes ?? null,
      a2uiAction: userItem.a2uiAction ?? null,
      a2uiDataModel: userItem.a2uiDataModel ?? null,
    }
  })
}

interface ChatWithHistory {
  history: any[][]
  isGroup?: boolean
}

export const transformChatHistoryFEtoBE = (
  chat: ChatWithHistory,
  historyIndex: number | null
): any[] => {
  const { length } = chat.history
  let historyItems: any[][]

  if (historyIndex === null) {
    historyItems = chat.history.slice(-length)
  } else {
    historyItems = chat.history.slice(-length, historyIndex)
  }

  const messages: any[] = []

  historyItems
    .map((messages) => messages[messages.length - 1])
    .forEach((message) => {
      messages.push({
        role: ROLE_USER,
        message: message.request,
        createdAt: message.createdAt,
      })

      messages.push({
        role: ROLE_ASSISTANT,
        message: message.response,
        createdAt: message.createdAt,
        ...(chat.isGroup
          ? {
              assistantName: message.assistantName,
              assistantId: message.assistantId,
            }
          : {}),
      })
    })

  return messages
}

export const getChatBEMessageIndex = (
  chat: ChatWithHistory,
  historyIndexFE: number,
  messageIndexFE: number,
  role = ROLE_ASSISTANT
): number => {
  // Early return if chat or history is empty
  if (!chat || !chat.history || chat.history.length === 0) return -1

  // Create a flattened copy of the chat history and sort by date
  const sortedFlatHistory = [...chat.history]
    .flat()
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  // If historyIndex is out of bounds, return -1
  if (historyIndexFE < 0 || historyIndexFE >= chat.history.length) return -1

  // If messageIndex is out of bounds, return -1
  if (messageIndexFE < 0 || messageIndexFE >= chat.history[historyIndexFE].length) return -1

  // Get the message from FE indexing
  const targetMessage = chat.history[historyIndexFE][messageIndexFE]

  // Find this message in the sorted flat array by comparing essential properties
  // Using date as the primary identifier since it should be unique
  const relativeIndex = sortedFlatHistory.findIndex(
    (msg) => msg.createdAt === targetMessage.createdAt && msg.message === targetMessage.message
  )

  if (role === ROLE_ASSISTANT) {
    return relativeIndex * 2 + 1
  }
  return relativeIndex * 2
}

/**
 * Effective "hide tool outputs" state. A flagged active assistant (first in assistantIds) always
 * hides them; the stored per-chat client value is ignored in that case and only applies otherwise.
 */
export const resolveHideToolOutputs = (
  storedHideToolOutputs: boolean,
  chat?: {
    assistantIds?: readonly string[]
    assistantData?: readonly Pick<AssistantData, 'id' | 'hideToolOutputs'>[]
  } | null
): boolean => {
  const activeAssistantId = chat?.assistantIds?.[0]
  const isActiveAssistantFlagged = !!chat?.assistantData?.find(
    (assistant) => assistant.id === activeAssistantId
  )?.hideToolOutputs
  return isActiveAssistantFlagged || storedHideToolOutputs
}

/** Per-message "hide tool outputs": a CodeMinion message never hides its steps; others follow the chat rule. */
export const hidesToolOutputs = (
  chat: Parameters<typeof isCodeMinionMessage>[0] & Parameters<typeof resolveHideToolOutputs>[1],
  message: Parameters<typeof isCodeMinionMessage>[1],
  storedHideToolOutputs: boolean
): boolean =>
  isCodeMinionMessage(chat, message) ? false : resolveHideToolOutputs(storedHideToolOutputs, chat)
