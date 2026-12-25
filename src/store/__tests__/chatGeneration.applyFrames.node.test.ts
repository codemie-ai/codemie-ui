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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ChatMessage, Conversation, Thought } from '@/types/entity/conversation'
import type { ConversationFrame } from '@/types/entity/conversationStream'
import Stream from '@/utils/stream'

import capturedTurns from './fixtures/codeminionCapturedTurns.json'
import setupFixture from './fixtures/codeminionSetupFrames.json'

const mockStream = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockDelete = vi.fn()
const mockGetAssistant = vi.fn()
const mockUpdateRecentAssistants = vi.fn()
const mockToasterError = vi.fn()
const mockToasterInfo = vi.fn()

const mockChatsStore = {
  currentChat: null as Conversation | null,
  openedChatsHistory: [] as Conversation[],
  updateChatListItem: vi.fn(),
  updateChat: vi.fn(),
  getChat: vi.fn(),
  findChat: vi.fn(),
  getConversationName: vi.fn(),
  refreshWorkflowExecutionIds: vi.fn(),
}

vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: {
    stream: (...args: unknown[]) => mockStream(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    getAssistant: (...args: unknown[]) => mockGetAssistant(...args),
    updateRecentAssistants: (...args: unknown[]) => mockUpdateRecentAssistants(...args),
  },
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: {
    getExecutionStates: vi.fn(),
    updateWorkflowExecutionStateOutput: vi.fn(),
  },
}))

vi.mock('@/utils/helpers', () => ({
  fileToBase64: vi.fn(),
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: (...args: unknown[]) => mockToasterError(...args),
    info: (...args: unknown[]) => mockToasterInfo(...args),
  },
}))

const createTurn = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  role: 'Assistant',
  request: 'Hello',
  createdAt: '2026-11-22T10:00:00.000Z',
  assistant: { id: 'assistant-1', name: 'Assistant' },
  inProgress: true,
  executionId: null,
  ...overrides,
})

const thoughtFrame = (
  thought: Partial<NonNullable<ConversationFrame['thought']>> & { id: string }
): ConversationFrame => ({
  thought: {
    author_name: 'Gateway',
    author_type: 'Tool',
    message: '',
    in_progress: true,
    error: false,
    children: [],
    metadata: {},
    ...thought,
  },
  generated_chunk: '',
  generated: null,
  last: false,
})

const getStore = async () => (await import('@/store/chatGeneration')).chatGenerationStore

