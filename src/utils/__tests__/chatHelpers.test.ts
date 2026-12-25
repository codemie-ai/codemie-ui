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

import { describe, expect, it, vi } from 'vitest'

import { ROLE_ASSISTANT, ROLE_USER } from '@/constants'
import { WORKFLOW_FINAL_STATUSES, WORKFLOW_STATUSES } from '@/constants/workflows'
import { pausedHistoryItemBackend } from '@/store/__tests__/fixtures/toolCallResume.fixtures'
import type { ChatBackend } from '@/types/entity/conversation'
import {
  getChatBEMessageIndex,
  hidesToolOutputs,
  resolveHideToolOutputs,
  transformChatBEtoFE,
  transformChatHistoryFEtoBE,
} from '@/utils/chatHelpers'

vi.mock('@/constants', () => ({ ROLE_ASSISTANT: 'assistant', ROLE_USER: 'user' }))

describe('transformChatBEtoFE', () => {
  it('returns a transformed chat', () => {
    const chat = {
      id: '123',
      conversation_name: 'Test Chat',
      llm_model: 'gpt-4',
      folder: 'default',
      assistant_ids: ['123'],
      initial_assistant_id: '123',
      assistant_data: [],
      history: [],
    }

    const result = transformChatBEtoFE(chat)

    expect(result.id).toEqual('123')
  })

  it('maps effective_model onto effectiveModel, null when absent', () => {
    const base = {
      id: '1',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [],
    }

    expect(transformChatBEtoFE({ ...base, effective_model: 'gpt-4' } as any).effectiveModel).toBe(
      'gpt-4'
    )
    expect(transformChatBEtoFE(base as any).effectiveModel).toBeNull()
  })

  it('ignores a raw model_locked: the chat carries no switch flag', () => {
    const base = {
      id: '1',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [],
    }

    const chat = transformChatBEtoFE({
      ...base,
      llm_model: 'gpt-4',
      model_locked: false,
    } as any)

    expect(chat).not.toHaveProperty('modelLocked')
    expect(chat.llmModel).toBe('gpt-4')
  })

  it('maps hide_tool_outputs onto assistantData, defaulting to false', () => {
    const base = { assistant_name: 'A', assistant_icon: '' }
    const result = transformChatBEtoFE({
      id: '1',
      conversation_name: 'Test',
      assistant_ids: ['a', 'b'],
      initial_assistant_id: 'a',
      assistant_data: [
        { ...base, assistant_id: 'a', hide_tool_outputs: true },
        { ...base, assistant_id: 'b' },
      ],
      history: [],
    } as ChatBackend)

    expect(result.assistantData[0].hideToolOutputs).toBe(true)
    expect(result.assistantData[1].hideToolOutputs).toBe(false)
  })

  it('maps thought in_progress:true to aborted:true in history', () => {
    const chat: ChatBackend = {
      id: '1',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'user msg', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: 'response',
          date: '2024-01-01',
          executionId: null,
          thoughts: [{ id: 't1', message: '', in_progress: true, interrupted: false }],
        },
      ],
    }
    const result = transformChatBEtoFE(chat)
    expect(result.history[0]![0]!.thoughts![0]!.aborted).toBe(true)
    expect(result.history[0]![0]!.thoughts![0]!.interrupted).toBe(false)
    expect(result.history[0]![0]!.thoughts![0]!.in_progress).toBe(false)
  })

  it('preserves thought in_progress:true when assistant message is in_progress:true in history', () => {
    const chat: ChatBackend = {
      id: '1-active',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'user msg', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: '',
          date: '2024-01-01',
          executionId: null,
          in_progress: true,
          thoughts: [{ id: 't1', message: '', in_progress: true, interrupted: false }],
        },
      ],
    }
    const result = transformChatBEtoFE(chat)
    expect(result.history[0]![0]!.thoughts![0]!.in_progress).toBe(true)
    expect(result.history[0]![0]!.thoughts![0]!.aborted).toBe(false)
  })

  it('keeps thought interrupted:false when in_progress is false in history', () => {
    const chat: ChatBackend = {
      id: '2',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'user msg', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: 'response',
          date: '2024-01-01',
          executionId: null,
          thoughts: [{ id: 't1', message: 'result', in_progress: false, interrupted: false }],
        },
      ],
    }
    const result = transformChatBEtoFE(chat)
    expect(result.history[0]![0]!.thoughts![0]!.interrupted).toBe(false)
    expect(result.history[0]![0]!.thoughts![0]!.in_progress).toBe(false)
  })

  it('preserves explicit interrupted:true from backend regardless of in_progress', () => {
    const chat: ChatBackend = {
      id: '3',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'user msg', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: 'response',
          date: '2024-01-01',
          executionId: null,
          thoughts: [{ id: 't1', message: '', in_progress: false, interrupted: true }],
        },
      ],
    }
    const result = transformChatBEtoFE(chat)
    expect(result.history[0]![0]!.thoughts![0]!.interrupted).toBe(true)
  })

  it('preserves author_name and input_text for backend thoughts', () => {
    const chat = {
      id: '123',
      conversation_name: 'Test Chat',
      assistant_ids: ['assistant-1'],
      initial_assistant_id: 'assistant-1',
      assistant_data: [],
      history: [
        {
          historyIndex: 0,
          message: 'User prompt',
          messageRaw: 'User prompt',
          date: '2026-05-12T10:00:00.000Z',
          fileNames: [],
        },
        {
          historyIndex: 0,
          message: 'Assistant response',
          date: '2026-05-12T10:00:01.000Z',
          assistantId: 'assistant-1',
          thoughts: [
            {
              id: 'thought-1',
              author_name: 'Research Subagent',
              tool_name: 'delegate_task',
              author_type: 'Tool',
              message: 'Completed handoff',
              input_text: 'Investigate the flaky endpoint behavior',
              output_format: 'markdown',
            },
          ],
          executionId: null,
        },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0][0].thoughts).toEqual([
      expect.objectContaining({
        id: 'thought-1',
        author_name: 'Research Subagent',
        tool_name: 'delegate_task',
        input_text: 'Investigate the flaky endpoint behavior',
        message: 'Completed handoff',
      }),
    ])
  })

  it('maps a2ui envelopes, action and data model from backend history', () => {
    const envelopes = [
      { version: 'v0.9.1', createSurface: { surfaceId: 's1', catalogId: 'catalog' } },
      {
        version: 'v0.9.1',
        updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'Text' }] },
      },
    ]
    const action = { version: 'v0.9.1', action: { name: 'approve', surfaceId: 's1' } }
    const dataModel = { name: 'Ada' }
    const chat = {
      id: '1',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        {
          historyIndex: 0,
          message: 'name: Ada',
          date: '2026-05-12T10:00:00.000Z',
          executionId: null,
          a2uiAction: action,
          a2uiDataModel: dataModel,
        },
        {
          historyIndex: 0,
          message: '',
          date: '2026-05-12T10:00:01.000Z',
          executionId: null,
          a2uiEnvelopes: envelopes,
        },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0][0].a2uiEnvelopes).toEqual(envelopes)
    expect(result.history[0][0].a2uiAction).toEqual(action)
    expect(result.history[0][0].a2uiDataModel).toEqual(dataModel)
  })

  it('defaults a2ui fields to null when the backend sends none', () => {
    const chat = {
      id: '1',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'hi', date: '2026-05-12T10:00:00.000Z', executionId: null },
        { historyIndex: 0, message: 'hello', date: '2026-05-12T10:00:01.000Z', executionId: null },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0][0].a2uiEnvelopes).toBeNull()
    expect(result.history[0][0].a2uiAction).toBeNull()
    expect(result.history[0][0].a2uiDataModel).toBeNull()
  })

  const workflowHistoryChat = (assistantOverrides: Record<string, unknown> = {}): ChatBackend =>
    ({
      id: 'wf-1',
      conversation_name: 'WF',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      is_workflow: true,
      history: [
        { historyIndex: 0, message: 'hi', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: '',
          date: '2024-01-01',
          executionId: 'exec-1',
          workflowExecutionRef: true,
          executionStatus: WORKFLOW_STATUSES.RUNNING,
          thoughts: [
            {
              id: 's1',
              author_name: 'Find Items Todo',
              author_type: 'WorkflowState',
              message: '',
              input_text: 'Find changes',
              in_progress: true,
              interrupted: false,
              aborted: false,
            },
          ],
          ...assistantOverrides,
        },
      ],
    } as ChatBackend)

  it('preserves in-progress workflow thoughts when executionStatus is In Progress', () => {
    const result = transformChatBEtoFE(workflowHistoryChat())
    const message = result.history[0]![0]!
    expect(message.inProgress).toBe(true)
    expect(message.executionId).toBe('exec-1')
    expect(message.executionStatus).toBe(WORKFLOW_STATUSES.RUNNING)
    expect(message.workflowExecutionRef).toBe(true)
    expect(message.thoughts![0]!.in_progress).toBe(true)
    expect(message.thoughts![0]!.interrupted).toBe(false)
    expect(message.thoughts![0]!.aborted).toBe(false)
  })

  it('keeps Thinking state between steps when executionStatus is In Progress and no thought is in_progress', () => {
    const result = transformChatBEtoFE(
      workflowHistoryChat({
        thoughts: [
          {
            id: 's1',
            author_name: 'Find Items Todo',
            author_type: 'WorkflowState',
            message: 'done',
            in_progress: false,
            interrupted: false,
            aborted: false,
          },
        ],
      })
    )
    const message = result.history[0]![0]!
    expect(message.inProgress).toBe(true)
    expect(message.thoughts![0]!.in_progress).toBe(false)
    expect(message.thoughts![0]!.interrupted).toBe(false)
    expect(message.thoughts![0]!.aborted).toBe(false)
  })

  it.each(['RECOVERING'])('keeps a %s workflow turn active between steps', (status) => {
    const result = transformChatBEtoFE(
      workflowHistoryChat({ executionStatus: status, in_progress: false, thoughts: [] })
    )
    expect(result.history[0]![0]!.inProgress).toBe(true)
    expect(result.history[0]![0]!.executionStatus).toBe(status)
  })

  // NEEDS_TRIAGE waits for an operator, so the chat stops its spinner but keeps the status.
  it('does not keep a NEEDS_TRIAGE workflow turn active', () => {
    const message = transformChatBEtoFE(
      workflowHistoryChat({ executionStatus: WORKFLOW_STATUSES.NEEDS_TRIAGE, in_progress: false })
    ).history[0][0]
    expect(message.inProgress).toBe(false)
    expect(message.executionStatus).toBe(WORKFLOW_STATUSES.NEEDS_TRIAGE)
    expect(message.thoughts![0]).toMatchObject({ in_progress: false, aborted: true })
  })

  it.each(['RECOVERING'])('preserves active %s thought flags', (status) => {
    const message = transformChatBEtoFE(workflowHistoryChat({ executionStatus: status }))
      .history[0][0]
    expect(message.thoughts![0]).toMatchObject({ in_progress: true, aborted: false })
  })

  it.each(['RECOVERING'] as const)('activates only the latest turn of a %s execution', (status) => {
    const chat = workflowHistoryChat({
      executionStatus: status,
      message: 'previous answer',
      responseTime: 4,
    })
    chat.history.push(
      { historyIndex: 1, message: 'next', date: '2024-01-02', executionId: null },
      {
        historyIndex: 1,
        message: '',
        date: '2024-01-02',
        executionId: 'exec-1',
        workflowExecutionRef: true,
        executionStatus: status,
        thoughts: [{ id: 'next', message: '', in_progress: true }],
      }
    )
    const result = transformChatBEtoFE(chat)
    expect(result.history[0][0]).toMatchObject({
      response: 'previous answer',
      inProgress: false,
      processingTime: 4,
    })
    expect(result.history[1][0]).toMatchObject({ inProgress: true, executionStatus: status })
    expect(result.history[1][0].thoughts![0]).toMatchObject({ in_progress: true, aborted: false })
  })

  const pushInProgressTurn = (chat: ChatBackend, executionId: string) =>
    chat.history.push(
      { historyIndex: 1, message: 'next', date: '2024-01-02', executionId: null },
      {
        historyIndex: 1,
        message: '',
        date: '2024-01-02',
        executionId,
        workflowExecutionRef: true,
        executionStatus: WORKFLOW_STATUSES.RUNNING,
        thoughts: [],
      }
    )

  it('activates only the latest In Progress turn of a shared execution', () => {
    const chat = workflowHistoryChat({ message: 'previous answer' })
    pushInProgressTurn(chat, 'exec-1')
    const result = transformChatBEtoFE(chat)
    expect(result.history[0][0].inProgress).toBe(false)
    expect(result.history[1][0].inProgress).toBe(true)
  })

  it('keeps two different In Progress executions both active', () => {
    const chat = workflowHistoryChat()
    pushInProgressTurn(chat, 'exec-2')
    const result = transformChatBEtoFE(chat)
    expect(result.history[0][0].inProgress).toBe(true)
    expect(result.history[1][0].inProgress).toBe(true)
  })

  // The backend resume path appends a turn that reuses the execution's own historyIndex,
  // so append order, not historyIndex, decides which turn of an execution is the latest.
  const resumedExecutionChat = (): ChatBackend =>
    ({
      id: 'wf-1',
      conversation_name: 'WF',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      is_workflow: true,
      history: [
        { historyIndex: 0, message: 'u0', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: 'a0',
          date: '2024-01-01',
          executionId: 'exec-a',
          executionStatus: WORKFLOW_STATUSES.SUCCEEDED,
        },
        { historyIndex: 1, message: 'u1', date: '2024-01-02', executionId: null },
        {
          historyIndex: 1,
          message: 'b1',
          date: '2024-01-02',
          executionId: 'exec-b',
          executionStatus: WORKFLOW_STATUSES.SUCCEEDED,
        },
        { historyIndex: 2, message: 'u2', date: '2024-01-03', executionId: null },
        {
          historyIndex: 2,
          message: 'c2',
          date: '2024-01-03',
          executionId: 'exec-c',
          executionStatus: WORKFLOW_STATUSES.RUNNING,
          thoughts: [{ id: 'c-step', message: '', in_progress: true }],
        },
        { historyIndex: 1, message: 'resume', date: '2024-01-04', executionId: null },
        {
          historyIndex: 1,
          message: '',
          date: '2024-01-04',
          executionId: 'exec-c',
          executionStatus: WORKFLOW_STATUSES.RUNNING,
          thoughts: [{ id: 'r-step', message: '', in_progress: true }],
        },
      ],
    } as ChatBackend)

  it('activates the resume turn appended last, even with a lower historyIndex', () => {
    const result = transformChatBEtoFE(resumedExecutionChat())
    const resumeTurn = result.history[1][1]
    const olderTurn = result.history[2][0]
    expect(resumeTurn.request).toBe('resume')
    expect(resumeTurn.inProgress).toBe(true)
    expect(resumeTurn.thoughts![0]).toMatchObject({ in_progress: true, aborted: false })
    expect(olderTurn.inProgress).toBe(false)
    expect(olderTurn.executionStatus).toBe(WORKFLOW_STATUSES.RUNNING)
  })

  it('does not treat a succeeded workflow turn as in progress', () => {
    const result = transformChatBEtoFE(
      workflowHistoryChat({
        executionStatus: WORKFLOW_STATUSES.SUCCEEDED,
        message: 'final',
        thoughts: [
          {
            id: 's1',
            author_name: 'Find Items Todo',
            author_type: 'WorkflowState',
            message: 'done',
            in_progress: false,
            interrupted: false,
            aborted: false,
          },
        ],
      })
    )
    const message = result.history[0]![0]!
    expect(message.inProgress).toBe(false)
    expect(message.executionStatus).toBe(WORKFLOW_STATUSES.SUCCEEDED)
    expect(message.thoughts![0]!.in_progress).toBe(false)
    expect(message.thoughts![0]!.interrupted).toBe(false)
    expect(message.thoughts![0]!.aborted).toBe(false)
  })

  it.each(WORKFLOW_FINAL_STATUSES)(
    'treats a %s turn with a stuck in_progress thought as not in progress (aborts the thought)',
    (status) => {
      const result = transformChatBEtoFE(
        workflowHistoryChat({
          executionStatus: status,
          thoughts: [
            {
              id: 's1',
              author_name: 'Find Items Todo',
              author_type: 'WorkflowState',
              message: '',
              in_progress: true,
              interrupted: false,
              aborted: false,
            },
          ],
        })
      )
      const message = result.history[0]![0]!
      expect(message.inProgress).toBe(false)
      expect(message.thoughts![0]!.in_progress).toBe(false)
      expect(message.thoughts![0]!.interrupted).toBe(false)
      expect(message.thoughts![0]!.aborted).toBe(true)
    }
  )

  it('treats a turn with missing executionStatus and a stuck in_progress thought as not in progress (aborts the thought)', () => {
    const result = transformChatBEtoFE(
      workflowHistoryChat({
        executionStatus: undefined,
        thoughts: [
          {
            id: 's1',
            author_name: 'Find Items Todo',
            author_type: 'WorkflowState',
            message: '',
            in_progress: true,
            interrupted: false,
            aborted: false,
          },
        ],
      })
    )
    const message = result.history[0]![0]!
    expect(message.inProgress).toBe(false)
    expect(message.thoughts![0]!.in_progress).toBe(false)
    expect(message.thoughts![0]!.aborted).toBe(true)
  })

  it('on an Interrupted turn, keeps the interrupted thought interrupted and aborts a separate stuck thought', () => {
    const result = transformChatBEtoFE(
      workflowHistoryChat({
        executionStatus: WORKFLOW_STATUSES.INTERRUPTED,
        thoughts: [
          {
            id: 's1',
            author_name: 'Step 1',
            author_type: 'WorkflowState',
            message: 'partial',
            in_progress: false,
            interrupted: true,
            aborted: false,
          },
          {
            id: 's2',
            author_name: 'Step 2',
            author_type: 'WorkflowState',
            message: '',
            in_progress: true,
            interrupted: false,
            aborted: false,
          },
        ],
      })
    )
    const message = result.history[0]![0]!
    expect(message.inProgress).toBe(false)
    expect(message.thoughts![0]!.interrupted).toBe(true)
    expect(message.thoughts![0]!.aborted).toBe(false)
    expect(message.thoughts![1]!.in_progress).toBe(false)
    expect(message.thoughts![1]!.aborted).toBe(true)
  })

  it('preserves routing for backend thoughts', () => {
    const chat = {
      id: '123',
      conversation_name: 'Test Chat',
      assistant_ids: ['assistant-1'],
      initial_assistant_id: 'assistant-1',
      assistant_data: [],
      history: [
        {
          historyIndex: 0,
          message: 'User prompt',
          messageRaw: 'User prompt',
          date: '2026-05-12T10:00:00.000Z',
          fileNames: [],
        },
        {
          historyIndex: 0,
          message: 'Assistant response',
          date: '2026-05-12T10:00:01.000Z',
          assistantId: 'assistant-1',
          thoughts: [
            {
              id: 'thought-1',
              author_name: 'Research Subagent',
              author_type: 'Tool',
              message: 'Completed handoff',
              routing: { routed_model: 'claude-haiku-4', routed_model_label: 'Haiku 4' },
            },
          ],
          executionId: null,
        },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0]?.[0]?.thoughts?.[0]).toEqual(
      expect.objectContaining({
        id: 'thought-1',
        routing: { routed_model: 'claude-haiku-4', routed_model_label: 'Haiku 4' },
      })
    )
  })

  it('preserves truncated for backend thoughts', () => {
    const chat = {
      id: '123',
      conversation_name: 'Test Chat',
      assistant_ids: ['assistant-1'],
      initial_assistant_id: 'assistant-1',
      assistant_data: [],
      history: [
        {
          historyIndex: 0,
          message: 'User prompt',
          messageRaw: 'User prompt',
          date: '2026-05-12T10:00:00.000Z',
          fileNames: [],
        },
        {
          historyIndex: 0,
          message: 'Assistant response',
          date: '2026-05-12T10:00:01.000Z',
          assistantId: 'assistant-1',
          thoughts: [
            {
              id: 'thought-1',
              author_name: 'Research Subagent',
              author_type: 'Tool',
              message: 'Partial answer',
              truncated: true,
            },
          ],
          executionId: null,
        },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0]?.[0]?.thoughts?.[0]).toEqual(
      expect.objectContaining({
        id: 'thought-1',
        truncated: true,
      })
    )
  })

  it('defaults truncated to false when the backend omits it', () => {
    const chat = {
      id: '123',
      conversation_name: 'Test Chat',
      assistant_ids: ['assistant-1'],
      initial_assistant_id: 'assistant-1',
      assistant_data: [],
      history: [
        {
          historyIndex: 0,
          message: 'User prompt',
          messageRaw: 'User prompt',
          date: '2026-05-12T10:00:00.000Z',
          fileNames: [],
        },
        {
          historyIndex: 0,
          message: 'Assistant response',
          date: '2026-05-12T10:00:01.000Z',
          assistantId: 'assistant-1',
          thoughts: [
            {
              id: 'thought-1',
              author_name: 'Research Subagent',
              author_type: 'Tool',
              message: 'Complete answer',
            },
          ],
          executionId: null,
        },
      ],
    }

    const result = transformChatBEtoFE(chat as any)

    expect(result.history[0]?.[0]?.thoughts?.[0]).toEqual(
      expect.objectContaining({
        id: 'thought-1',
        truncated: false,
      })
    )
  })

  it('preserves inProgress:true and omits processingTime when assistant message is in_progress:true in history even if responseTime is present', () => {
    const chat: ChatBackend = {
      id: '1-time-test',
      conversation_name: 'Test',
      assistant_ids: [],
      initial_assistant_id: '',
      assistant_data: [],
      history: [
        { historyIndex: 0, message: 'user msg', date: '2024-01-01', executionId: null },
        {
          historyIndex: 0,
          message: 'Thinking outcome...',
          date: '2024-01-01',
          executionId: null,
          in_progress: true,
          responseTime: 12.34,
        },
      ],
    }
    const result = transformChatBEtoFE(chat)
    expect(result.history[0]![0]!.inProgress).toBe(true)
    expect(result.history[0]![0]!.processingTime).toBeUndefined()
  })
})

