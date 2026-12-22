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

import { conversationEventsStore, pendingDecisionsStore } from '@/store/conversationStream'
import { responseReadyStore } from '@/store/responseReady'
import { TOOL_CALL_DENIED_MESSAGE, ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

import { conversationState, createEventsClient } from './fixtures/conversationFeed'
import { finishStreamsAfterEach } from './fixtures/streams'
import {
  assistantDecision,
  decideAck,
  installDecisionBackend,
  ndjsonReader,
  s5BatchPausedConversation,
  s5FirstPendingId,
  s5S1ContainerId,
  s5SecondStepId,
} from './fixtures/toolCallResume.fixtures'

const mockChatsStore = vi.hoisted(() => ({
  currentChat: null as any,
  openedChatsHistory: [] as any[],
  updateChatListItem: vi.fn(),
  refreshTurnFiles: vi.fn(() => Promise.resolve()),
  getChat: vi.fn(),
  takeServerHistory: vi.fn(),
}))

vi.mock('valtio', () => ({ proxy: vi.fn((obj) => obj), ref: vi.fn((v) => v) }))
vi.mock('@/utils/api', () => ({
  default: { stream: vi.fn(), put: vi.fn(), get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Error',
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/user', () => ({ userStore: { user: null } }))
vi.mock('@/store/workflowExecutions', () => ({ workflowExecutionsStore: {} }))
vi.mock('@/utils/storage', () => ({ default: { put: vi.fn(), get: vi.fn() } }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/utils/chatHelpers', () => ({ transformChatHistoryFEtoBE: vi.fn(() => []) }))
vi.mock('@/utils/helpers', () => ({ fileToBase64: vi.fn() }))
vi.mock('@/utils/mcpAuth', () => ({ parseMCPAuthRequiredErrorPayload: vi.fn() }))
vi.mock('@/constants', () => ({ ROLE_USER: 'User' }))

const WAITING_MESSAGE = 'Tool call is waiting for user approval.'
const CHAT_ID = 'chat-1'

const makeChat = (): Conversation => ({
  id: CHAT_ID,
  assistantIds: ['assistant-1'],
  assistantData: [],
  history: [
    [
      {
        role: 'Assistant',
        createdAt: '2026-01-01T00:00:00.000Z',
        inProgress: false,
        assistantId: 'assistant-1',
        assistant: { id: 'assistant-1', name: 'A' },
        executionId: null,
        thoughts: [
          {
            id: 'thought-1',
            author_name: 'search_confluence',
            author_type: 'Tool',
            message: WAITING_MESSAGE,
            in_progress: false,
            error: false,
            interrupted: true,
            aborted: false,
          },
        ],
      } as ChatMessage,
    ],
  ],
})

const makeBatchChat = (): Conversation => {
  const chat = makeChat()
  chat.history[0][0].thoughts = structuredClone(s5BatchPausedConversation.thoughts) as any
  return chat
}

const findStep = (chat: Conversation, id: string) => {
  const walk = (list: any[]): any => {
    for (const t of list) {
      if (t.id === id) return t
      const sub = walk(t.children ?? [])
      if (sub) return sub
    }
    return null
  }
  return walk(chat.history[0][0].thoughts ?? [])
}

const approved = (id: string) => assistantDecision(id, 'approved')

/** The decide stream of a decision whose group completed: the ack, then the resumed turn's lines */
const resumedStream = (id: string, lines: object[]) =>
  ndjsonReader([decideAck(approved(id), false), ...lines])

/** A reader of `api.stream` whose values are the given raw texts, in order */
const chunkReader = (values: string[]) => {
  const queue = [...values]
  return {
    read: vi.fn(async () =>
      queue.length ? { done: false, value: queue.shift() } : { done: true, value: undefined }
    ),
    cancel: vi.fn(),
    releaseLock: vi.fn(),
  }
}

const resumeLines = [
  {
    last: false,
    thought: {
      id: s5FirstPendingId,
      parent_id: s5S1ContainerId,
      author_name: 'Generic Jira Tool',
      message: 'Issue EPMCDME-1 created.',
      in_progress: false,
      interrupted: false,
    },
  },
  { generated_chunk: 'Done', last: false },
  { generated: 'Done', last: true },
]

const turnRunning = () => ({
  status: 409,
  message: 'An answer is still running in this conversation',
  details: { reason: 'turn_running' },
})

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

finishStreamsAfterEach()

describe('chatGenerationStore.decideToolCall', () => {
  let chatGenerationStore: typeof import('@/store/chatGeneration').chatGenerationStore
  let backend: ReturnType<typeof installDecisionBackend>
  let client: ReturnType<typeof createEventsClient>

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    mockChatsStore.currentChat = null
    mockChatsStore.openedChatsHistory = []
    chatGenerationStore = (await import('@/store/chatGeneration')).chatGenerationStore
    chatGenerationStore.toolCallChoices = {}
    chatGenerationStore.chatAbortControllers = {}
    backend = installDecisionBackend([s5FirstPendingId, s5SecondStepId])
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    client.decide.mockImplementation(backend.decide as never)
    conversationEventsStore.setClient(client as never)
    conversationEventsStore.detach(CHAT_ID)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const setup = (chat: Conversation) => {
    mockChatsStore.currentChat = chat
    mockChatsStore.openedChatsHistory = [chat]
    return vi.spyOn(chatGenerationStore, '_sendRequest').mockResolvedValue(undefined)
  }

  /** State reads made from the moment the decide request starts */
  const stateReadsAfterDecide = () => {
    const before = client.state.mock.invocationCallOrder
    const decideOrder = client.decide.mock.invocationCallOrder.at(-1) ?? Infinity
    return before.filter((order) => order > decideOrder).length
  }

  it('reads the chat state first when its events stream is not open, then decides', async () => {
    vi.useFakeTimers()
    const { DECISION_WAIT_MS } = await import('@/store/conversationStream')
    pendingDecisionsStore.clear(CHAT_ID)
    // The state read opens the waiting chat's events stream, which reports its open decisions
    client.state.mockImplementation(async () => {
      backend.seed(CHAT_ID)
      return conversationState('waiting')
    })
    setup(makeBatchChat())

    const decided = chatGenerationStore
      .decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
      .catch(() => undefined)
    await vi.advanceTimersByTimeAsync(DECISION_WAIT_MS)
    await decided

    expect(client.decide).toHaveBeenCalledTimes(1)
    expect(client.state.mock.invocationCallOrder[0]).toBeLessThan(
      client.decide.mock.invocationCallOrder[0]
    )
  })

  it('an ack-only stream settles the step, leaves the entry paused and reads the state once', async () => {
    const chat = makeBatchChat()
    const spy = setup(chat)
    const ready = vi.spyOn(responseReadyStore, 'markResponseReady')

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()

    expect(client.decide).toHaveBeenCalledTimes(1)
    expect(client.decide).toHaveBeenCalledWith(
      CHAT_ID,
      `assistant:${s5FirstPendingId}`,
      ToolCallAction.ALLOW,
      expect.any(AbortController)
    )
    expect(findStep(chat, s5FirstPendingId)).toMatchObject({
      interrupted: false,
      aborted: false,
      in_progress: true,
      message: '',
    })
    expect(findStep(chat, s5SecondStepId).interrupted).toBe(true)
    const entry = chat.history[0][0]
    expect(entry.inProgress).toBe(false)
    expect(entry.processingTime).toBeUndefined()
    expect(entry.status).toBeUndefined()
    expect(toaster.error).not.toHaveBeenCalled()
    expect(ready).not.toHaveBeenCalled()
    expect(chatGenerationStore.toolCallChoices).toEqual({})
    expect(chatGenerationStore.chatAbortControllers).toEqual({})
    expect(stateReadsAfterDecide()).toBe(1)
    expect(spy).not.toHaveBeenCalled()
  })

  it('settles every step of a batch from its own ack', async () => {
    const chat = makeBatchChat()
    setup(chat)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await chatGenerationStore.decideToolCall(s5SecondStepId, ToolCallAction.DENY)

    expect(client.decide).toHaveBeenCalledTimes(2)
    expect(findStep(chat, s5SecondStepId)).toMatchObject({
      interrupted: false,
      aborted: true,
      in_progress: false,
      message: TOOL_CALL_DENIED_MESSAGE,
    })
  })

  it('renders the resumed turn on the paused entry and finishes it on last', async () => {
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockResolvedValueOnce(resumedStream(s5FirstPendingId, resumeLines) as never)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()

    const entry = chat.history[0][0]
    expect(findStep(chat, s5FirstPendingId)).toMatchObject({
      message: 'Issue EPMCDME-1 created.',
      interrupted: false,
    })
    expect(entry.response).toBe('Done')
    expect(entry.inProgress).toBe(false)
    expect(chat.history).toHaveLength(1)
    expect(chatGenerationStore.chatAbortControllers).toEqual({})
    expect(stateReadsAfterDecide()).toBe(1)
  })

  it('marks the response ready once when the decision completes the pause', async () => {
    const chat = makeChat()
    pendingDecisionsStore.clear(CHAT_ID)
    pendingDecisionsStore.put(CHAT_ID, assistantDecision('thought-1'))
    setup(chat)
    const ready = vi.spyOn(responseReadyStore, 'markResponseReady').mockImplementation(() => {})
    client.decide.mockResolvedValueOnce(
      ndjsonReader([
        decideAck(approved('thought-1'), false),
        {
          last: false,
          thought: {
            id: 'thought-1',
            message: 'Found it.',
            in_progress: false,
            interrupted: false,
          },
        },
        { generated_chunk: 'Done', last: false },
        { generated: 'Done', last: true },
      ]) as never
    )

    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.ALLOW)
    await flush()

    expect(chat.history[0][0].response).toBe('Done')
    expect(ready).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['in one read', (text: string) => [text]],
    ['with the ack split across reads', (text: string) => [text.slice(0, 20), text.slice(20)]],
  ])('renders the resumed turn when its lines arrive %s', async (_name, split) => {
    const chat = makeBatchChat()
    setup(chat)
    const text = [decideAck(approved(s5FirstPendingId), false), ...resumeLines]
      .map((line) => `${JSON.stringify(line)}\n`)
      .join('')
    client.decide.mockResolvedValueOnce(chunkReader(split(text)) as never)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()

    const entry = chat.history[0][0]
    expect(findStep(chat, s5FirstPendingId)).toMatchObject({
      message: 'Issue EPMCDME-1 created.',
      interrupted: false,
    })
    expect(entry.response).toBe('Done')
    expect(entry.inProgress).toBe(false)
  })

  it('skips blank and keep-alive lines before the ack', async () => {
    const chat = makeBatchChat()
    setup(chat)
    const ack = JSON.stringify(decideAck(approved(s5FirstPendingId), true))
    client.decide.mockResolvedValueOnce(
      chunkReader([
        '\n',
        `${JSON.stringify({ generated: '', last: false })}\n`,
        `${ack}\n`,
      ]) as never
    )

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)

    expect(findStep(chat, s5FirstPendingId).interrupted).toBe(false)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it.each([
    ['a line with no decision', `${JSON.stringify({ generated: '', last: true })}\n`, 'Error'],
    ['an unparseable line', 'not json\n', 'Error'],
    [
      'a resume_refused line',
      `${JSON.stringify({
        execution_error: 'resume_refused',
        error_details: { message: 'The assistant can no longer continue' },
        last: true,
      })}\n`,
      'The assistant can no longer continue',
    ],
  ])('a first line that is not an ack (%s) refuses the decision', async (_name, first, text) => {
    const chat = makeBatchChat()
    setup(chat)
    let signal: AbortSignal | undefined
    client.decide.mockImplementationOnce(async (_c, _i, _a, controller: AbortController) => {
      signal = controller.signal
      return chunkReader([first]) as never
    })

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBeTruthy()

    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith(text)
    expect(findStep(chat, s5FirstPendingId).interrupted).toBe(true)
    expect(chatGenerationStore.toolCallChoices).toEqual({})
    expect(signal?.aborted).toBe(true)
  })

  it('a 2xx decide answer that is not NDJSON refuses the decision with its message', async () => {
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Decisions are unavailable' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }) as never
    )

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBeTruthy()

    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith('Decisions are unavailable')
    expect(findStep(chat, s5FirstPendingId).interrupted).toBe(true)
    expect(chatGenerationStore.toolCallChoices).toEqual({})
  })

  it.each([
    [{ execution_error: 'turn_running', last: true }, 'Error'],
    [
      {
        execution_error: 'resume_refused',
        error_details: { message: 'The assistant can no longer continue' },
        last: true,
      },
      'The assistant can no longer continue',
    ],
  ])('a failure line after the ack ends the turn with a toast (%o)', async (line, text) => {
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockResolvedValueOnce(resumedStream(s5FirstPendingId, [line]) as never)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)

    expect(toaster.error).toHaveBeenCalledWith(text)
    expect(chat.history[0][0].inProgress).toBe(false)
  })

  it('a refused decision clears the choice and shows the backend message once', async () => {
    const chat = makeBatchChat()
    const spy = setup(chat)
    client.decide.mockRejectedValueOnce({
      status: 409,
      message: 'The decision is no longer pending',
    })

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBeTruthy()

    expect(chatGenerationStore.toolCallChoices).toEqual({})
    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith('The decision is no longer pending')
    expect(toaster.error).not.toHaveBeenCalledWith('Failed to generate answer')
    expect(findStep(chat, s5FirstPendingId).interrupted).toBe(true)
    expect(client.decide).toHaveBeenCalledTimes(1)
    expect(spy).not.toHaveBeenCalled()
  })

  it('a decision refused with stale_after_reset shows the backend text and reloads the chat', async () => {
    const chat = makeBatchChat()
    setup(chat)
    const detach = vi.spyOn(conversationEventsStore, 'detach')
    client.decide.mockRejectedValueOnce({
      status: 409,
      message: 'This chat was reset in another tab.',
      error: {
        message: 'This chat was reset in another tab.',
        details: { reason: 'stale_after_reset' },
      },
    })

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBeTruthy()

    expect(toaster.error).toHaveBeenCalledWith('This chat was reset in another tab.')
    expect(mockChatsStore.takeServerHistory).toHaveBeenCalledWith(CHAT_ID)
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(detach).toHaveBeenCalledWith(CHAT_ID)
    expect(detach.mock.invocationCallOrder[0]).toBeLessThan(
      mockChatsStore.takeServerHistory.mock.invocationCallOrder[0]
    )
  })

  it('a failing reload after stale_after_reset keeps the original decide error', async () => {
    const chat = makeBatchChat()
    setup(chat)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockChatsStore.takeServerHistory.mockRejectedValueOnce(new Error('reload failed'))
    const refusal = {
      status: 409,
      message: 'This chat was reset in another tab.',
      error: {
        message: 'This chat was reset in another tab.',
        details: { reason: 'stale_after_reset' },
      },
    }
    client.decide.mockRejectedValueOnce(refusal)

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBe(refusal)
  })

  it('an ordinary refused decision does not reload the chat', async () => {
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockRejectedValueOnce({ status: 409, message: 'No longer pending' })

    await expect(
      chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    ).rejects.toBeTruthy()

    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(mockChatsStore.takeServerHistory).not.toHaveBeenCalled()
  })

  it('Stop during a resumed turn aborts the decide stream and posts stop', async () => {
    const chat = makeBatchChat()
    setup(chat)
    let signal: AbortSignal | undefined
    client.decide.mockImplementationOnce(async (_c, _i, _a, controller: AbortController) => {
      signal = controller.signal
      const stream = resumedStream(s5FirstPendingId, [])
      const read = stream.read.getMockImplementation()!
      let reads = 0
      stream.read.mockImplementation(async () => {
        reads += 1
        if (reads === 1) return read()
        return new Promise((_resolve, reject) => {
          controller.signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
          )
        })
      })
      return stream as never
    })

    const decided = chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()
    expect(chat.history[0][0].inProgress).toBe(true)

    chatGenerationStore.stopChatGeneration(CHAT_ID)
    await decided

    expect(signal?.aborted).toBe(true)
    expect(client.stop).toHaveBeenCalledWith(CHAT_ID)
    expect(chat.history[0][0].inProgress).toBe(false)
  })

  it("an ack-only stream ending does not clear the resumed stream's slot", async () => {
    const chat = makeBatchChat()
    setup(chat)
    // The first card's ack arrives late; the second card's decision resumes the turn meanwhile
    let releaseAck: () => void = () => undefined
    const ackOnly = ndjsonReader([decideAck(approved(s5FirstPendingId), true)])
    const readAck = ackOnly.read.getMockImplementation()!
    ackOnly.read.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        releaseAck = resolve
      })
      return readAck()
    })
    let releaseTurn: () => void = () => undefined
    let resumedController: AbortController | undefined
    const resumed = resumedStream(s5SecondStepId, [])
    const readResumed = resumed.read.getMockImplementation()!
    let reads = 0
    resumed.read.mockImplementation(async () => {
      reads += 1
      if (reads !== 2) return readResumed()
      await new Promise<void>((resolve) => {
        releaseTurn = resolve
      })
      return { done: false, value: `${JSON.stringify({ generated: 'Done', last: true })}\n` }
    })
    client.decide
      .mockImplementationOnce(async () => ackOnly as never)
      .mockImplementationOnce(async (_c, _i, _a, controller: AbortController) => {
        resumedController = controller
        return resumed as never
      })

    const first = chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()
    const second = chatGenerationStore.decideToolCall(s5SecondStepId, ToolCallAction.ALLOW)
    await flush()
    expect(chatGenerationStore.chatAbortControllers[CHAT_ID]).toBe(resumedController)

    releaseAck()
    await first
    expect(chatGenerationStore.chatAbortControllers[CHAT_ID]).toBe(resumedController)

    releaseTurn()
    await second
    expect(chatGenerationStore.chatAbortControllers[CHAT_ID]).toBeUndefined()
  })

  it('never requests the tool-call resume endpoint', async () => {
    setup(makeBatchChat())
    client.decide.mockResolvedValueOnce(resumedStream(s5FirstPendingId, resumeLines) as never)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await chatGenerationStore.decideToolCall(s5SecondStepId, ToolCallAction.DENY)

    const urls = Object.values(api)
      .flatMap((method: any) => method.mock?.calls ?? [])
      .map(([url]: any[]) => String(url))
    expect(urls.filter((url) => url.includes('tool-call/resume'))).toEqual([])
  })

  it('retries once after a short delay when the turn is still running', async () => {
    vi.useFakeTimers()
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockRejectedValueOnce(turnRunning())

    const decided = chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await vi.advanceTimersByTimeAsync(5_000)
    await decided

    expect(client.decide).toHaveBeenCalledTimes(2)
    expect(findStep(chat, s5FirstPendingId).interrupted).toBe(false)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('a second turn_running refusal is an error shown once', async () => {
    vi.useFakeTimers()
    setup(makeBatchChat())
    client.decide.mockRejectedValueOnce(turnRunning()).mockRejectedValueOnce(turnRunning())

    const decided = chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    const outcome = expect(decided).rejects.toBeTruthy()
    await vi.advanceTimersByTimeAsync(5_000)
    await outcome

    expect(client.decide).toHaveBeenCalledTimes(2)
    expect(chatGenerationStore.toolCallChoices).toEqual({})
    expect(toaster.error).toHaveBeenCalledTimes(1)
    expect(toaster.error).toHaveBeenCalledWith('An answer is still running in this conversation')
  })

  it('a resumed stream closing without last stays kept until the post-decide state read ends it', async () => {
    // The state seam (applied state) is what ends a kept entry: it is wired by this module
    await import('@/store/conversationEvents')
    const chat = makeBatchChat()
    setup(chat)
    client.decide.mockResolvedValueOnce(
      resumedStream(s5FirstPendingId, [{ generated_chunk: 'Hal', last: false }]) as never
    )

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    await flush()

    expect(chat.history[0][0].inProgress).toBe(false)
    expect(toaster.error).not.toHaveBeenCalled()
    expect(stateReadsAfterDecide()).toBe(1)
  })

  it('a repeated click on a decided step sends nothing', async () => {
    setup(makeBatchChat())
    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.DENY)

    expect(client.decide).toHaveBeenCalledTimes(1)
  })

  it('a step whose decision the events stream never reports is not sent', async () => {
    vi.useFakeTimers()
    const { DECISION_WAIT_MS } = await import('@/store/conversationStream')
    pendingDecisionsStore.clear(CHAT_ID)
    setup(makeBatchChat())

    const decided = chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)
    const outcome = expect(decided).rejects.toBeTruthy()
    await vi.advanceTimersByTimeAsync(DECISION_WAIT_MS)
    await outcome

    expect(client.decide).not.toHaveBeenCalled()
    expect(chatGenerationStore.toolCallChoices).toEqual({})
  })

  it('matches a step to its item by tool name and arguments when the ids differ', async () => {
    const chat = makeChat()
    chat.history[0][0].thoughts![0].input_text = JSON.stringify({ query: 'x' })
    const item = {
      ...assistantDecision('wire-call-1'),
      card: {
        pending_tool_call_id: 'wire-call-1',
        tool_name: 'search_confluence',
        tool_args: { query: 'x' },
      },
    }
    pendingDecisionsStore.clear(CHAT_ID)
    pendingDecisionsStore.put(CHAT_ID, item)
    setup(chat)

    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.DENY)

    expect(client.decide).toHaveBeenCalledWith(
      CHAT_ID,
      item.item_id,
      ToolCallAction.DENY,
      expect.any(AbortController)
    )
  })

  /** A decision item whose ids differ from the step's: matched by tool name and arguments */
  const wireItem = (callId: string, state: 'pending' | 'approved' = 'pending') => ({
    ...assistantDecision(callId, state),
    card: {
      pending_tool_call_id: callId,
      tool_name: 'search_confluence',
      tool_args: { query: 'x' },
    },
  })

  /** Ack-only answers: each decided item comes back approved */
  const approveByItemId = () =>
    client.decide.mockImplementation((async (_chatId: string, itemId: string) =>
      ndjsonReader([
        decideAck(wireItem(itemId.replace(/^assistant:/, ''), 'approved'), true),
      ])) as never)

  it('settles a name/args-matched step from its ack-only answer', async () => {
    const chat = makeChat()
    chat.history[0][0].thoughts![0].input_text = JSON.stringify({ query: 'x' })
    pendingDecisionsStore.clear(CHAT_ID)
    pendingDecisionsStore.put(CHAT_ID, wireItem('wire-call-1'))
    approveByItemId()
    setup(chat)

    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.ALLOW)

    expect(findStep(chat, 'thought-1')).toMatchObject({ interrupted: false, aborted: false })
  })

  it('settles two identical steps approved one after the other, each by its own item', async () => {
    vi.useFakeTimers()
    const { DECISION_WAIT_MS } = await import('@/store/conversationStream')
    const chat = makeChat()
    const first = chat.history[0][0].thoughts![0]
    first.input_text = JSON.stringify({ query: 'x' })
    chat.history[0][0].thoughts!.push({ ...first, id: 'thought-2' })
    pendingDecisionsStore.clear(CHAT_ID)
    pendingDecisionsStore.put(CHAT_ID, wireItem('thought-1'))
    pendingDecisionsStore.put(CHAT_ID, wireItem('thought-2'))
    approveByItemId()
    setup(chat)

    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.ALLOW)
    const second = chatGenerationStore
      .decideToolCall('thought-2', ToolCallAction.ALLOW)
      .catch((error) => error)
    await vi.advanceTimersByTimeAsync(DECISION_WAIT_MS - 1)

    expect(client.decide).toHaveBeenCalledTimes(2)
    expect(client.decide).toHaveBeenLastCalledWith(
      CHAT_ID,
      'assistant:thought-2',
      ToolCallAction.ALLOW,
      expect.any(AbortController)
    )
    expect(await second).toBeUndefined()
    expect(findStep(chat, 'thought-1').interrupted).toBe(false)
    expect(findStep(chat, 'thought-2').interrupted).toBe(false)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('is a no-op while the message streams or is in progress (rule 4)', async () => {
    const chat = makeChat()
    chat.history[0][0].reading = true
    setup(chat)

    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.ALLOW)

    expect(client.decide).not.toHaveBeenCalled()
    expect(chatGenerationStore.toolCallChoices).toEqual({})
  })

  it('is a no-op for an id that is not a waiting step', async () => {
    setup(makeChat())

    await chatGenerationStore.decideToolCall('unknown', ToolCallAction.ALLOW)

    expect(client.decide).not.toHaveBeenCalled()
  })

  it('returns early when there is no current chat', async () => {
    await chatGenerationStore.decideToolCall('thought-1', ToolCallAction.ALLOW)

    expect(client.decide).not.toHaveBeenCalled()
  })
})
