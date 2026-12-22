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

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { appInfoStore } from '@/store/appInfo'
import { AssistantData } from '@/types/entity/conversation'

import {
  getAssistantFeatures,
  messageFeatures,
  useAssistantFeatures,
  useCodeMinionsEnabled,
  withCodeMinionsFlag,
} from '../useAssistantFeatures'

const setCodeMinionsFlag = (enabled: boolean) => {
  appInfoStore.configs = [
    { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled } },
  ] as typeof appInfoStore.configs
}

const ALL_ENABLED = {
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

const AGENTCORE_FEATURES = {
  fileAttachment: false,
  modelSelector: false,
  skills: false,
  tools: false,
  usageDetails: false,
  workspace: false,
  clone: false,
  imageGeneration: false,
  messageHistory: true,
  publish: true,
  aiGeneration: true,
  assistantConfig: true,
  codeminionConfig: false,
  sessionStatus: false,
  edit: true,
  startChat: true,
}

const makeAssistant = (id: string, type: string): AssistantData => ({ id, name: id, type })

describe('useAssistantFeatures', () => {
  it('returns all features enabled when assistants array is empty', () => {
    const { result } = renderHook(() => useAssistantFeatures([]))
    expect(result.current).toEqual(ALL_ENABLED)
  })

  it('returns all features enabled for a regular assistant', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('a1', AssistantType.CODEMIE)])
    )
    expect(result.current).toEqual(ALL_ENABLED)
  })

  it('returns all features enabled when assistant type is unknown', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('a1', 'some_unknown_type')])
    )
    expect(result.current).toEqual(ALL_ENABLED)
  })

  it('disables all features for a BEDROCK_AGENTCORE_RUNTIME assistant', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('ac1', AssistantType.BEDROCK_AGENTCORE_RUNTIME)])
    )
    expect(result.current).toEqual(AGENTCORE_FEATURES)
  })

  it('disables features when any assistant in the array is BEDROCK_AGENTCORE_RUNTIME', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('a1', AssistantType.CODEMIE),
        makeAssistant('ac1', AssistantType.BEDROCK_AGENTCORE_RUNTIME),
      ])
    )
    expect(result.current).toEqual(AGENTCORE_FEATURES)
  })

  it('disables clone for BEDROCK assistant', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('a1', AssistantType.BEDROCK)])
    )
    expect(result.current).toEqual({ ...ALL_ENABLED, clone: false })
  })

  it('disables clone when any assistant in the array is A2A', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('a1', AssistantType.CODEMIE),
        makeAssistant('a2', AssistantType.A2A),
      ])
    )
    expect(result.current).toEqual({ ...ALL_ENABLED, clone: false })
  })

  it('returns all features enabled when all assistants are regular types', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('a1', AssistantType.CODEMIE),
        makeAssistant('a2', AssistantType.REMOTE),
      ])
    )
    expect(result.current).toEqual(ALL_ENABLED)
  })

  it('disables fileAttachment when any assistant has fileAttachmentEnabled false', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        { id: 'a1', name: 'a1', type: AssistantType.CODEMIE, fileAttachmentEnabled: true },
        { id: 'a2', name: 'a2', type: AssistantType.CODEMIE, fileAttachmentEnabled: false },
      ])
    )
    expect(result.current.fileAttachment).toBe(false)
  })

  it('keeps fileAttachment enabled when fileAttachmentEnabled is null or undefined', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        { id: 'a1', name: 'a1', type: AssistantType.CODEMIE, fileAttachmentEnabled: null },
        { id: 'a2', name: 'a2', type: AssistantType.CODEMIE },
      ])
    )
    expect(result.current.fileAttachment).toBe(true)
  })

  it('enables fileAttachment for a chat with only a minion that supports files', () => {
    setCodeMinionsFlag(true)
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('c1', AssistantType.CODEMINION)], true)
    )
    expect(result.current.fileAttachment).toBe(true)
  })

  it('disables fileAttachment for a minion chat that does not support files, even with the flag on', () => {
    setCodeMinionsFlag(true)
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('c1', AssistantType.CODEMINION)])
    )
    expect(result.current.fileAttachment).toBe(false)
  })

  it('leaves an ordinary assistant unaffected by supportsFiles', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('a1', AssistantType.CODEMIE)])
    )
    expect(result.current.fileAttachment).toBe(true)
  })

  it('disables fileAttachment for a minion chat when an assistant disables attachments', () => {
    setCodeMinionsFlag(true)
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('c1', AssistantType.CODEMINION),
        { id: 'a1', name: 'a1', type: AssistantType.CODEMIE, fileAttachmentEnabled: false },
      ])
    )
    expect(result.current.fileAttachment).toBe(false)
  })
})