describe('getChatBEMessageIndex', () => {
  it('returns the correct BE message index based on FE history and message indexes for user and assistant roles', () => {
    // Create a mock chat object with history
    const chat = {
      history: [
        // First conversation thread (historyIndex 0)
        [
          {
            request: 'User message 1',
            response: 'Assistant response 1',
            createdAt: '2025-08-13T10:45:58.538392',
          },
        ],
        // Second conversation thread (historyIndex 1)
        [
          {
            request: 'User message 2',
            response: 'Assistant response 2',
            createdAt: '2025-08-14T09:20:15.654321',
          },
        ],
        // Third conversation thread (historyIndex 2)
        [
          {
            request: 'User message 3',
            response: 'Assistant response 3',
            createdAt: '2025-08-15T14:30:22.111111',
          },
        ],
      ],
    }

    // Test user message indices (even indices in BE)
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_USER)).toEqual(0) // First user message
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_USER)).toEqual(2) // Second user message
    expect(getChatBEMessageIndex(chat, 2, 0, ROLE_USER)).toEqual(4) // Third user message

    // Test assistant message indices (odd indices in BE)
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_ASSISTANT)).toEqual(1) // First assistant message
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_ASSISTANT)).toEqual(3) // Second assistant message
    expect(getChatBEMessageIndex(chat, 2, 0, ROLE_ASSISTANT)).toEqual(5) // Third assistant message

    // Default role should be ROLE_ASSISTANT if not specified
    expect(getChatBEMessageIndex(chat, 0, 0)).toEqual(1) // First assistant message

    // Test with invalid indexes
    expect(getChatBEMessageIndex(chat, 3, 0, ROLE_USER)).toEqual(-1) // Invalid historyIndex
    expect(getChatBEMessageIndex(chat, 0, 2, ROLE_ASSISTANT)).toEqual(-1) // Invalid messageIndex

    // Test with null/empty chat
    expect(getChatBEMessageIndex(null as any, 0, 0, ROLE_USER)).toEqual(-1)
    expect(getChatBEMessageIndex({} as any, 0, 0, ROLE_ASSISTANT)).toEqual(-1)
    expect(getChatBEMessageIndex({ history: [] }, 0, 0, ROLE_USER)).toEqual(-1)
  })

  it('handles messages with the same content but different dates', () => {
    const chat = {
      history: [
        [
          {
            request: 'Hello',
            response: 'Hello',
            createdAt: '2025-08-13T10:45:58.538392',
          }, // Same content for user and assistant
        ],
        [
          {
            request: 'Hello',
            response: 'Hi there',
            createdAt: '2025-08-14T09:20:15.654321',
          }, // Same content for user, different for assistant
        ],
      ],
    }

    // Should find the correct message with the same content based on date
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_USER)).toEqual(0) // First user message
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_ASSISTANT)).toEqual(1) // First assistant message
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_USER)).toEqual(2) // Second user message
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_ASSISTANT)).toEqual(3) // Second assistant message
  })

  it('handles out of order dates', () => {
    // Test with dates not in chronological order
    const chat = {
      history: [
        [
          {
            request: 'Later message',
            response: 'Later response',
            createdAt: '2025-08-15T10:45:58.538392',
          }, // Later message
        ],
        [
          {
            request: 'Earlier message',
            response: 'Earlier response',
            createdAt: '2025-08-13T09:20:15.654321',
          }, // Earlier message
        ],
      ],
    }

    // When sorted by date, the earlier messages should come first in BE indexing

    // User messages
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_USER)).toEqual(0) // Earlier user message
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_USER)).toEqual(2) // Later user message

    // Assistant messages
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_ASSISTANT)).toEqual(1) // Earlier assistant message
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_ASSISTANT)).toEqual(3) // Later assistant message
  })

  it('correctly calculates BE indices when dealing with multiple messages in a conversation thread', () => {
    const chat = {
      history: [
        // First thread with two message pairs
        [
          {
            request: 'First user message',
            response: 'First assistant response',
            createdAt: '2025-08-10T10:00:00.000000',
          },
          {
            request: 'Second user message',
            response: 'Second assistant response',
            createdAt: '2025-08-10T10:02:00.000000',
          },
        ],
        // Second thread with one message pair
        [
          {
            request: 'Third user message',
            response: 'Third assistant response',
            createdAt: '2025-08-11T15:00:00.000000',
          },
        ],
      ],
    }

    // User messages
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_USER)).toEqual(0) // First user message
    expect(getChatBEMessageIndex(chat, 0, 1, ROLE_USER)).toEqual(2) // Second user message
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_USER)).toEqual(4) // Third user message

    // Assistant messages
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_ASSISTANT)).toEqual(1) // First assistant response
    expect(getChatBEMessageIndex(chat, 0, 1, ROLE_ASSISTANT)).toEqual(3) // Second assistant response
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_ASSISTANT)).toEqual(5) // Third assistant response
  })
})

