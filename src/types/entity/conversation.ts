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

/**
 * Chat entity types from backend API
 */
import type { A2uiActionEnvelope, A2uiDataModel, A2uiEnvelope } from '@/a2ui/types'
import type { ImportSourceKind } from '@/constants/chatImportSources'
import type { UserAbility } from '@/types//common'
import type {
  ConversationState,
  DecisionItem,
  FrameOrigin,
} from '@/types/entity/conversationStream'
import type { MCPAuthGateServer } from '@/types/entity/mcpAuth'
import type { WorkflowExecutionStatus } from '@/types/entity/workflow'
import type { ConfluenceConnectRequired } from '@/utils/confluenceAuth'
import type { GitLabConnectRequired } from '@/utils/gitlabAuth'
import type { JiraConnectRequired } from '@/utils/jiraAuth'
import type { StopKind } from '@/utils/workflowStopPayload'

export const messageFeedbackMark = {
  correct: 'correct',
  wrong: 'wrong',
  empty: '',
} as const

export type MessageFeedbackMark = (typeof messageFeedbackMark)[keyof typeof messageFeedbackMark]

export enum MessageRole {
  User = 'User',
  Assistant = 'Assistant',
}

export enum MessageStatus {
  Success = 'success',
  Error = 'error',
  Interrupted = 'interrupted',
}

export enum MessageAuthor {
  User = 'user',
  Operator = 'operator',
}

export enum ThoughtAuthorType {
  Tool = 'Tool',
  Assistant = 'Agent',
  // A coding agent's text between its tool calls, shown as text in its place
  Text = 'Text',
}

export enum WorkflowOutputFormat {
  Markdown = 'markdown',
  Text = 'text',
  JSON = 'json',
}

export enum FeedbackType {
  MissedContext = 'Missed or Misunderstood Context',
  FactualInaccuracy = 'Factual Inaccuracy (Hallucination)',
  IncompleteAnswer = 'Incomplete or Partial Answer',
  ContextLimitations = 'Context and Memory Limitations',
  ConfigurationIssues = 'Configuration/Connection Issues',
  Other = 'Other',
}

export interface RoutingInfo {
  routed_model?: string | null
  routed_model_label?: string | null
  classifier_cost_usd?: number | null
  requested_model_money_spent?: number | null
}

export interface ChatAssistant {
  id: string
  name: string
  iconUrl?: string
  /** The assistant's type as the send resolved it */
  type?: string
  context?: string[]
  tools?: string[]
  conversationStarters?: string[]
}

export interface ChatListItem {
  id: string
  name: string | null
  folder: string | null
  pinned: boolean
  date: string
  updateDate?: string
  assistantIds: string[]
  initialAssistantId: string | null
  initialWorkflowId: string | null
  isGroup: boolean
  isWorkflow: boolean
  iconUrl?: string | null
  assistantNames?: string[]
  importSource?: ImportSourceKind | null
  /** True when the backend marked the conversation as imported, even for an unknown source. */
  isImported?: boolean
  // Frontend-only: true while the LLM-generated name (EPMCDME-11647) is still
  // being polled for, so the UI can show the assistant name as a placeholder
  // instead of the raw truncated first-message optimistic name.
  pendingRename?: boolean
}

export interface FolderListItem {
  id: string
  date: string
  updateDate: string
  name: string
  userId: string
  userAbilities: UserAbility[]
}

export type BackgroundTaskKind = 'command' | 'subagent' | 'monitor' | (string & {})

export type BackgroundTaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unknown'

export type BackgroundStopReason =
  | 'quota_limit'
  | 'session_stopped'
  | 'model_changed'
  | 'interrupted'
  | 'adapter_exited'
  | (string & {})

export interface BackgroundTaskMeta {
  task_id: string
  kind: BackgroundTaskKind
  state: BackgroundTaskState
  exit_code: number | null
  stop_reason?: BackgroundStopReason
}

export interface BackgroundDeliveryItem {
  delivery_id: string
  task_id?: string
  task_kind?: BackgroundTaskKind
  event_id?: string
}

export interface BackgroundDeliveryMeta {
  delivery_id: string
  task_id?: string
  kind?: BackgroundTaskKind
  event_id?: string | null
  continuing?: boolean
  deliveries?: BackgroundDeliveryItem[]
}

export interface Thought {
  id: string
  author_name?: string
  tool_name?: string
  author_type?: ThoughtAuthorType | string
  message: string
  input_text?: string
  children?: Thought[]
  output_format?: WorkflowOutputFormat | string
  in_progress: boolean
  error?: boolean | string
  interrupted?: boolean
  aborted?: boolean
  parent_id?: string
  content?: string
  date?: string
  routing?: RoutingInfo | null
  truncated?: boolean
  metadata?: Record<string, unknown>
  /** Who produced the thought; a `gateway` thought is never altered by an agent frame. */
  source?: FrameOrigin
}

