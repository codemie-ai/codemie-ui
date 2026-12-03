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

import { AssistantType } from '@/constants/assistants'
import { MessageStatus, type ChatMessage, type Conversation } from '@/types/entity/conversation'

const isFailedStatus = (status?: string): boolean => status?.toLowerCase() === MessageStatus.Error

// Their backends report an empty reply as a successful turn on purpose, so it is not a failure here.
const CONTENT_CHECK_EXEMPT_TYPES: readonly string[] = [
  AssistantType.A2A,
  AssistantType.BEDROCK,
  AssistantType.BEDROCK_AGENTCORE_RUNTIME,
]

export const AGENT_EMPTY_ANSWER_CODE = 'agent_empty_answer'

/** True when a terminal chunk or non-stream body reports the backend's empty-answer failure. */
export const isAgentEmptyAnswer = (
  payload: { execution_error?: string | null; agent_error?: { error_code?: string } | null } | null
): boolean =>
  payload?.execution_error === AGENT_EMPTY_ANSWER_CODE ||
  payload?.agent_error?.error_code === AGENT_EMPTY_ANSWER_CODE

const isSuccessOrAbsent = (status?: string): boolean =>
  !status || status.toLowerCase() === MessageStatus.Success

/**
 * True when an AI turn finished without an answer: it either carries a failed backend status, or it
 * is a finished turn that has nothing to show (no text, thoughts, auth prompts, A2UI, files).
 * Stopped, interrupted and in-progress turns are never reported. Workflow, A2A and Bedrock turns
 * are reported only when stored failed.
 */
export interface EmptyAnswerOptions {
  isWorkflow?: boolean
  assistantType?: string
}

/** The options `isEmptyAnswerTurn` needs for a message of the given chat. */
export const emptyAnswerOptions = (
  chat: Pick<Conversation, 'isWorkflow' | 'assistantData'> | null | undefined,
  message: Pick<ChatMessage, 'assistantId'> | undefined
): EmptyAnswerOptions => ({
  isWorkflow: !!chat?.isWorkflow,
  assistantType: chat?.assistantData?.find((assistant) => assistant.id === message?.assistantId)
    ?.type,
})

export const isEmptyAnswerTurn = (
  message: ChatMessage | undefined,
  opts: EmptyAnswerOptions = {}
): boolean => {
  if (!message) return false
  if (message.inProgress || message.generationStopped) return false
  if (isFailedStatus(message.status)) return true
  if (opts.isWorkflow || message.filesCheck) return false
  if (opts.assistantType && CONTENT_CHECK_EXEMPT_TYPES.includes(opts.assistantType)) return false
  if (!isSuccessOrAbsent(message.status)) return false

  const hasText = Boolean(message.response?.trim() || message.stream?.getStream?.())
  return !(
    hasText ||
    message.thoughts?.length ||
    message.mcpAuthPromptRows?.length ||
    message.gitlabAuthPrompt ||
    message.jiraAuthPrompt ||
    message.confluenceAuthPrompt ||
    message.a2uiEnvelopes?.length ||
    message.executionStatus ||
    message.generatedFileNames?.length ||
    message.loginUrl
  )
}