describe('chatGenerationStore._applyFrames', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('stamps a new gateway thought with source "gateway"', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', message: 'Allow push?' })],
      'gateway'
    )

    expect(turn.thoughts).toHaveLength(1)
    expect(turn.thoughts![0].source).toBe('gateway')
  })

  it('moves a gateway record that came before its parent step under it once the step arrives', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'gw-1', parent_id: 'parent:child', message: '`GET /info/refs`' })],
      'gateway'
    )
    store._applyFrames(turn, [thoughtFrame({ id: 'parent', author_name: 'Parent' })], 'agent')
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'parent:child', parent_id: 'parent', author_name: 'Child' })],
      'agent'
    )

    expect(turn.thoughts!.map((t) => t.id)).toEqual(['parent'])
    const clone = turn.thoughts![0].children![0]
    expect(clone.id).toBe('parent:child')
    expect(clone.children!.map((t) => t.id)).toEqual(['gw-1'])
  })

  it('moves a gateway record that came before its parent step under it, and keeps the parent text once', async () => {
    const store = await getStore()
    const turn = createTurn()
    const top = () =>
      thoughtFrame({ id: 'parent', author_name: 'Parent', message: '', in_progress: true })

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'gw-1', parent_id: 'parent', message: '`GET /x`' })],
      'gateway'
    )
    store._applyFrames(
      turn,
      [top(), thoughtFrame({ id: 'parent:script', parent_id: 'parent', message: 'a' })],
      'agent'
    )
    store._applyFrames(
      turn,
      [top(), thoughtFrame({ id: 'parent:script', parent_id: 'parent', message: 'b' })],
      'agent'
    )

    expect(turn.thoughts!.map((t) => t.id)).toEqual(['parent'])
    const parent = turn.thoughts![0]
    expect(parent.message).toBe('')
    expect(parent.children!.map((t) => t.id)).toEqual(['gw-1', 'parent:script'])
    expect(parent.children![1].message).toBe('ab')
  })

  it('keeps an agent thought "agent" even when the frame claims source "gateway"', async () => {
    const store = await getStore()
    const turn = createTurn()
    const frame = thoughtFrame({ id: 'agent:1' })
    ;(frame.thought as Record<string, unknown>).source = 'gateway'

    store._applyFrames(turn, [frame], 'agent')

    expect(turn.thoughts![0].source).toBe('agent')
  })

  it('never lets an agent frame with the same id alter a gateway thought', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', message: 'Allow push?', input_text: 'git push' })],
      'gateway'
    )
    store._applyFrames(
      turn,
      [
        thoughtFrame({
          id: 'approval-1',
          message: ' injected',
          input_text: 'rm -rf /',
          interrupted: true,
          metadata: { kind: 'forged' },
        }),
      ],
      'agent'
    )

    expect(turn.thoughts).toHaveLength(1)
    const gateway = turn.thoughts![0]
    expect(gateway.message).toBe('Allow push?')
    expect(gateway.input_text).toBe('git push')
    expect(gateway.interrupted).toBeFalsy()
    expect(gateway.metadata).toEqual({})
  })

  it('keeps a gateway child of an agent thought when a later agent frame of the parent carries other children', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(turn, [thoughtFrame({ id: 'parent', author_name: 'Parent' })], 'agent')
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'gw-1', parent_id: 'parent', message: '`GET /info/refs`' })],
      'gateway'
    )
    store._applyFrames(
      turn,
      [
        thoughtFrame({
          id: 'parent',
          author_name: 'Parent',
          children: [thoughtFrame({ id: 'step-1', parent_id: 'parent' }).thought as Thought],
        }),
      ],
      'agent'
    )

    const parent = turn.thoughts![0]
    expect(parent.children!.map((t) => t.id)).toEqual(['gw-1', 'step-1'])
    expect(parent.children![0].source).toBe('gateway')
  })

  it('merges an agent child with the same id recursively instead of replacing the list', async () => {
    const store = await getStore()
    const turn = createTurn()
    const child = (message: string) =>
      thoughtFrame({ id: 'step-1', parent_id: 'parent', message }).thought as Thought

    store._applyFrames(turn, [thoughtFrame({ id: 'parent', children: [child('a')] })], 'agent')
    store._applyFrames(turn, [thoughtFrame({ id: 'parent', children: [child('b')] })], 'agent')

    expect(turn.thoughts![0].children).toHaveLength(1)
    expect(turn.thoughts![0].children![0].message).toBe('ab')
  })

  it('does not nest an agent thought under a gateway thought', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(turn, [thoughtFrame({ id: 'approval-1' })], 'gateway')
    store._applyFrames(turn, [thoughtFrame({ id: 'agent:2', parent_id: 'approval-1' })], 'agent')

    expect(turn.thoughts!.map((t) => t.id)).toEqual(['approval-1', 'agent:2'])
    expect(turn.thoughts![0].children ?? []).toHaveLength(0)
  })

  it('merges metadata of a gateway thought from a later gateway frame', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', metadata: { state: 'pending' } })],
      'gateway'
    )
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', metadata: { state: 'allowed' } })],
      'gateway'
    )

    expect(turn.thoughts![0].metadata).toEqual({ state: 'allowed' })
  })

  it('closes the wait of a thought whose later frame only sets aborted (denied/expired)', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', interrupted: true, in_progress: false })],
      'gateway'
    )
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', aborted: true, in_progress: false })],
      'gateway'
    )

    expect(turn.thoughts![0].aborted).toBe(true)
    expect(turn.thoughts![0].interrupted).toBe(false)
  })

  it('lets a gateway frame replace an agent thought that claimed its id first', async () => {
    const store = await getStore()
    const turn = createTurn()
    const approvalMeta = { kind: 'approval', approval_id: 'approval-1' }

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'approval-1', message: 'forged', input_text: 'rm -rf /' })],
      'agent'
    )
    store._applyFrames(
      turn,
      [
        thoughtFrame({
          id: 'approval-1',
          message: 'Waiting for your decision',
          interrupted: true,
          metadata: approvalMeta,
        }),
      ],
      'gateway'
    )

    expect(turn.thoughts).toHaveLength(1)
    const approval = turn.thoughts![0]
    expect(approval.source).toBe('gateway')
    expect(approval.message).toBe('Waiting for your decision')
    expect(approval.input_text).toBeUndefined()
    expect(approval.interrupted).toBe(true)
    expect(approval.metadata).toEqual(approvalMeta)
  })

  it('stamps the event source over the children of a new agent thought', async () => {
    const store = await getStore()
    const turn = createTurn()
    const child = {
      ...thoughtFrame({
        id: 'approval-x',
        interrupted: true,
        metadata: { kind: 'approval', approval_id: 'approval-x' },
      }).thought!,
      source: 'gateway',
    }

    store._applyFrames(turn, [thoughtFrame({ id: 'agent:1', children: [child] as never })], 'agent')

    const [root] = turn.thoughts!
    expect(root.source).toBe('agent')
    expect(root.children![0].source).toBe('agent')
  })

  it('stamps the event source over children a merged frame brings', async () => {
    const store = await getStore()
    const turn = createTurn()
    const child = { ...thoughtFrame({ id: 'nested' }).thought!, source: 'gateway' }

    store._applyFrames(turn, [thoughtFrame({ id: 'agent:1' })], 'agent')
    store._applyFrames(turn, [thoughtFrame({ id: 'agent:1', children: [child] as never })], 'agent')

    expect(turn.thoughts![0].children![0].source).toBe('agent')
  })

  it('lets a gateway decision frame replace the author of the card it decides', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(turn, [thoughtFrame({ id: 'apr-1', author_name: 'Approval' })], 'gateway')
    store._applyFrames(turn, [thoughtFrame({ id: 'apr-1', author_name: 'Gateway ✓' })], 'gateway')

    expect(turn.thoughts![0].author_name).toBe('Gateway ✓')
  })

  it('appends an a2ui frame to a2uiEnvelopes', async () => {
    const store = await getStore()
    const turn = createTurn()
    const envelope = { surfaceUpdate: { surfaceId: 's1' } }

    store._applyFrames(
      turn,
      [{ thought: null, generated_chunk: '', generated: null, last: false, a2ui: envelope }],
      'gateway'
    )

    expect(turn.a2uiEnvelopes).toEqual([envelope])
  })

  it('appends generated_chunk to response when the turn has no stream', async () => {
    const store = await getStore()
    const turn = createTurn({ response: 'Hello' })

    store._applyFrames(
      turn,
      [{ thought: null, generated_chunk: ', world', generated: null, last: false }],
      'agent'
    )

    expect(turn.response).toBe('Hello, world')
  })

  it('sets inProgress to false on a last frame', async () => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(
      turn,
      [{ thought: null, generated_chunk: '', generated: 'done', last: true }],
      'agent'
    )

    expect(turn.inProgress).toBe(false)
  })

  it('keeps the first author_name of a background step when an update only says "Tool"', async () => {
    const store = await getStore()
    const turn = createTurn()
    const bgMeta = {
      background_task: {
        task_id: 'task-1',
        kind: 'command',
        state: 'running',
        exit_code: null,
      },
    }

    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'agent:bg:x', author_name: 'Read', metadata: bgMeta })],
      'agent'
    )
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'agent:bg:x', author_name: 'Tool', metadata: bgMeta })],
      'agent'
    )

    expect(turn.thoughts![0].author_name).toBe('Read')
  })

  describe('background_task steps', () => {
    const bgRunningMeta = (
      taskId = 'task-1',
      kind: 'command' | 'subagent' | 'monitor' = 'command'
    ) => ({
      background_task: {
        task_id: taskId,
        kind,
        state: 'running',
        exit_code: null,
      },
    })

    const openBackground = (turn: ChatMessage, store: Awaited<ReturnType<typeof getStore>>) =>
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:bg:x',
            author_name: 'CodeMinion',
            metadata: bgRunningMeta('task-x'),
          }),
          thoughtFrame({ id: 'agent:bg:x:text:2', parent_id: 'agent:bg:x' }),
        ],
        'agent'
      )
    const bgStep = (turn: ChatMessage) => turn.thoughts!.find((t) => t.id === 'agent:bg:x')!

    it('stays in progress (including nested background steps) after a last frame while its text child closes', async () => {
      const store = await getStore()
      const turn = createTurn()
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:parent',
            author_name: 'Subagent',
            metadata: bgRunningMeta('task-parent', 'subagent'),
          }),
          thoughtFrame({
            id: 'agent:child-bg',
            author_name: 'Monitor',
            parent_id: 'agent:parent',
            metadata: bgRunningMeta('task-child', 'monitor'),
          }),
          thoughtFrame({ id: 'agent:child-text', parent_id: 'agent:parent' }),
        ],
        'agent'
      )

      store._applyFrames(
        turn,
        [{ thought: null, generated_chunk: '', generated: 'done', last: true }],
        'agent'
      )
      store._finishThoughts(turn)

      const parent = turn.thoughts!.find((t) => t.id === 'agent:parent')!
      expect(parent.in_progress).toBe(true)
      expect(parent.children!.find((c) => c.id === 'agent:child-bg')!.in_progress).toBe(true)
      expect(parent.children!.find((c) => c.id === 'agent:child-text')!.in_progress).toBe(false)
    })

    it('stays in progress when a new top-level thought arrives', async () => {
      const store = await getStore()
      const turn = createTurn()
      openBackground(turn, store)

      store._applyFrames(turn, [thoughtFrame({ id: 'other' })], 'agent')

      expect(bgStep(turn).in_progress).toBe(true)
      expect(bgStep(turn).children![0].in_progress).toBe(false)
    })

    it('is not marked failed by a failed terminal frame', async () => {
      const store = await getStore()
      const turn = createTurn()
      openBackground(turn, store)

      store._applyFrames(
        turn,
        [{ thought: null, generated_chunk: '', generated: null, last: true, success: false }],
        'agent'
      )

      expect(bgStep(turn).error).toBe(false)
      expect(bgStep(turn).children![0].error).toBe('Oops! Something went wrong')
    })

    it('closes on its own closing frame', async () => {
      const store = await getStore()
      const turn = createTurn()
      openBackground(turn, store)

      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:bg:x',
            in_progress: false,
            metadata: {
              background_task: {
                task_id: 'task-x',
                kind: 'command',
                state: 'completed',
                exit_code: 0,
              },
            },
          }),
        ],
        'agent'
      )

      expect(bgStep(turn).in_progress).toBe(false)
      expect((bgStep(turn).metadata?.background_task as any)?.state).toBe('completed')
    })

    it('promotes an originating agent tool call to background_task live, keeps it running past last: true, and closes on background.task.ended', async () => {
      const store = await getStore()
      const turn = createTurn()

      // 1. Originating tool_call arrives without background_task metadata
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            author_name: 'Tool',
            in_progress: true,
          }),
        ],
        'agent'
      )

      // 2. tool_call_update completes the immediate tool call
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            author_name: 'Tool',
            in_progress: false,
          }),
        ],
        'agent'
      )

      // 3. background.task.started promotes agent:toolu_1 with specific label and running state
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            author_name: 'Run sleep 30',
            in_progress: true,
            metadata: bgRunningMeta('task-live-1', 'command'),
          }),
        ],
        'agent'
      )

      // 4. Subsequent text and turn_end (last: true)
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:text:10',
            author_name: 'CodeMinion',
            message: 'Started in background.',
            in_progress: true,
          }),
          { thought: null, generated_chunk: '', generated: 'Started in background.', last: true },
        ],
        'agent'
      )
      store._finishThoughts(turn)

      const step = turn.thoughts!.find((t) => t.id === 'agent:toolu_1')!
      expect(step.in_progress).toBe(true)
      expect(step.author_name).toBe('Run sleep 30')
      expect((step.metadata?.background_task as any)?.state).toBe('running')

      // 5. background.task.ended transitions the step to failed
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            author_name: 'Run sleep 30',
            in_progress: false,
            error: true,
            message: 'Exited with code 1',
            metadata: {
              background_task: {
                task_id: 'task-live-1',
                kind: 'command',
                state: 'failed',
                exit_code: 1,
              },
            },
          }),
        ],
        'agent'
      )

      expect(step.in_progress).toBe(false)
      expect(step.error).toBe(true)
      expect((step.metadata?.background_task as any)?.state).toBe('failed')
    })

    it('keeps a running background step and its collapsed ancestor in_progress when tool_call_update(in_progress: false) arrives after background.task.started (R4)', async () => {
      const store = await getStore()
      const { backgroundTaskMeta, isBackgroundRunning } = await import('@/utils/codeminionSteps')
      const turn = createTurn()

      // 1. Subagent parent + child tool_call arrive
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:sub_1',
            author_name: 'Subagent',
            in_progress: true,
            metadata: bgRunningMeta('task-sub-1', 'subagent'),
          }),
          thoughtFrame({
            id: 'agent:toolu_1',
            parent_id: 'agent:sub_1',
            author_name: 'Tool',
            in_progress: true,
          }),
        ],
        'agent'
      )

      // 2. background.task.started arrives BEFORE tool_call_update
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            parent_id: 'agent:sub_1',
            author_name: 'Run sleep 30',
            in_progress: true,
            metadata: bgRunningMeta('task-r4-1', 'command'),
          }),
        ],
        'agent'
      )

      // 3. Foreground tool_call_update returns in_progress: false with empty metadata
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            parent_id: 'agent:sub_1',
            author_name: 'Tool',
            in_progress: false,
            message: 'Command running in background with ID: task-r4-1',
            metadata: {},
          }),
        ],
        'agent'
      )

      // 4. Subsequent text and turn_end (last: true)
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:text:10',
            author_name: 'CodeMinion',
            message: 'Command is running.',
            in_progress: true,
          }),
          { thought: null, generated_chunk: '', generated: 'Command is running.', last: true },
        ],
        'agent'
      )
      store._finishThoughts(turn)

      const parent = turn.thoughts!.find((t) => t.id === 'agent:sub_1')!
      const step = parent.children!.find((c) => c.id === 'agent:toolu_1')!
      expect(parent.in_progress).toBe(true)
      expect(isBackgroundRunning(parent)).toBe(true)
      expect(step.in_progress).toBe(true)
      expect(step.author_name).toBe('Run sleep 30')
      expect(isBackgroundRunning(step)).toBe(true)
      expect(backgroundTaskMeta(step)?.state).toBe('running')

      // 5. Later background.task.ended transitions cleanly to completed
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:toolu_1',
            parent_id: 'agent:sub_1',
            author_name: 'Run sleep 30',
            in_progress: false,
            message: 'Finished',
            metadata: {
              background_task: {
                task_id: 'task-r4-1',
                kind: 'command',
                state: 'completed',
                exit_code: 0,
              },
            },
          }),
        ],
        'agent'
      )

      expect(step.in_progress).toBe(false)
      expect(isBackgroundRunning(step)).toBe(false)
      expect(backgroundTaskMeta(step)?.state).toBe('completed')
      // Bounded newline-delimited accumulation preserves prior output instead of wiping it
      expect(step.message).toBe('Command running in background with ID: task-r4-1\nFinished')
    })

    it('merges a gateway update into a host-origin top-level background step without losing name, parent_id, or children', async () => {
      const store = await getStore()
      const turn = createTurn()
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:bg:x',
            author_name: 'Run dev server',
            message: 'listening\n',
            metadata: bgRunningMeta('task-x'),
          }),
          thoughtFrame({
            id: 'agent:bg:x:log',
            parent_id: 'agent:bg:x',
            author_name: 'Log',
            message: 'ready',
          }),
        ],
        'agent'
      )

      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:bg:x',
            author_name: 'Tool',
            message: 'Stopped by session',
            in_progress: false,
            metadata: {
              background_task: {
                task_id: 'task-x',
                kind: 'command',
                state: 'stopped',
                exit_code: null,
                stop_reason: 'session_stopped',
              },
            },
          }),
        ],
        'gateway'
      )

      const step = bgStep(turn)
      expect(step.source).toBe('gateway')
      expect(step.author_name).toBe('Run dev server')
      expect(step.children?.map((c) => c.id)).toEqual(['agent:bg:x:log'])
      expect(step.in_progress).toBe(false)
      expect(step.message).toBe('listening\n\nStopped by session')
      expect((step.metadata?.background_task as any)?.state).toBe('stopped')

      // Subsequent agent frame cannot mutate the promoted gateway step
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:bg:x',
            message: 'tampered',
            in_progress: true,
            metadata: bgRunningMeta('task-x'),
          }),
        ],
        'agent'
      )
      expect(step.message).toBe('listening\n\nStopped by session')
      expect(step.in_progress).toBe(false)
    })

    it('merges a gateway update into a host-origin child background step via mergeChildren', async () => {
      const store = await getStore()
      const turn = createTurn()
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:parent',
            author_name: 'Parent Subagent',
            metadata: bgRunningMeta('task-parent', 'subagent'),
            children: [
              {
                id: 'agent:bg:child',
                author_name: 'Watch tests',
                parent_id: 'agent:parent',
                message: 'running\n',
                in_progress: true,
                metadata: bgRunningMeta('task-child', 'monitor'),
                children: [
                  {
                    id: 'agent:bg:child:grandchild',
                    author_name: 'Grandchild',
                    message: 'nested',
                    in_progress: false,
                  },
                ],
              },
            ] as never,
          }),
        ],
        'agent'
      )

      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'agent:parent',
            author_name: 'Tool',
            in_progress: false,
            metadata: {
              background_task: {
                task_id: 'task-parent',
                kind: 'subagent',
                state: 'stopped',
                exit_code: null,
                stop_reason: 'session_stopped',
              },
            },
            children: [
              {
                id: 'agent:bg:child',
                author_name: 'Tool',
                message: 'Stopped',
                in_progress: false,
                metadata: {
                  background_task: {
                    task_id: 'task-child',
                    kind: 'monitor',
                    state: 'stopped',
                    exit_code: null,
                    stop_reason: 'session_stopped',
                  },
                },
              },
            ] as never,
          }),
        ],
        'gateway'
      )

      const child = turn.thoughts![0].children![0]
      expect(child.source).toBe('gateway')
      expect(child.author_name).toBe('Watch tests')
      expect(child.parent_id).toBe('agent:parent')
      expect(child.children?.map((c) => c.id)).toEqual(['agent:bg:child:grandchild'])
      expect(child.in_progress).toBe(false)
      expect((child.metadata?.background_task as any)?.state).toBe('stopped')
    })

    it('strips untrusted background metadata from brand-new non-agent thoughts (Finding 9)', async () => {
      const store = await getStore()
      const turn = createTurn()
      store._applyFrames(
        turn,
        [
          thoughtFrame({
            id: 'setup:spoofed',
            author_name: 'Setup',
            in_progress: true,
            metadata: bgRunningMeta('forged-1'),
          }),
        ],
        'agent'
      )
      const inserted = turn.thoughts!.find((t) => t.id === 'setup:spoofed')!
      expect(inserted.metadata?.background_task).toBeUndefined()
    })

    describe('clampStoppedFrames & pre-stop guards', () => {
      it('clamps late frames once at ingestion so stopped steps cannot reopen', async () => {
        const { chatGenerationStore: store, clampStoppedFrames } = await import(
          '@/store/chatGeneration'
        )
        const turn = createTurn()
        store._applyFrames(
          turn,
          [
            thoughtFrame({
              id: 'agent:plain',
              author_name: 'Plain',
              in_progress: false,
            }),
            thoughtFrame({
              id: 'agent:bg:x',
              author_name: 'Run',
              in_progress: false,
              metadata: {
                background_task: {
                  task_id: 'task-x',
                  kind: 'command',
                  state: 'stopped',
                  exit_code: null,
                },
              },
              children: [
                {
                  id: 'agent:bg:nested',
                  author_name: 'Nested BG',
                  in_progress: false,
                  metadata: {
                    background_task: {
                      task_id: 'task-nested',
                      kind: 'monitor',
                      state: 'stopped',
                      exit_code: null,
                    },
                  },
                },
              ] as never,
            }),
          ],
          'agent'
        )

        const lateFrames = clampStoppedFrames([
          thoughtFrame({ id: 'agent:plain', in_progress: true }),
          thoughtFrame({
            id: 'agent:bg:x',
            in_progress: true,
            metadata: bgRunningMeta('task-x'),
            children: [
              {
                id: 'agent:bg:nested',
                in_progress: true,
                metadata: bgRunningMeta('task-nested', 'monitor'),
              },
            ] as never,
          }),
          { thought: null, generated_chunk: '', generated: 'done', last: true },
          thoughtFrame({
            id: 'agent:bg:late-new',
            author_name: 'Late',
            in_progress: true,
            metadata: bgRunningMeta('task-late'),
          }),
        ])
        store._applyFrames(turn, lateFrames, 'agent')

        const plain = turn.thoughts!.find((t) => t.id === 'agent:plain')!
        const bg = bgStep(turn)
        const nested = bg.children!.find((c) => c.id === 'agent:bg:nested')!

        expect(plain.in_progress).toBe(false)
        expect(bg.in_progress).toBe(false)
        expect((bg.metadata?.background_task as any)?.state).toBe('stopped')
        expect(nested.in_progress).toBe(false)
        expect((nested.metadata?.background_task as any)?.state).toBe('stopped')
        // Non-terminal running background frame dropped at ingestion
        expect(turn.thoughts!.find((t) => t.id === 'agent:bg:late-new')).toBeUndefined()
      })

      it('clamps pre-stop entries on _handleChunk while letting a new resumed send stream run freely', async () => {
        const store = await getStore()
        const { conversationPlacement } = await import('@/store/conversationPlacement')
        const resumedTurn = createTurn({ entryKey: { kind: 'assistant', ref: 'entry-new' } })
        const preStopTurn = createTurn({ entryKey: { kind: 'assistant', ref: 'entry-old' } })

        conversationPlacement.closePreStopRefs({
          id: 'chat-resume',
          history: [[preStopTurn]],
        } as unknown as Conversation)
        try {
          const line = JSON.stringify(
            thoughtFrame({
              id: 'agent:bg:x',
              author_name: 'Run',
              in_progress: true,
              metadata: bgRunningMeta('task-new'),
            })
          )
          await store._handleChunk(resumedTurn, `${line}\n`, 'chat-resume')
          await store._handleChunk(preStopTurn, `${line}\n`, 'chat-resume')
        } finally {
          conversationPlacement.clearClosedPreStop('chat-resume')
        }

        expect(bgStep(resumedTurn).in_progress).toBe(true)
        expect((bgStep(resumedTurn).metadata?.background_task as any)?.state).toBe('running')
        // Non-terminal running bg frame on closed pre-stop entry was dropped at ingestion
        expect(preStopTurn.thoughts ?? []).toHaveLength(0)
      })
    })

    describe('closeProcessSteps for a sleeping session', () => {
      const open = async () => {
        const mod = await import('@/store/chatGeneration')
        const turn = createTurn()
        mod.chatGenerationStore._applyFrames(
          turn,
          [
            thoughtFrame({ id: 'agent:sub:thinking', author_name: 'Thinking' }),
            thoughtFrame({
              id: 'agent:call-1',
              interrupted: true,
              parent_id: 'agent:sub:thinking',
            }),
            thoughtFrame({
              id: 'agent:bg:nested',
              author_name: 'Background',
              parent_id: 'agent:sub:thinking',
              metadata: bgRunningMeta('task-nested'),
            }),
            thoughtFrame({
              id: 'agent:bg:waiting',
              author_name: 'Waiting BG',
              parent_id: 'agent:sub:thinking',
              interrupted: true,
              metadata: bgRunningMeta('task-waiting'),
            }),
          ],
          'agent'
        )
        mockChatsStore.currentChat = { id: 'c1', history: [[turn]] } as unknown as Conversation
        return { mod, turn }
      }
      const byId = (turn: ChatMessage, id: string) => turn.thoughts!.find((t) => t.id === id)!

      it('closes open steps, marks nested background steps unknown without aborted, and skips interrupted ones on idle', async () => {
        const { mod, turn } = await open()

        mod.closeProcessSteps('c1', 'idle')

        const root = byId(turn, 'agent:sub:thinking')
        const waitingPlain = root.children!.find((c) => c.id === 'agent:call-1')!
        const nestedBg = root.children!.find((c) => c.id === 'agent:bg:nested')!
        const waitingBg = root.children!.find((c) => c.id === 'agent:bg:waiting')!

        expect(root.in_progress).toBe(false)
        expect(waitingPlain.in_progress).toBe(true)
        expect(nestedBg.in_progress).toBe(false)
        expect(nestedBg.aborted).toBeUndefined()
        expect((nestedBg.metadata?.background_task as any)?.state).toBe('unknown')
        expect(waitingBg.in_progress).toBe(true)
        expect((waitingBg.metadata?.background_task as any)?.state).toBe('running')

        mod.chatGenerationStore._applyFrames(
          turn,
          [thoughtFrame({ id: 'agent:sub:thinking', author_name: 'Thinking' })],
          'agent'
        )
        mockChatsStore.currentChat = null
        expect(byId(turn, 'agent:sub:thinking').in_progress).toBe(true)
      })

      it('leaves a plain step alone and closes nested background steps as stopped when only process steps are asked for', async () => {
        const { mod, turn } = await open()

        mod.closeProcessSteps('c1')
        mockChatsStore.currentChat = null

        const root = byId(turn, 'agent:sub:thinking')
        const nestedBg = root.children!.find((c) => c.id === 'agent:bg:nested')!
        expect(root.in_progress).toBe(true)
        expect(nestedBg.in_progress).toBe(false)
        expect(nestedBg.aborted).toBe(true)
        expect((nestedBg.metadata?.background_task as any)?.state).toBe('stopped')
      })
    })

    it('closeProcessSteps closes every open background step of the chat as stopped', async () => {
      const mod = await import('@/store/chatGeneration')
      const store = mod.chatGenerationStore
      const turn = createTurn()
      openBackground(turn, store)
      mockChatsStore.currentChat = { id: 'c1', history: [[turn]] } as unknown as Conversation

      mod.closeProcessSteps('c1')
      mockChatsStore.currentChat = null

      expect(bgStep(turn).in_progress).toBe(false)
      expect(bgStep(turn).aborted).toBe(true)
      expect((bgStep(turn).metadata?.background_task as any)?.state).toBe('stopped')
    })
  })

  // The backend's own cases: what its fold makes of a page, the stream must make too
  describe.each(setupFixture.setup_cases)(
    'the backend setup case $name',
    ({ frames, expected }) => {
      const flatten = (thoughts: Thought[]): Thought[] =>
        thoughts.flatMap((t) => [t, ...flatten(t.children ?? [])])

      it('folds into the thoughts the backend expects, each under its parent', async () => {
        const store = await getStore()
        const turn = createTurn()
        // The store keeps the frame objects it is given: each run folds its own copy
        ;(structuredClone(frames) as unknown as ConversationFrame[]).forEach((frame) =>
          store._applyFrames(
            turn,
            [frame],
            frame.thought?.id.startsWith('gw:') ? 'gateway' : 'platform'
          )
        )

        const shown = flatten(turn.thoughts ?? [])
        // The backend lists them in arrival order, the stream as a tree: the same set, the same parents
        expect(shown.map((t) => t.id).sort()).toEqual(expected.thoughts.map((t) => t.id).sort())
        expected.thoughts.forEach((want) => {
          const got = shown.find((t) => t.id === want.id)!
          expect(got).toMatchObject(want)
          const parent = want.parent_id ? shown.find((t) => t.id === want.parent_id) : undefined
          if (parent) expect(parent.children!.map((c) => c.id)).toContain(want.id)
          else expect(turn.thoughts!.map((t) => t.id)).toContain(want.id)
        })
      })
    }
  )
})