describe('transformChatHistoryFEtoBE', () => {
  const baseChat = {
    history: [
      [
        {
          request: 'hello',
          response: 'hi',
          createdAt: '2024-01-01',
          requestRaw: null,
          fileNames: [],
        },
      ],
      [
        {
          request: 'foo',
          response: 'bar',
          createdAt: '2024-01-02',
          requestRaw: null,
          fileNames: [],
        },
      ],
    ],
  }

  it('includes all history groups when historyIndex is null', () => {
    const result = transformChatHistoryFEtoBE(baseChat, null)
    // 2 groups × 2 messages (user + assistant) = 4 messages
    expect(result).toHaveLength(4)
  })

  it('produces alternating user and assistant messages', () => {
    const result = transformChatHistoryFEtoBE(baseChat, null)
    expect(result[0].role).toBe(ROLE_USER)
    expect(result[1].role).toBe(ROLE_ASSISTANT)
    expect(result[2].role).toBe(ROLE_USER)
    expect(result[3].role).toBe(ROLE_ASSISTANT)
  })

  it('maps request to user message and response to assistant message', () => {
    const result = transformChatHistoryFEtoBE(baseChat, null)
    expect(result[0].message).toBe('hello')
    expect(result[1].message).toBe('hi')
    expect(result[2].message).toBe('foo')
    expect(result[3].message).toBe('bar')
  })

  it('includes createdAt on each produced message', () => {
    const result = transformChatHistoryFEtoBE(baseChat, null)
    expect(result[0].createdAt).toBe('2024-01-01')
    expect(result[1].createdAt).toBe('2024-01-01')
    expect(result[2].createdAt).toBe('2024-01-02')
    expect(result[3].createdAt).toBe('2024-01-02')
  })

  it('slices history up to historyIndex when historyIndex is a number', () => {
    // historyIndex=1 → slice(-2, 1) → only the first group
    const result = transformChatHistoryFEtoBE(baseChat, 1)
    expect(result).toHaveLength(2)
    expect(result[0].message).toBe('hello')
    expect(result[1].message).toBe('hi')
  })

  it('returns an empty array when historyIndex is 0', () => {
    const result = transformChatHistoryFEtoBE(baseChat, 0)
    expect(result).toEqual([])
  })

  it('takes only the last message from each history group', () => {
    const chatWithMultiple = {
      history: [
        [
          {
            request: 'first',
            response: 'first response',
            createdAt: '2024-01-01',
            requestRaw: null,
            fileNames: [],
          },
          {
            request: 'last',
            response: 'last response',
            createdAt: '2024-01-02',
            requestRaw: null,
            fileNames: [],
          },
        ],
      ],
    }
    const result = transformChatHistoryFEtoBE(chatWithMultiple, null)
    // Only last message in the group is used
    expect(result).toHaveLength(2)
    expect(result[0].message).toBe('last')
    expect(result[1].message).toBe('last response')
  })

  it('returns an empty array when history is empty', () => {
    const result = transformChatHistoryFEtoBE({ history: [] }, null)
    expect(result).toEqual([])
  })

  it('does not include assistantName or assistantId when isGroup is false', () => {
    const result = transformChatHistoryFEtoBE({ ...baseChat, isGroup: false }, null)
    result
      .filter((msg) => msg.role === ROLE_ASSISTANT)
      .forEach((msg) => {
        expect(msg).not.toHaveProperty('assistantName')
        expect(msg).not.toHaveProperty('assistantId')
      })
  })

  it('includes assistantName and assistantId on assistant messages when isGroup is true', () => {
    const chatGroup = {
      isGroup: true,
      history: [
        [
          {
            request: 'hello',
            response: 'hi',
            createdAt: '2024-01-01',
            requestRaw: null,
            fileNames: [],
            assistantName: 'MyBot',
            assistantId: 'bot-42',
          },
        ],
      ],
    }
    const result = transformChatHistoryFEtoBE(chatGroup, null)
    const assistantMsg = result.find((msg) => msg.role === ROLE_ASSISTANT)
    expect(assistantMsg).toBeDefined()
    expect(assistantMsg?.assistantName).toBe('MyBot')
    expect(assistantMsg?.assistantId).toBe('bot-42')
  })

  it('does not include assistantName or assistantId on user messages even when isGroup is true', () => {
    const chatGroup = {
      isGroup: true,
      history: [
        [
          {
            request: 'hello',
            response: 'hi',
            createdAt: '2024-01-01',
            requestRaw: null,
            fileNames: [],
            assistantName: 'MyBot',
            assistantId: 'bot-42',
          },
        ],
      ],
    }
    const result = transformChatHistoryFEtoBE(chatGroup, null)
    const userMsg = result.find((msg) => msg.role === ROLE_USER)
    expect(userMsg).toBeDefined()
    expect(userMsg).not.toHaveProperty('assistantName')
    expect(userMsg).not.toHaveProperty('assistantId')
  })
})

