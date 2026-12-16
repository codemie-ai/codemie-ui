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

import { useSnapshot } from 'valtio'

import { AssistantType } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { appInfoStore } from '@/store/appInfo'
import { AssistantData } from '@/types/entity/conversation'
import { isConfigItemEnabled } from '@/utils/settings'

export interface AssistantFeatures {
  fileAttachment: boolean
  modelSelector: boolean
  skills: boolean
  tools: boolean
  usageDetails: boolean
  workspace: boolean
  clone: boolean
  imageGeneration: boolean
  /** Edit, Resend and Delete on the assistant's messages */
  messageHistory: boolean
  publish: boolean
  aiGeneration: boolean
  assistantConfig: boolean
  codeminionConfig: boolean
  sessionStatus: boolean
  /** Opening the assistant's edit form */
  edit: boolean
  /** Starting a new chat with the assistant */
  startChat: boolean
}

/** Per-message keys: they have no chat-wide boolean AND, only `messageFeatures` resolves them. */
export interface MessageViewFeatures {
  /** How the message's steps render: `default`, or a source's own view (`codeminion`) */
  stepView: string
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
  imageGeneration: true,
  messageHistory: true,
  publish: true,
  aiGeneration: true,
  assistantConfig: true,
  codeminionConfig: false,
  sessionStatus: false,
  edit: true,
  startChat: true,
}

const DEFAULT_VIEW_FEATURES: MessageViewFeatures = {
  stepView: 'default',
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
    imageGeneration: false,
    skills: false,
    tools: false,
    usageDetails: false,
    workspace: false,
    clone: false,
  },
  [AssistantType.CODEMINION]: {
    modelSelector: false,
    imageGeneration: false,
    skills: false,
    tools: false,
    clone: false,
    publish: false,
    messageHistory: false,
    aiGeneration: false,
    assistantConfig: false,
    codeminionConfig: true,
    sessionStatus: true,
    stepView: 'codeminion',
    historyRefKind: 'codeminion',
  },
}

export function getAssistantFeatures(type: string | undefined): AssistantFeatures {
  // Per-message view keys live in the same table but are not chat-wide features
  const overrides = { ...FEATURE_OVERRIDES[type as AssistantType] }
  delete overrides.stepView
  delete overrides.historyRefKind
  return { ...DEFAULT_FEATURES, ...overrides }
}

function pickViewFeatures(type: string | undefined): MessageViewFeatures {
  const { stepView, historyRefKind } = {
    ...DEFAULT_VIEW_FEATURES,
    ...FEATURE_OVERRIDES[type as AssistantType],
  }
  return { stepView, historyRefKind }
}

/**
 * What a CodeMinion's gates read: the CodeMinions feature flag, and whether its conversation's session
 * takes workspace files (`undefined` when no caller knows it, which leaves attachment off).
 */
export interface CodeMinionsContext {
  enabled: boolean
  supportsFiles?: boolean
}

/**
 * With the CodeMinions feature flag off a CodeMinion keeps its other features (and its view
 * keys), but loses file attachment, the session status, its config sections, the edit form and new chats.
 * `assistantConfig` stays off, so the ordinary sections never take its place. With the flag on, file
 * attachment follows `supportsFiles`.
 */
export function withCodeMinionsFlag(
  features: AssistantFeatures,
  type: string | undefined,
  { enabled, supportsFiles }: CodeMinionsContext
): AssistantFeatures {
  if (type !== AssistantType.CODEMINION) return features
  if (!enabled) {
    return {
      ...features,
      fileAttachment: false,
      codeminionConfig: false,
      sessionStatus: false,
      edit: false,
      startChat: false,
    }
  }
  return { ...features, fileAttachment: features.fileAttachment && supportsFiles === true }
}

export function useCodeMinionsEnabled(): boolean {
  const { configs } = useSnapshot(appInfoStore)
  return isConfigItemEnabled(configs, FEATURE_FLAGS.CODEMINIONS)
}

/** Features every assistant of the chat must keep on for the chat to keep them on */
const EVERY_ASSISTANT_KEYS = [
  'modelSelector',
  'skills',
  'tools',
  'usageDetails',
  'workspace',
  'clone',
  'imageGeneration',
  'messageHistory',
  'publish',
  'aiGeneration',
  'assistantConfig',
  'edit',
  'startChat',
] as const

/** Folds one assistant into the chat-wide features: each key ANDs; file attachment also needs the assistant's own setting */
const allOf = (
  acc: AssistantFeatures,
  own: AssistantFeatures,
  assistant: AssistantData
): AssistantFeatures => {
  const next: AssistantFeatures = {
    ...acc,
    fileAttachment:
      acc.fileAttachment && own.fileAttachment && assistant.fileAttachmentEnabled !== false,
  }
  for (const key of EVERY_ASSISTANT_KEYS) next[key] = acc[key] && own[key]
  return next
}

function resolveFeatures(
  assistants: readonly AssistantData[],
  codeMinions: CodeMinionsContext
): AssistantFeatures {
  const featuresOf = (a: AssistantData) =>
    withCodeMinionsFlag(getAssistantFeatures(a.type), a.type, codeMinions)

  const features = assistants.reduce<AssistantFeatures>(
    (acc, assistant) => allOf(acc, featuresOf(assistant), assistant),
    { ...DEFAULT_FEATURES }
  )

  // Opt-in keys: codeminionConfig only when every assistant enables it. sessionStatus when any
  // does: the chat has one conversation_state for every kind (§8.4), so a chat mixing an
  // assistant and a CodeMinion shows the session badge and Stop
  const everyEnables = (key: 'codeminionConfig') =>
    assistants.length > 0 && assistants.every((a) => featuresOf(a)[key])
  const anyEnables = (key: 'sessionStatus') => assistants.some((a) => featuresOf(a)[key])

  return {
    ...features,
    codeminionConfig: everyEnables('codeminionConfig'),
    sessionStatus: anyEnables('sessionStatus'),
  }
}

/**
 * The chat-wide features. `supportsFiles` is whether the chat's conversation takes workspace files; the
 * caller resolves it (workspace first, then the minion record), and only a CodeMinion reads it.
 */
export function useAssistantFeatures(
  assistants: readonly AssistantData[],
  supportsFiles = false
): AssistantFeatures {
  return resolveFeatures(assistants, { enabled: useCodeMinionsEnabled(), supportsFiles })
}

interface ChatWithAssistants {
  assistantData?: readonly AssistantData[]
}

// A message resolves without its conversation's workspace: no file attachment for a CodeMinion here
const MESSAGE_CODEMINIONS: CodeMinionsContext = { enabled: true, supportsFiles: false }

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
    return { ...resolveFeatures([own], MESSAGE_CODEMINIONS), ...pickViewFeatures(own.type) }
  }

  const view = { ...DEFAULT_VIEW_FEATURES }
  if (assistants.length > 0) {
    const kinds = assistants.map((a) => pickViewFeatures(a.type))
    if (kinds.every((k) => k.stepView === kinds[0].stepView)) view.stepView = kinds[0].stepView
    if (kinds.every((k) => k.historyRefKind === kinds[0].historyRefKind))
      view.historyRefKind = kinds[0].historyRefKind
  }
  return { ...resolveFeatures(assistants, MESSAGE_CODEMINIONS), ...view }
}