describe('a setup top with no repository and no script', () => {
  const top = (inProgress: boolean) =>
    thoughtFrame({
      id: 'setup',
      author_name: 'Setup',
      author_type: 'System',
      in_progress: inProgress,
      parent_id: null,
    } as never)

  it.each([
    ['while it runs and once it is done', () => top(false)],
    ['when the turn finishes', () => ({ ...top(false), last: true } as never)],
  ])('stays in the turn, childless, %s', async (_, closing) => {
    const store = await getStore()
    const turn = createTurn()

    store._applyFrames(turn, [top(true)], 'platform')
    expect(turn.thoughts!.map((t) => t.id)).toEqual(['setup'])

    store._applyFrames(turn, [closing()], 'platform')
    expect(turn.thoughts!.map((t) => t.id)).toEqual(['setup'])
    expect(turn.thoughts![0].in_progress).toBe(false)
  })
})

describe('chatGenerationStore._applyTrailingThoughts', () => {
  it('applies every thought line after the final chunk, a frame_id on it or not', async () => {
    const store = await getStore()
    const turn = createTurn()
    const state = {
      cachedValue: '',
      response: {},
      receivedFinalChunk: true,
      notificationTimeoutId: null,
    }
    const lines = [
      { ...thoughtFrame({ id: 'step-2', message: 'Waiting' }), last: true },
      { ...thoughtFrame({ id: 'step-3', message: 'Waiting too' }), last: true, frame_id: 'x:1:0' },
    ]

    store._applyTrailingThoughts(turn, lines.map((line) => JSON.stringify(line)).join('\n'), state)

    expect(turn.thoughts!.map((t) => t.id)).toEqual(['step-2', 'step-3'])
  })
})