describe('resolveHideToolOutputs', () => {
  const chat = (assistantIds: string[], flags: Record<string, boolean>) => ({
    assistantIds,
    assistantData: Object.entries(flags).map(([id, hideToolOutputs]) => ({ id, hideToolOutputs })),
  })

  it('returns the stored value when the active assistant is not flagged', () => {
    expect(resolveHideToolOutputs(false, chat(['a'], { a: false }))).toBe(false)
    expect(resolveHideToolOutputs(true, chat(['a'], { a: false }))).toBe(true)
  })

  it('ignores a stored false value when the active assistant is flagged', () => {
    expect(resolveHideToolOutputs(false, chat(['a'], { a: true }))).toBe(true)
  })

  it('only considers the active (first) assistant', () => {
    expect(resolveHideToolOutputs(false, chat(['a', 'b'], { a: false, b: true }))).toBe(false)
  })

  it('falls back to the stored value without a chat', () => {
    expect(resolveHideToolOutputs(true, null)).toBe(true)
    expect(resolveHideToolOutputs(false, undefined)).toBe(false)
  })
})

describe('hidesToolOutputs', () => {
  const mixedChat = {
    assistantIds: ['bot', 'minion'],
    assistantData: [
      { id: 'bot', type: 'codemie', hideToolOutputs: false },
      { id: 'minion', type: 'codeminion', hideToolOutputs: false },
    ],
  }

  it('never hides the thoughts of a CodeMinion message, even when the stored value is on', () => {
    expect(hidesToolOutputs(mixedChat as any, { assistantId: 'minion' }, true)).toBe(false)
  })

  it('hides the thoughts of a regular assistant message when the stored value is on', () => {
    expect(hidesToolOutputs(mixedChat as any, { assistantId: 'bot' }, true)).toBe(true)
  })

  it('keeps the stored value off for a regular assistant message', () => {
    expect(hidesToolOutputs(mixedChat as any, { assistantId: 'bot' }, false)).toBe(false)
  })
})

