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
import { describe, it, expect } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { AssistantData } from '@/types/entity/conversation'

import {
  getAssistantFeatures,
  messageFeatures,
  useAssistantFeatures,
} from '../useAssistantFeatures'

const ALL_ENABLED = {
  fileAttachment: true,
  modelSelector: true,
  skills: true,
  tools: true,
  usageDetails: true,
  workspace: true,
  clone: true,
  messageHistory: true,
}

const AGENTCORE_FEATURES = {
  fileAttachment: false,
  modelSelector: false,
  skills: false,
  tools: false,
  usageDetails: false,
  workspace: false,
  clone: false,
  messageHistory: true,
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
})

describe('getAssistantFeatures', () => {
  it('returns defaults for an unknown type', () => {
    expect(getAssistantFeatures('some_unknown_type')).toEqual(ALL_ENABLED)
  })

  it('returns the overrides of a known type', () => {
    expect(getAssistantFeatures(AssistantType.BEDROCK_AGENTCORE_RUNTIME)).toEqual(
      AGENTCORE_FEATURES
    )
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
    })
    expect(messageFeatures(undefined, {}).messageHistory).toBe(true)
  })

  it('keeps the view keys out of the chat-wide features', () => {
    const { result } = renderHook(() => useAssistantFeatures(chat.assistantData))
    expect(result.current).not.toHaveProperty('historyRefKind')
  })
})