describe('getAssistantFeatures', () => {
  it('turns off exactly the assistant-only features for codeminion', () => {
    expect(getAssistantFeatures(AssistantType.CODEMINION)).toEqual({
      ...ALL_ENABLED,
      skills: false,
      tools: false,
      clone: false,
      publish: false,
      imageGeneration: false,
      messageHistory: false,
      aiGeneration: false,
      assistantConfig: false,
      codeminionConfig: true,
      sessionStatus: true,
      edit: true,
      startChat: true,
    })
  })

  it('keeps usageDetails and workspace enabled for codeminion', () => {
    const features = getAssistantFeatures(AssistantType.CODEMINION)
    expect(features.usageDetails).toBe(true)
    expect(features.workspace).toBe(true)
  })

  it('keeps imageGeneration disabled for BEDROCK_AGENTCORE_RUNTIME', () => {
    expect(getAssistantFeatures(AssistantType.BEDROCK_AGENTCORE_RUNTIME).imageGeneration).toBe(
      false
    )
  })

  it('returns defaults for an unknown type', () => {
    expect(getAssistantFeatures('some_unknown_type')).toEqual(ALL_ENABLED)
  })

  it('returns the overrides of a known type', () => {
    expect(getAssistantFeatures(AssistantType.BEDROCK_AGENTCORE_RUNTIME)).toEqual(
      AGENTCORE_FEATURES
    )
  })
})

describe('useAssistantFeatures with codeminion', () => {
  beforeEach(() => setCodeMinionsFlag(true))
  it('enables codeminionConfig when every assistant is a codeminion', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('c1', AssistantType.CODEMINION)])
    )
    expect(result.current.codeminionConfig).toBe(true)
    expect(result.current.messageHistory).toBe(false)
  })

  it('keeps codeminionConfig off when a regular assistant is mixed in', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('c1', AssistantType.CODEMINION),
        makeAssistant('a1', AssistantType.CODEMIE),
      ])
    )
    expect(result.current.codeminionConfig).toBe(false)
  })

  it('turns sessionStatus on when any assistant of the chat enables it', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('a1', AssistantType.CODEMIE),
        makeAssistant('c1', AssistantType.CODEMINION),
      ])
    )
    expect(result.current.sessionStatus).toBe(true)
  })

  it('keeps sessionStatus off in a chat of ordinary assistants only', () => {
    const { result } = renderHook(() =>
      useAssistantFeatures([
        makeAssistant('a1', AssistantType.CODEMIE),
        makeAssistant('a2', AssistantType.CODEMIE),
      ])
    )
    expect(result.current.sessionStatus).toBe(false)
  })
})

describe('withCodeMinionsFlag', () => {
  const codeminion = () => getAssistantFeatures(AssistantType.CODEMINION)

  it('clears modelSelector, codeminionConfig, sessionStatus, edit and fileAttachment of a CodeMinion when the flag is off', () => {
    const features = withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, { enabled: false })
    expect(features).toEqual({
      ...codeminion(),
      modelSelector: false,
      fileAttachment: false,
      codeminionConfig: false,
      sessionStatus: false,
      edit: false,
      startChat: false,
    })
  })

  it('gives a CodeMinion file attachment only when it supports files', () => {
    expect(
      withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, {
        enabled: true,
        supportsFiles: true,
      }).fileAttachment
    ).toBe(true)
    expect(
      withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, {
        enabled: true,
        supportsFiles: false,
      }).fileAttachment
    ).toBe(false)
    expect(
      withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, { enabled: true }).fileAttachment
    ).toBe(false)
  })

  it('keeps a CodeMinion unchanged when the flag is on', () => {
    expect(
      withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, {
        enabled: true,
        supportsFiles: true,
      })
    ).toEqual(codeminion())
  })

  it('leaves an ordinary assistant unchanged when the flag is off', () => {
    const features = getAssistantFeatures(AssistantType.CODEMIE)
    expect(withCodeMinionsFlag(features, AssistantType.CODEMIE, { enabled: false })).toEqual(
      features
    )
  })

  it('does not turn the ordinary sections on for a CodeMinion with the flag off', () => {
    const features = withCodeMinionsFlag(codeminion(), AssistantType.CODEMINION, { enabled: false })
    expect(features.assistantConfig).toBe(false)
  })
})