describe('transformChatBEtoFE thought normalisation', () => {
  const WAITING_MESSAGE = 'Tool call is waiting for user approval.'
  const collectAll = (thoughts: any[] | undefined, out: any[] = []): any[] => {
    thoughts?.forEach((t) => {
      out.push(t)
      collectAll(t.children, out)
    })
    return out
  }
  const pausedChat = (lastItem: object) =>
    ({
      id: 'c1',
      conversation_name: 'Paused',
      llm_model: 'gpt-4',
      assistant_ids: ['a1'],
      initial_assistant_id: 'a1',
      assistant_data: [],
      history: [
        { historyIndex: 0, role: 'User', message: 'go', date: '2026-01-01' },
        { ...lastItem, historyIndex: 0, role: 'Assistant' },
      ],
    } as any)

  it('loads a paused entry as not in progress with its waiting steps intact and no decision (AC15)', () => {
    const result = transformChatBEtoFE(pausedChat(pausedHistoryItemBackend))
    const entry = result.history[0][0]
    const steps = collectAll(entry.thoughts)
    const waiting = steps.filter((t) => t.interrupted)

    expect(entry.inProgress).toBe(false)
    expect(waiting.map((t) => t.id)).toEqual([
      pausedHistoryItemBackend.thoughts![1].children![0].id,
      pausedHistoryItemBackend.thoughts![2].children![0].id,
    ])
    waiting.forEach((t) =>
      expect(t).toMatchObject({
        interrupted: true,
        aborted: false,
        in_progress: false,
        message: WAITING_MESSAGE,
      })
    )
    steps.forEach((t) => expect(t).not.toHaveProperty('decision'))
  })

  it('drops a stray decision field from a backend thought', () => {
    const result = transformChatBEtoFE(
      pausedChat({
        message: '',
        assistantId: 'a1',
        date: '2026-01-01',
        thoughts: [
          {
            id: 'delegate',
            tool_name: 'delegate',
            message: '',
            children: [
              {
                id: 'stray',
                parent_id: 'delegate',
                tool_name: 'read',
                message: 'ok',
                decision: 'allow',
              },
            ],
          },
        ],
      })
    )
    const [delegate] = result.history[0][0].thoughts!
    const [stray] = delegate.children!

    expect(stray).not.toHaveProperty('decision')
    expect(stray.parent_id).toBe('delegate')
    expect(Object.keys(stray).sort()).toEqual(Object.keys(delegate).sort())
  })
})