export interface UserMark {
  feedback_id: string | number
  mark: MessageFeedbackMark
  comments?: string
  type?: FeedbackType | string
}

// Note: WorkflowExecution is defined in workflow.ts to avoid duplication
// This is a simplified reference type used in chat messages
export interface ChatWorkflowExecution {
  id: string
  workflow_id?: string
  execution_id?: string
  name?: string
  status?: string
}

/**
 * Streaming data handler
 */
export interface Stream {
  notification?: string | null
  isStreaming: boolean
  start(): void
  finish(): void
  clear(): void
  push(chunk: string): void
  getStream(): string
}

/** Names the history entry a turn belongs to; an opaque pair (`kind` is the source, e.g. `assistant`) */
export interface HistoryRef {
  kind: string
  ref: string
}

/** Discriminator for transcript entries: standard user+assistant pair vs standalone assistant turn. */
export type TranscriptEntryKind = 'paired' | 'assistant_only'

export interface ChatMessage {
  role: 'User' | 'Assistant'
  /** Transcript entry kind: `'paired'` (default) has a user request; `'assistant_only'` has none. */
  entryKind?: TranscriptEntryKind
  request?: string
  requestRaw?: string
  response?: string
  message?: string
  createdAt: string
  assistantId?: string
  assistant: ChatAssistant
  inProgress?: boolean
  /** In-memory only: user hit Stop on this page. Reload hydrates progress again. */
  generationStopped?: boolean
  /** Backend turn status (`success` / `error` / `interrupted`); absent for turns created locally. */
  status?: string
  processingTime?: number
  thoughts?: Thought[]
  /** Files the user uploaded with this turn (user side only). */
  fileNames?: string[]
  /** Encoded tokens of the files the assistant published during this turn (assistant side). */
  generatedFileNames?: string[]
  /** Set while a just-finished, otherwise-empty turn is still checking for published files. */
  filesCheck?: 'pending' | 'failed'
  userMark?: UserMark | null
  debug?: any
  loginUrl?: string
  workflowExecution?: ChatWorkflowExecution
  /** Server-assigned turn index, decoupled from local array slot in `chat.history`. */
  historyIndex?: number
  /** The backend's key of the history entry; null when the backend sent none */
  entryKey?: HistoryRef | null
  messageIndex?: number
  stream?: Stream | null
  /** Observable: a send or decide stream is being read into the entry now (set by `sendEnded`) */
  reading?: boolean
  mcpAuthPromptRows?: MCPAuthGateServer[] | null
  gitlabAuthPrompt?: GitLabConnectRequired | null
  jiraAuthPrompt?: JiraConnectRequired | null
  confluenceAuthPrompt?: ConfluenceConnectRequired | null
  executionId: string | null
  executionStatus?: WorkflowExecutionStatus | null
  stopKind?: StopKind | null
  // The step a sign-in stop names; set with stopKind from the stop payload
  stopNodeName?: string | null
  /**
   * True when a later-appended turn references the same execution. The status copy on this
   * turn is kept as is, but only the latest turn decides whether the execution is live.
   */
  supersededExecutionTurn?: boolean
  workflowExecutionRef?: boolean
  stateId?: string | null
  /** A2UI envelopes emitted with this assistant turn (streamed or from history). */
  a2uiEnvelopes?: A2uiEnvelope[] | null
  /** Structured A2UI answer carried by this user turn. */
  a2uiAction?: A2uiActionEnvelope | null
  a2uiDataModel?: A2uiDataModel | null
}

/** Narrowed standalone assistant-only turn (e.g. autonomous post-turn follow-up). */
export type AssistantOnlyChatMessage = ChatMessage & { entryKind: 'assistant_only' }

export type ChatHistoryGroup = ChatMessage[]

export interface AssistantData {
  id: string
  name: string
  iconUrl?: string
  conversationStarters?: string[]
  context?: string[]
  tools?: string[]
  type?: string
  hideToolOutputs?: boolean
  /** null/undefined/true = allowed; only explicit false disables */
  fileAttachmentEnabled?: boolean | null
  /** A minion whose session takes workspace files; absent for other kinds */
  supportsFiles?: boolean
}

export interface Conversation {
  id: string
  name?: string
  llmModel?: string | null
  /** The model the chat actually runs on, set by the backend; display only, never sent */
  effectiveModel?: string | null
  enableImageGeneration?: boolean | null
  imageGenerationModel?: string | null
  folder?: string
  pinned?: boolean
  isWorkflow?: boolean
  isGroup?: boolean
  isInterrupted?: boolean
  assistantIds: string[]
  initialAssistantId?: string
  initial_assistant_id?: string
  assistantData: AssistantData[]
  history: ChatHistoryGroup[]
  assistantID?: string
  assistantName?: string
  toolCallPolicy?: string | null
  /** Set for chats imported from an external client (Claude Code, Claude Desktop, …). */
  importSource?: ImportSourceKind | null
  /** Project of the assistant the chat was started with; scopes the model pickers. */
  project?: string | null
  projectId?: string
}