describe('useCodeMinionsEnabled and the flag in useAssistantFeatures', () => {
  it('reads the CodeMinions feature flag from the app configs', () => {
    setCodeMinionsFlag(false)
    expect(renderHook(() => useCodeMinionsEnabled()).result.current).toBe(false)
    setCodeMinionsFlag(true)
    expect(renderHook(() => useCodeMinionsEnabled()).result.current).toBe(true)
  })

  it('withdraws the CodeMinion session and config features when the flag is off', () => {
    setCodeMinionsFlag(false)
    const { result } = renderHook(() =>
      useAssistantFeatures([makeAssistant('c1', AssistantType.CODEMINION)])
    )
    expect(result.current.codeminionConfig).toBe(false)
    expect(result.current.sessionStatus).toBe(false)
    expect(result.current.edit).toBe(false)
  })

  it('keeps the view keys of a CodeMinion message when the flag is off', () => {
    setCodeMinionsFlag(false)
    const features = messageFeatures(
      { assistantData: [makeAssistant('cm1', AssistantType.CODEMINION)] },
      { assistantId: 'cm1' }
    )
    expect(features.stepView).toBe('codeminion')
    expect(features.historyRefKind).toBe('codeminion')
  })
})

describe('messageFeatures with codeminion', () => {
  const chat = {
    assistantData: [
      makeAssistant('a1', AssistantType.CODEMIE),
      makeAssistant('cm1', AssistantType.CODEMINION),
    ],
  }

  it('resolves messageHistory per message by its assistant in a mixed chat', () => {
    expect(messageFeatures(chat, { assistantId: 'a1' }).messageHistory).toBe(true)
    expect(messageFeatures(chat, { assistantId: 'cm1' }).messageHistory).toBe(false)
  })

  it('applies the CodeMinion overrides for the per-message keys', () => {
    const codeminion = messageFeatures(chat, { assistantId: 'cm1' })
    expect(codeminion.stepView).toBe('codeminion')
    expect(codeminion.historyRefKind).toBe('codeminion')
    expect(codeminion.sessionStatus).toBe(true)

    const ordinary = messageFeatures(chat, { assistantId: 'a1' })
    expect(ordinary.stepView).toBe('default')
    expect(ordinary.historyRefKind).toBe('assistant')
    expect(ordinary.sessionStatus).toBe(false)
  })

  it('takes the view keys from a CodeMinion-only chat when the message has no known assistant', () => {
    const cmChat = { assistantData: [makeAssistant('cm1', AssistantType.CODEMINION)] }
    const features = messageFeatures(cmChat, {})
    expect(features.stepView).toBe('codeminion')
    expect(features.historyRefKind).toBe('codeminion')
  })

  it('keeps the view keys out of the chat-wide features', () => {
    const { result } = renderHook(() => useAssistantFeatures(chat.assistantData))
    expect(result.current).not.toHaveProperty('stepView')
    expect(result.current).not.toHaveProperty('historyRefKind')
  })
})

describe('messageFeatures', () => {
  const chat = {
    assistantData: [
      makeAssistant('a1', AssistantType.CODEMIE),
      makeAssistant('ac1', AssistantType.BEDROCK_AGENTCORE_RUNTIME),
    ],
  }

  it('resolves the features of one message by its own assistant in a mixed chat', () => {
    expect(messageFeatures(chat, { assistantId: 'a1' }).fileAttachment).toBe(true)
    expect(messageFeatures(chat, { assistantId: 'ac1' }).fileAttachment).toBe(false)
  })

  it('gives a CodeMinion message no file attachment, since a message resolves without a workspace', () => {
    const minionChat = { assistantData: [makeAssistant('c1', AssistantType.CODEMINION)] }
    expect(messageFeatures(minionChat, { assistantId: 'c1' }).fileAttachment).toBe(false)
  })

  it('gives every assistant kind the assistant history_ref kind', () => {
    expect(messageFeatures(chat, { assistantId: 'a1' }).historyRefKind).toBe('assistant')
    expect(messageFeatures(chat, { assistantId: 'ac1' }).historyRefKind).toBe('assistant')
    expect(messageFeatures(chat, {}).historyRefKind).toBe('assistant')
  })

  it('keeps Edit, Resend and Delete for every assistant kind', () => {
    expect(messageFeatures(chat, { assistantId: 'a1' }).messageHistory).toBe(true)
    expect(messageFeatures(chat, { assistantId: 'ac1' }).messageHistory).toBe(true)
  })

  it('falls back to chat-wide resolution for an unknown or missing assistantId', () => {
    expect(messageFeatures(chat, { assistantId: 'zzz' }).fileAttachment).toBe(false)
    expect(messageFeatures(chat, {}).fileAttachment).toBe(false)
    const ordinaryChat = { assistantData: [makeAssistant('a1', AssistantType.CODEMIE)] }
    expect(messageFeatures(ordinaryChat, { assistantId: 'zzz' })).toEqual({
      ...ALL_ENABLED,
      historyRefKind: 'assistant',
      stepView: 'default',
    })
    expect(messageFeatures(undefined, {}).messageHistory).toBe(true)
  })

  it('keeps the view keys out of the chat-wide features', () => {
    const { result } = renderHook(() => useAssistantFeatures(chat.assistantData))
    expect(result.current).not.toHaveProperty('historyRefKind')
  })
})
