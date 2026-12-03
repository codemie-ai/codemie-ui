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

import { describe, expect, it } from 'vitest'

import { MessageStatus, type ChatBackend, type ChatMessage } from '@/types/entity/conversation'

import { emptyAnswerOptions, isAgentEmptyAnswer, isEmptyAnswerTurn } from '../chatEmptyAnswer'
import { transformChatBEtoFE } from '../chatHelpers'

const turn = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({ role: 'Assistant', inProgress: false, ...overrides } as ChatMessage)

describe('isEmptyAnswerTurn', () => {
  it('reports a finished turn with nothing to show', () => {
    expect(isEmptyAnswerTurn(turn())).toBe(true)
  })

  it('does not report a turn with text or files', () => {
    expect(isEmptyAnswerTurn(turn({ response: 'hi' }))).toBe(false)
    expect(isEmptyAnswerTurn(turn({ generatedFileNames: ['a.pdf'] }))).toBe(false)
  })

  it('never reports in-progress or stopped turns', () => {
    expect(isEmptyAnswerTurn(turn({ inProgress: true }))).toBe(false)
    expect(isEmptyAnswerTurn(turn({ generationStopped: true }))).toBe(false)
  })

  it('reports a stored failed workflow turn but not an empty successful one', () => {
    expect(isEmptyAnswerTurn(turn({ status: MessageStatus.Error }), { isWorkflow: true })).toBe(
      true
    )
    expect(isEmptyAnswerTurn(turn(), { isWorkflow: true })).toBe(false)
  })

  it.each(['A2A', 'bedrock_agent', 'bedrock_agentcore_runtime'])(
    'does not report an empty successful %s reply but still reports a stored failure',
    (assistantType) => {
      expect(isEmptyAnswerTurn(turn(), { assistantType })).toBe(false)
      expect(isEmptyAnswerTurn(turn({ status: MessageStatus.Error }), { assistantType })).toBe(true)
    }
  )

  it('still reports an empty reply of an ordinary assistant type', () => {
    expect(isEmptyAnswerTurn(turn(), { assistantType: 'Regular' })).toBe(true)
  })

  it('reads the assistant type of the message from the chat', () => {
    const chat = { isWorkflow: false, assistantData: [{ id: 'a1', name: 'A', type: 'A2A' }] }

    expect(emptyAnswerOptions(chat, { assistantId: 'a1' })).toEqual({
      isWorkflow: false,
      assistantType: 'A2A',
    })
    expect(emptyAnswerOptions(undefined, undefined)).toEqual({
      isWorkflow: false,
      assistantType: undefined,
    })
  })
})

describe('shared conversation payload', () => {
  const sharedChat = (assistantType?: string) =>
    transformChatBEtoFE({
      id: 'c1',
      conversation_name: 'Shared',
      history: [],
      assistant_ids: ['a1'],
      assistant_data: [{ assistant_id: 'a1', assistant_name: 'A', assistant_type: assistantType }],
    } as unknown as ChatBackend)

  it.each(['A2A', 'bedrock_agent', 'bedrock_agentcore_runtime'])(
    'exempts an empty successful %s reply when the shared payload carries the type',
    (assistantType) => {
      const options = emptyAnswerOptions(sharedChat(assistantType), { assistantId: 'a1' })

      expect(isEmptyAnswerTurn(turn(), options)).toBe(false)
    }
  )

  it('reports an empty reply when the payload carries no type', () => {
    const options = emptyAnswerOptions(sharedChat(), { assistantId: 'a1' })

    expect(isEmptyAnswerTurn(turn(), options)).toBe(true)
  })
})

describe('isAgentEmptyAnswer', () => {
  it('recognises the backend code in execution_error and agent_error', () => {
    expect(isAgentEmptyAnswer({ execution_error: 'agent_empty_answer' })).toBe(true)
    expect(isAgentEmptyAnswer({ agent_error: { error_code: 'agent_empty_answer' } })).toBe(true)
  })

  it('ignores other outcomes', () => {
    expect(isAgentEmptyAnswer({ execution_error: 'other' })).toBe(false)
    expect(isAgentEmptyAnswer({})).toBe(false)
    expect(isAgentEmptyAnswer(null)).toBe(false)
  })
})