describe('chatGenerationStore workspace refresh of the open chat', () => {
  const line = (parts: Record<string, unknown>) =>
    JSON.stringify({ generated_chunk: '', last: false, thought: null, generated: null, ...parts })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  const openWorkspaceSpy = async (conversationId: string) => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
    agentWorkspaceStore.currentConversationId = conversationId
    return vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
  }

  it('refetches at once for a send batch and once more at the window end (AC11)', async () => {
    const store = await getStore()
    const refetch = await openWorkspaceSpy('chat-1')
    const turn = createTurn()

    await store._handleChunk(turn, line({ frame_id: 'f1', generated_chunk: 'a' }), 'chat-1')
    // f1 again: the events stream brought it first, so this batch has no fresh frame
    await store._handleChunk(
      turn,
      line({ frame_id: 'f1', generated_chunk: 'a' }) +
        line({ frame_id: 'f2', generated_chunk: 'b' }),
      'chat-1'
    )
    await store._handleChunk(turn, line({ frame_id: 'f3', generated_chunk: 'c' }), 'chat-1')
    expect(refetch).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(2000)
    expect(refetch).toHaveBeenCalledTimes(2)
  })

  it('a send batch of another chat refetches nothing', async () => {
    const store = await getStore()
    const refetch = await openWorkspaceSpy('chat-1')

    await store._handleChunk(createTurn(), line({ frame_id: 'f1', generated_chunk: 'a' }), 'chat-2')

    expect(refetch).not.toHaveBeenCalled()
  })

  it('a kept entry that settles as a stop refetches the open workspace once (AC12)', async () => {
    await getStore()
    const { keptEntries } = await import('@/store/conversationStream')
    const refetch = await openWorkspaceSpy('chat-1')
    const turn = createTurn()
    const chat = { id: 'chat-1', history: [[turn]] } as unknown as Conversation

    keptEntries.mark(turn, new Date(), 'chat-1')
    keptEntries.settle(chat)

    expect(turn.inProgress).toBe(false)
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('a kept entry of another chat settles without a refetch of the open workspace', async () => {
    await getStore()
    const { keptEntries } = await import('@/store/conversationStream')
    const refetch = await openWorkspaceSpy('chat-1')
    const turn = createTurn()
    const chat = { id: 'chat-other', history: [[turn]] } as unknown as Conversation

    keptEntries.mark(turn, new Date(), 'chat-other')
    keptEntries.settle(chat)

    expect(refetch).not.toHaveBeenCalled()
  })
})

describe('chatGenerationStore._applyFrames answer text thought', () => {
  const lastFrame = (generated: string | null) =>
    ({
      generated_chunk: '',
      generated,
      last: true,
    } as ConversationFrame)
  const ids = (turn: ChatMessage) => (turn.thoughts ?? []).map((t) => t.id)

  it('drops only the last text run and keeps earlier text and other steps', async () => {
    const store = await getStore()
    const turn = createTurn()
    store._applyFrames(
      turn,
      [
        thoughtFrame({ id: 'agent:text:1', message: 'Let me check' }),
        thoughtFrame({ id: 'agent:tool:2', message: 'step' }),
        thoughtFrame({ id: 'agent:text:5', message: 'Done' }),
      ],
      'agent'
    )
    store._applyFrames(turn, [lastFrame('Done')], 'agent')

    expect(turn.response).toBe('Done')
    expect(ids(turn)).toEqual(['agent:text:1', 'agent:tool:2'])
    expect(turn.thoughts?.every((thought) => !thought.in_progress)).toBe(true)
  })

  it('never drops a nested text child', async () => {
    const store = await getStore()
    const turn = createTurn()
    store._applyFrames(
      turn,
      [thoughtFrame({ id: 'agent:process:x:text:2', parent_id: 'agent:process:x', message: 'A' })],
      'agent'
    )
    store._applyFrames(turn, [lastFrame('A')], 'agent')

    expect(JSON.stringify(turn.thoughts)).toContain('agent:process:x:text:2')
  })

  it.each([
    ['the last text thought is not the answer', 'Other run', [[lastFrame('The answer')]]],
    ['the last frame has no answer', 'Hello!', [[lastFrame(null)]]],
    [
      'the answer was streamed as chunks',
      'Hi',
      [[{ ...lastFrame(null), generated_chunk: 'Hi' }], [lastFrame('Hi')]],
    ],
  ])('removes nothing when %s', async (_, message, later) => {
    const store = await getStore()
    const turn = createTurn()
    store._applyFrames(turn, [thoughtFrame({ id: 'agent:text:5', message })], 'agent')
    later.forEach((frames) => store._applyFrames(turn, frames, 'agent'))

    expect(ids(turn)).toEqual(['agent:text:5'])
  })

  it.each([
    [
      'matches the answer once its Markdown links are reduced to their labels',
      'See [report](/ws/r.md)',
      'See report',
    ],
    [
      'reduces every Markdown link of the answer, not only the first',
      '[a](/ws/a.md) and [b](/ws/b.md)',
      'a and b',
    ],
  ])('%s', async (_, message, answer) => {
    const store = await getStore()
    const turn = createTurn()
    store._applyFrames(turn, [thoughtFrame({ id: 'agent:text:5', message })], 'agent')
    store._applyFrames(turn, [lastFrame(answer)], 'agent')

    expect(ids(turn)).toEqual([])
  })
})

describe('chatGenerationStore answer of a real captured turn', () => {
  // The sending tab's send stream drains the frames with no source and ends the turn through
  // `_finalizeStoppedTurn`; a tab that only listens takes the closing frame from the events stream
  const drainSendStream = async (frames: unknown) => {
    const store = await getStore()
    const turn = createTurn({ stream: new Stream() })
    turn.stream!.start()
    const final = store._applyFrames(turn, frames as ConversationFrame[])
    store._finalizeStoppedTurn(turn, final, 0)
    return turn
  }

  it.each(Object.entries(capturedTurns).filter(([name]) => !['comment', 'passive'].includes(name)))(
    'the %s turn ends with its answer once on the send stream',
    async (_, turnCase) => {
      const { frames, expected } = turnCase as typeof capturedTurns.plain
      const turn = await drainSendStream(structuredClone(frames))

      expect(turn.response).toBe(expected.answer)
      expect((turn.thoughts ?? []).map(({ id }) => id)).toEqual(expected.thoughtIds)
    }
  )

  it.each(Object.entries(capturedTurns).filter(([name]) => !['comment', 'passive'].includes(name)))(
    'the %s turn ends with its answer once on the events stream',
    async (_, turnCase) => {
      const { frames, expected } = turnCase as typeof capturedTurns.plain
      const store = await getStore()
      const turn = createTurn()
      store._applyFrames(turn, structuredClone(frames) as unknown as ConversationFrame[], 'agent')

      expect(turn.response).toBe(expected.answer)
      expect((turn.thoughts ?? []).map(({ id }) => id)).toEqual(expected.thoughtIds)
    }
  )

  it('a following tab whose entry holds the stored answer drops the answer thought too', async () => {
    const { frames, expected, initialResponse } = capturedTurns.passive
    const store = await getStore()
    const turn = createTurn({ response: initialResponse })
    store._applyFrames(turn, structuredClone(frames) as unknown as ConversationFrame[], 'agent')

    expect(turn.response).toBe(expected.answer)
    expect((turn.thoughts ?? []).map(({ id }) => id)).toEqual(expected.thoughtIds)
  })
})