export interface ChatFolder {
  folder_name: string
  count?: number
}

export interface FeedbackSubmission {
  conversationId: string
  messageIndex: number
  author: MessageAuthor
  mark: MessageFeedbackMark
  comments?: string
  request?: string
  response?: string
  type?: FeedbackType | string
  assistant_id?: string
}

export interface FeedbackDeletion {
  conversationId: string
  feedbackId: string | number
  assistant_id?: string
  messageIndex: number
  author: MessageAuthor
}

export interface ChatMetrics {
  total_input_tokens: number
  total_output_tokens: number
  total_money_spent: number
  total_classifier_cost_usd?: number
  // Mutually exclusive: pending -> a final cost is coming; unavailable -> none will arrive
  // for this record. A flagged record renders the absent marker, not total_money_spent.
  money_spent_pending?: boolean
  money_spent_unavailable?: boolean
  headroom_tokens_saved?: number
  headroom_tokens_original?: number
}

export interface ChatShareResult {
  token: string
  url?: string
  expires_at?: string
}

// Backend entity formats (as received from API)
export interface AssistantDataBackend {
  assistant_id: string
  assistant_name: string
  assistant_icon: string
  conversation_starters?: string[]
  context?: { name: string }[]
  tools?: { name: string }[]
  assistant_type?: string
  hide_tool_outputs?: boolean
  /** A minion whose session takes workspace files; null or absent for other kinds */
  supports_files?: boolean | null
}

export interface ThoughtBackend {
  id: string
  tool_name?: string
  author_name?: string
  author_type?: string
  message: string
  input_text?: string
  children?: any[]
  output_format?: string
  in_progress?: boolean
  error?: boolean
  interrupted?: boolean
  parent_id?: string
  aborted?: boolean
  routing?: RoutingInfo | null
  truncated?: boolean
  metadata?: Record<string, unknown>
  /** Who produced the thought; a `gateway` thought is never altered by an agent frame. */
  source?: FrameOrigin
}

export interface HistoryItemBackend {
  historyIndex: number
  message: string | null
  messageRaw?: string
  date: string
  fileNames?: string[]
  assistantId?: string
  thoughts?: ThoughtBackend[]
  responseTime?: number
  userMark?: any
  executionId: string | null
  executionStatus?: WorkflowExecutionStatus | null
  stopKind?: StopKind | null
  workflowExecutionRef?: boolean
  stateId?: string | null
  a2uiEnvelopes?: A2uiEnvelope[] | null
  a2uiAction?: A2uiActionEnvelope | null
  a2uiDataModel?: A2uiDataModel | null
  in_progress?: boolean
  status?: string
  entryKey?: HistoryRef | null
  role?: 'user' | 'assistant' | 'User' | 'Assistant'
}

export interface ChatBackend {
  id: string
  conversation_name: string
  llm_model?: string
  effective_model?: string | null
  enable_image_generation?: boolean | null
  image_generation_model?: string | null
  folder?: string
  pinned?: boolean
  assistant_ids?: string[]
  initial_assistant_id?: string
  assistant_data?: AssistantDataBackend[]
  role?: string
  history: HistoryItemBackend[]
  is_workflow?: boolean
  is_workflow_conversation?: boolean
  import_source?: string | null
  tool_call_policy?: string | null
  project?: string | null
  /** Sent only on a history read with `include_live`, and only for a chat that has a live feed */
  live?: {
    cursor?: string | null
    decisions?: DecisionItem[]
    state?: ConversationState
  } | null
}

export interface StreamChunk {
  generated_chunk?: string
  thought?: Partial<Thought>
  last?: boolean
  generated?: string
  debug?: any
  a2ui?: A2uiEnvelope
  // Outcome fields carried by the terminal (`last`) chunk. The backend signals a failed
  // generation through `success: false` and/or a non-empty `execution_error` code, so the
  // terminal chunk alone decides whether the turn ended in an error.
  success?: boolean | null
  execution_error?: string | null
  agent_error?: { message?: string; error_code?: string } | null
  tool_errors?: unknown[] | null
  // Diagnostics only (tracebacks) — typed so the shape is known, never rendered, except
  // `error_details.message` of a `resume_refused` chunk.
  error_details?: { code?: number; message?: string } | null
}

export interface StreamChunkParseResult {
  chunkObjects: StreamChunk[]
  incompleteChunk: string | null
}