describe('entryKey in chat history', () => {
  const chatWith = (history: any[]): ChatBackend => ({
    id: '1',
    conversation_name: 'Test',
    assistant_ids: [],
    initial_assistant_id: '',
    assistant_data: [],
    history,
  })

  it('copies the backend entryKey onto the turn', () => {
    const entryKey = { kind: 'assistant', ref: 'req-1' }
    const result = transformChatBEtoFE(
      chatWith([
        { historyIndex: 0, message: 'q', date: '2024-01-01', executionId: null, entryKey },
        { historyIndex: 0, message: 'a', date: '2024-01-01', executionId: null, entryKey },
      ])
    )
    expect(result.history[0][0].entryKey).toEqual(entryKey)
  })

  it('takes the key from the answer row when only it carries one', () => {
    const entryKey = { kind: 'assistant', ref: 'a-1' }
    const result = transformChatBEtoFE(
      chatWith([
        { historyIndex: 0, message: 'q', date: '2024-01-01', executionId: null },
        { historyIndex: 0, message: 'a', date: '2024-01-01', executionId: null, entryKey },
      ])
    )
    expect(result.history[0][0].entryKey).toEqual(entryKey)
  })

  it('sets null when the backend sent no key', () => {
    const result = transformChatBEtoFE(
      chatWith([
        { historyIndex: 0, message: 'q', date: '2024-01-01', executionId: null, entryKey: null },
        { historyIndex: 0, message: 'a', date: '2024-01-01', executionId: null, entryKey: null },
      ])
    )
    expect(result.history[0][0].entryKey).toBeNull()
  })
})

