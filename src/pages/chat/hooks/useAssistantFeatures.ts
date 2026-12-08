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
import { AssistantData } from '@/types/entity/conversation'

export interface AssistantFeatures {
  fileAttachment: boolean
  modelSelector: boolean
  skills: boolean
  tools: boolean
  usageDetails: boolean
  workspace: boolean
  clone: boolean
  /** Edit, Resend and Delete on the assistant's messages */
  messageHistory: boolean
}

/** Per-message keys: they have no chat-wide boolean AND, only `messageFeatures` resolves them. */
export interface MessageViewFeatures {
  /** The `history_ref.kind` of the live frames of the message's turns (§11.1) */
  historyRefKind: string
}

export type MessageFeatures = AssistantFeatures & MessageViewFeatures

type FeatureTable = AssistantFeatures & MessageViewFeatures

const DEFAULT_FEATURES: AssistantFeatures = {
  fileAttachment: true,
  modelSelector: true,
  skills: true,
  tools: true,
  usageDetails: true,
  workspace: true,
  clone: true,
  messageHistory: true,
}

const DEFAULT_VIEW_FEATURES: MessageViewFeatures = {
  historyRefKind: 'assistant',
}

// Seam: another assistant kind sets its own row here (its `historyRefKind`, hidden message actions)
const FEATURE_OVERRIDES: Partial<Record<AssistantType, Partial<FeatureTable>>> = {
  [AssistantType.A2A]: {
    clone: false,
  },
  [AssistantType.BEDROCK]: {
    clone: false,
  },
  [AssistantType.BEDROCK_AGENTCORE_RUNTIME]: {
    fileAttachment: false,
    modelSelector: false,
    skills: false,
    tools: false,
    usageDetails: false,
    workspace: false,
    clone: false,
  },
}

export function getAssistantFeatures(type: string | undefined): AssistantFeatures {
  // Per-message view keys live in the same table but are not chat-wide features
  const overrides = { ...FEATURE_OVERRIDES[type as AssistantType] }
  delete overrides.historyRefKind
  return { ...DEFAULT_FEATURES, ...overrides }
}

function pickViewFeatures(type: string | undefined): MessageViewFeatures {
  const { historyRefKind } = {
    ...DEFAULT_VIEW_FEATURES,
    ...FEATURE_OVERRIDES[type as AssistantType],
  }
  return { historyRefKind }
}

function resolveFeatures(assistants: readonly AssistantData[]): AssistantFeatures {
  return assistants.reduce<AssistantFeatures>(
    (acc, assistant) => {
      const own = getAssistantFeatures(assistant.type)
      return {
        fileAttachment:
          acc.fileAttachment && own.fileAttachment && assistant.fileAttachmentEnabled !== false,
        modelSelector: acc.modelSelector && own.modelSelector,
        skills: acc.skills && own.skills,
        tools: acc.tools && own.tools,
        usageDetails: acc.usageDetails && own.usageDetails,
        workspace: acc.workspace && own.workspace,
        clone: acc.clone && own.clone,
        messageHistory: acc.messageHistory && own.messageHistory,
      }
    },
    { ...DEFAULT_FEATURES }
  )
}

export function useAssistantFeatures(assistants: readonly AssistantData[]): AssistantFeatures {
  return resolveFeatures(assistants)
}

interface ChatWithAssistants {
  assistantData?: readonly AssistantData[]
}

/**
 * Features of one message: its own assistant (message.assistantId -> chat.assistantData type)
 * decides; an unknown assistant falls back to the chat-wide resolution.
 */
export function messageFeatures(
  chat: ChatWithAssistants | null | undefined,
  message: { assistantId?: string }
): MessageFeatures {
  const assistants = chat?.assistantData ?? []
  const own = message.assistantId ? assistants.find((a) => a.id === message.assistantId) : undefined

  if (own) {
    return { ...resolveFeatures([own]), ...pickViewFeatures(own.type) }
  }

  const view = { ...DEFAULT_VIEW_FEATURES }
  if (assistants.length > 0) {
    const kinds = assistants.map((a) => pickViewFeatures(a.type))
    if (kinds.every((k) => k.historyRefKind === kinds[0].historyRefKind))
      view.historyRefKind = kinds[0].historyRefKind
  }
  return { ...resolveFeatures(assistants), ...view }
}