describe('background steps and assistant-only follow-ups (EPMCDME-19280)', () => {
  const bgRunningThought = (id = 'bg-1') => ({
    id,
    tool_name: 'run_shell',
    author_name: 'Shell',
    message: 'running...',
    in_progress: true,
    aborted: false,
    error: false,
    metadata: {
      background_task: {
        task_id: 'task-1',
        kind: 'command',
        state: 'running',
        exit_code: null,
      },
    },
  })

  const chatWith = (history: any[]): ChatBackend => ({
    id: 'bg-chat',
    conversation_name: 'Background',
    assistant_ids: ['a1'],
    initial_assistant_id: 'a1',
    assistant_data: [],
    history,
  })

  it('keeps in_progress: true on running background steps when sessionStopped is false/omitted', () => {
    const result = transformChatBEtoFE(
      chatWith([
        {
          historyIndex: 0,
          role: 'user',
          message: 'start server',
          date: '2026-01-01',
          executionId: null,
        },
        {
          historyIndex: 0,
          role: 'assistant',
          message: 'Started',
          date: '2026-01-01',
          executionId: null,
          in_progress: false,
          thoughts: [
            bgRunningThought('bg-1'),
            { id: 'fg-1', message: 'stuck', in_progress: true, aborted: false },
          ],
        },
      ]),
      { sessionStopped: false }
    )

    const [bg, fg] = result.history[0][0].thoughts!
    expect(bg.in_progress).toBe(true)
    expect(bg.aborted).toBe(false)
    expect((bg.metadata as any).background_task.state).toBe('running')

    // Foreground non-background step still aborts/closes as before
    expect(fg.in_progress).toBe(false)
    expect(fg.aborted).toBe(true)
  })

  it('closes running background steps to stopped when sessionStopped is true', () => {
    const result = transformChatBEtoFE(
      chatWith([
        {
          historyIndex: 0,
          role: 'user',
          message: 'start server',
          date: '2026-01-01',
          executionId: null,
        },
        {
          historyIndex: 0,
          role: 'assistant',
          message: 'Started',
          date: '2026-01-01',
          executionId: null,
          in_progress: false,
          thoughts: [
            bgRunningThought('bg-1'),
            { id: 'fg-1', message: 'stuck', in_progress: true, aborted: false },
          ],
        },
      ]),
      { sessionStopped: true }
    )

    const [bg, fg] = result.history[0][0].thoughts!
    expect(bg.in_progress).toBe(false)
    expect(bg.aborted).toBe(true)
    expect((bg.metadata as any).background_task.state).toBe('stopped')

    expect(fg.in_progress).toBe(false)
    expect(fg.aborted).toBe(true)
  })

  it('emits standalone role: assistant follow-up rows with entryKind: assistant_only', () => {
    const result = transformChatBEtoFE(
      chatWith([
        {
          historyIndex: 0,
          role: 'user',
          message: 'watch build',
          date: '2026-01-01T10:00:00Z',
          executionId: null,
        },
        {
          historyIndex: 0,
          role: 'assistant',
          message: 'Watching...',
          date: '2026-01-01T10:00:01Z',
          assistantId: 'a1',
          executionId: null,
        },
        {
          historyIndex: 1,
          role: 'assistant',
          message: 'Build finished!',
          date: '2026-01-01T10:01:00Z',
          assistantId: 'a1',
          entryKey: { kind: 'assistant', ref: 'fu-1' },
          executionId: null,
        },
      ])
    )

    expect(result.history).toHaveLength(2)
    expect(result.history[0][0].entryKind).toBe('paired')
    expect(result.history[0][0].request).toBe('watch build')
    expect(result.history[1]).toHaveLength(1)
    expect(result.history[1][0]).toMatchObject({
      entryKind: 'assistant_only',
      response: 'Build finished!',
      historyIndex: 1,
      createdAt: '2026-01-01T10:01:00Z',
      entryKey: { kind: 'assistant', ref: 'fu-1' },
      assistantId: 'a1',
    })
  })

  it('keeps odd-index parity fallback for role-less items alongside explicit role follow-ups', () => {
    const result = transformChatBEtoFE(
      chatWith([
        { historyIndex: 0, message: 'q0', date: '2026-01-01T10:00:00Z', executionId: null },
        { historyIndex: 0, message: 'a0', date: '2026-01-01T10:00:01Z', executionId: null },
        {
          historyIndex: 0,
          role: 'assistant',
          message: 'follow-up in same group',
          date: '2026-01-01T10:00:02Z',
          executionId: null,
        },
        {
          historyIndex: 1,
          role: 'Assistant',
          message: 'standalone capital role',
          date: '2026-01-01T10:01:00Z',
          executionId: null,
        },
      ])
    )

    expect(result.history[0]).toHaveLength(2)
    expect(result.history[0][0]).toMatchObject({
      entryKind: 'paired',
      request: 'q0',
      response: 'a0',
    })
    expect(result.history[0][1]).toMatchObject({
      entryKind: 'assistant_only',
      response: 'follow-up in same group',
    })
    expect(result.history[1][0]).toMatchObject({
      entryKind: 'assistant_only',
      response: 'standalone capital role',
    })
  })

  it('omits ROLE_USER for assistant_only messages in transformChatHistoryFEtoBE', () => {
    const result = transformChatHistoryFEtoBE(
      {
        history: [
          [{ request: 'start', response: 'started', createdAt: '2026-01-01T10:00:00Z' }],
          [
            {
              response: 'background done',
              createdAt: '2026-01-01T10:01:00Z',
              entryKind: 'assistant_only',
            },
          ],
          [{ request: 'next', response: 'ok', createdAt: '2026-01-01T10:02:00Z' }],
        ],
      },
      null
    )

    expect(result).toEqual([
      { role: ROLE_USER, message: 'start', createdAt: '2026-01-01T10:00:00Z' },
      { role: ROLE_ASSISTANT, message: 'started', createdAt: '2026-01-01T10:00:00Z' },
      { role: ROLE_ASSISTANT, message: 'background done', createdAt: '2026-01-01T10:01:00Z' },
      { role: ROLE_USER, message: 'next', createdAt: '2026-01-01T10:02:00Z' },
      { role: ROLE_ASSISTANT, message: 'ok', createdAt: '2026-01-01T10:02:00Z' },
    ])
  })

  it('counts 1 row for assistant_only and 2 rows for paired turns, matching by identity on identical timestamps', () => {
    const chat = {
      history: [
        [{ request: 'u0', response: 'a0', createdAt: '2026-01-01T10:00:00Z' }],
        [
          {
            response: 'fu1',
            createdAt: '2026-01-01T10:01:00Z',
            entryKind: 'assistant_only' as const,
          },
        ],
        [
          {
            response: 'fu2',
            createdAt: '2026-01-01T10:01:00Z',
            entryKind: 'assistant_only' as const,
          },
        ],
        [{ request: 'u2', response: 'a2', createdAt: '2026-01-01T10:02:00Z' }],
      ],
    }

    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_USER)).toBe(0)
    expect(getChatBEMessageIndex(chat, 0, 0, ROLE_ASSISTANT)).toBe(1)
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_ASSISTANT)).toBe(2)
    expect(getChatBEMessageIndex(chat, 1, 0, ROLE_USER)).toBe(-1)
    expect(getChatBEMessageIndex(chat, 2, 0, ROLE_ASSISTANT)).toBe(3)
    expect(getChatBEMessageIndex(chat, 3, 0, ROLE_USER)).toBe(4)
    expect(getChatBEMessageIndex(chat, 3, 0, ROLE_ASSISTANT)).toBe(5)
  })

  it('falls back to positional parity without throwing when backend role is null (CR-017)', () => {
    const result = transformChatBEtoFE(
      chatWith([
        {
          historyIndex: 0,
          role: null as unknown as undefined,
          message: 'hello',
          date: '2026-01-01T10:00:00Z',
          executionId: null,
        },
        {
          historyIndex: 0,
          role: null as unknown as undefined,
          message: 'world',
          date: '2026-01-01T10:00:01Z',
          executionId: null,
        },
      ])
    )

    expect(result.history[0][0]).toMatchObject({
      entryKind: 'paired',
      request: 'hello',
      response: 'world',
    })
  })
})
