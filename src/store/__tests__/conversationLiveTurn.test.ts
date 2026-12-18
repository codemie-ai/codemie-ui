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

import { AssistantType } from '@/constants/assistants'
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationEventsStore } from '@/store/conversationEvents'
import { pendingDecisionsStore, sendEnded } from '@/store/conversationStream'
import { responseReadyStore } from '@/store/responseReady'
import { ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import type { TurnFramesItem } from '@/types/entity/conversationStream'
import api from '@/utils/api'
import Stream from '@/utils/stream'

import {
  assistantDecision,
  assistantRef,
  conversationState,
  createEventsClient,
  frame,
  sendLines,
  thought,
  turnFrames,
} from './fixtures/conversationFeed'

const mockChatsStore = vi.hoisted(() => ({
  currentChat: null as any,
  openedChatsHistory: [] as any[],
  chats: [] as any[],
  getChat: vi.fn(),
  updateChatListItem: vi.fn(),
  refreshTurnFiles: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>()
  return {
    ...actual,
    default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), stream: vi.fn() },
  }
})
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), getObject: vi.fn(), remove: vi.fn() },
}))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))

const CHAT_ID = 'chat-live'
const ASSISTANT_ID = 'asst-1'
const REF = assistantRef('req-1')

let client: ReturnType<typeof createEventsClient>

/** The entry this tab sent, in its chat: live, its send stream open, no key yet */
const sentEntry = (): { chat: Conversation; message: ChatMessage } => {
  const message = {
    role: 'User',
    request: 'Go',
    createdAt: '2026-12-04T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Assistant' },
    executionId: null,
    inProgress: true,
    entryKey: null,
    stream: new Stream(),
  } as unknown as ChatMessage
  const chat = {
    id: CHAT_ID,
    history: [[message]],
    assistantIds: [ASSISTANT_ID],
    assistantData: [{ id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMIE }],
  } as unknown as Conversation
  mockChatsStore.currentChat = chat
  mockChatsStore.openedChatsHistory = [chat]
  return { chat, message: chat.history[0][0] }
}

type Step = string | (() => void | Promise<void>)

/** A send stream read in steps: a string is one read, a function runs between reads */
const script = (steps: Step[]) => {
  const queue = [...steps]
  return {
    read: vi.fn(async () => {
      while (typeof queue[0] === 'function') {
        // biome-ignore lint/performance/noAwaitInLoops: test steps must run in order
        await (queue.shift() as () => Promise<void>)()
      }
      const value = queue.shift() as string | undefined
      return value === undefined ? { done: true, value: undefined } : { done: false, value }
    }),
    cancel: vi.fn(),
  }
}

/** This tab sends on the entry; the send stream reads `steps` */
const sendRequest = async (chat: Conversation, steps: Step[]) => {
  vi.mocked(api.stream).mockResolvedValue(script(steps) as never)
  await chatGenerationStore._sendRequest(chat, 0, 0, { text: 'Go' } as never)
}

const dispatch = (item: TurnFramesItem) => conversationEventsStore._dispatch(CHAT_ID, item)

const streamed = (message: ChatMessage) => {
  const stream = message.stream as Stream | null
  return (stream?.stream ?? '') + (stream?.streamBuffer ?? '')
}

const messages = (message: ChatMessage) => (message.thoughts ?? []).map((t) => t.message)

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

const body = turnFrames(REF, 1, [
  frame({ thought: thought('t-1', { message: 'Searching' }) }),
  frame({ generated_chunk: 'Hel' }),
  frame({ generated_chunk: 'lo' }),
])
const ending = turnFrames(REF, 2, [
  frame({ last: true, generated: 'Hello', time_elapsed: 4.2 } as never),
])

describe('one live turn on the send stream and the events stream', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
  })

  it('send first, then the events stream attaches and replays the turn: each chunk once, nothing cleared (AC3)', async () => {
    const { chat, message } = sentEntry()
    const seen: unknown[] = []

    await sendRequest(chat, [
      sendLines(body),
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
        seen.push(streamed(message), messages(message), message.entryKey)
      },
      sendLines(ending),
    ])

    expect(seen).toEqual(['Hello', ['Searching'], REF])
    expect(message.response).toBe('Hello')
    expect(messages(message)).toEqual(['Searching'])
  })

  it('events first on a keyed entry, then the send lines: each chunk once, the send ends the turn (AC4)', async () => {
    const { chat, message } = sentEntry()
    message.entryKey = { ...REF }
    const seen: unknown[] = []

    await sendRequest(chat, [
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
      },
      sendLines(body),
      () => {
        seen.push(streamed(message), messages(message))
        dispatch(structuredClone(ending))
      },
      sendLines(ending),
    ])

    expect(seen).toEqual(['Hello', ['Searching']])
    expect(chat.history.flat()).toHaveLength(1)
    expect(message.response).toBe('Hello')
    expect(message.processingTime).toBe(4.2)
    expect(message.inProgress).toBe(false)
    expect(sendEnded.has(message)).toBe(true)
  })

  it('events frames held before the send keyed its entry land once on it (AC4)', async () => {
    const { chat, message } = sentEntry()
    vi.mocked(api.get).mockReturnValue(
      new Promise(() => {
        // The key refresh never answers
      }) as never
    )
    const seen: unknown[] = []

    await sendRequest(chat, [
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
        seen.push(streamed(message))
      },
      sendLines(body),
      () => {
        seen.push(streamed(message), messages(message), message.entryKey)
      },
      sendLines(ending),
    ])

    expect(seen).toEqual(['', 'Hello', ['Searching'], REF])
    expect(chat.history.flat()).toHaveLength(1)
    expect(message.response).toBe('Hello')
    expect(sendEnded.has(message)).toBe(true)
  })

  it('events frames a refresh placed before the send first line land once, on one entry (AC4)', async () => {
    const { chat, message } = sentEntry()
    vi.mocked(api.get).mockResolvedValueOnce({
      json: async () => ({
        id: CHAT_ID,
        conversation_name: 'Chat',
        history: [
          { historyIndex: 0, message: 'Go', date: '2026-12-04T10:00:00Z', entryKey: REF },
          {
            historyIndex: 0,
            message: '',
            date: '2026-12-04T10:00:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: REF,
            in_progress: true,
          },
        ],
      }),
    } as never)
    const seen: unknown[] = []

    await sendRequest(chat, [
      async () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
        await flush()
        seen.push(message.entryKey, streamed(message))
      },
      sendLines(body),
      () => {
        seen.push(streamed(message), messages(message))
      },
      sendLines(ending),
    ])

    expect(seen).toEqual([REF, 'Hello', 'Hello', ['Searching']])
    expect(chat.history.flat()).toHaveLength(1)
    expect(message.response).toBe('Hello')
    expect(sendEnded.has(message)).toBe(true)
  })

  it('an attach during the send skips the replayed frames the send applied (AC6)', async () => {
    const { chat, message } = sentEntry()
    const more = turnFrames(REF, 2, [frame({ generated_chunk: ' world' })])
    const last = turnFrames(REF, 3, [frame({ last: true, generated: 'Hello world' })])
    const seen: unknown[] = []

    await sendRequest(chat, [
      sendLines(body),
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
        dispatch(structuredClone(more))
      },
      sendLines(more),
      () => {
        seen.push(streamed(message), messages(message))
      },
      sendLines(last),
    ])

    expect(seen).toEqual(['Hello world', ['Searching']])
    expect(message.response).toBe('Hello world')
  })

  it('an entry that received lines without frame_id is rebuilt on attach, as before (AC7)', async () => {
    const { chat, message } = sentEntry()
    const idless = {
      ...body,
      chat: body.chat.map((item) => ({ ...item, frame_id: null })),
    }
    const seen: unknown[] = []

    await sendRequest(chat, [
      sendLines(idless),
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(body))
        seen.push(messages(message))
      },
      sendLines(ending),
    ])

    expect(seen).toEqual([['Searching']])
    expect(message.response).toBe('Hello')
  })

  it('a gateway waiting step delivered by the send, then by the events stream, ends as gateway (AC10)', async () => {
    const { chat, message } = sentEntry()
    const waiting = turnFrames(
      REF,
      1,
      [
        frame({
          thought: thought('w-1', {
            author_name: 'search',
            interrupted: true,
            in_progress: false,
            message: 'Tool call is waiting for user approval.',
          }),
        }),
      ],
      'gateway'
    )
    const seen: unknown[] = []

    await sendRequest(chat, [
      sendLines(waiting),
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(waiting))
        seen.push(message.thoughts?.length, message.thoughts?.[0].source, messages(message))
      },
      sendLines(ending),
    ])

    expect(seen).toEqual([1, 'gateway', ['Tool call is waiting for user approval.']])
  })

  it('an agent thought delivered by the send, then by the events stream, ends as agent (Rule 7)', async () => {
    const { chat, message } = sentEntry()
    const agentStep = turnFrames(
      REF,
      1,
      [frame({ thought: thought('a-1', { message: 'Delegating' }) })],
      'agent'
    )
    const seen: unknown[] = []

    await sendRequest(chat, [
      sendLines(agentStep),
      () => {
        conversationEventsStore.attach(chat)
        dispatch(structuredClone(agentStep))
        seen.push(message.thoughts?.length, message.thoughts?.[0].source)
      },
      sendLines(ending),
    ])

    expect(seen).toEqual([1, 'agent'])
  })

  it('a first send line carrying only history_ref keys the entry', async () => {
    const { chat, message } = sentEntry()
    const idOnly = body.chat.map((f) => JSON.stringify(f)).join('\n')
    const seen: unknown[] = []

    await sendRequest(chat, [
      JSON.stringify({ history_ref: REF }),
      idOnly,
      () => {
        seen.push(message.entryKey)
      },
      sendLines(ending),
    ])

    expect(seen).toEqual([REF])
  })

  it('the entry is no longer fed once its send stream settles', async () => {
    const { chat, message } = sentEntry()

    await sendRequest(chat, [sendLines(body), sendLines(ending)])

    expect(sendEnded.isFed(message)).toBe(false)
  })

  it('a send that fails before keying its entry leaves it unfed: another tab turn is appended', async () => {
    const { chat, message } = sentEntry()
    const OTHER = assistantRef('req-other')
    vi.mocked(api.get).mockResolvedValue({
      json: async () => ({
        id: CHAT_ID,
        conversation_name: 'Chat',
        history: [
          { historyIndex: 0, message: 'Go', date: '2026-12-04T10:00:00Z' },
          {
            historyIndex: 0,
            message: 'Failed',
            date: '2026-12-04T10:00:01Z',
            assistantId: ASSISTANT_ID,
          },
          { historyIndex: 1, message: 'Elsewhere', date: '2026-12-04T10:01:00Z', entryKey: OTHER },
          {
            historyIndex: 1,
            message: '',
            date: '2026-12-04T10:01:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: OTHER,
            in_progress: true,
          },
        ],
      }),
    } as never)

    await sendRequest(chat, [
      () => {
        throw new Error('network down')
      },
    ])
    conversationEventsStore.attach(chat)
    dispatch(turnFrames(OTHER, 1, [frame({ generated_chunk: 'Hi' })]))
    await flush()

    expect(sendEnded.isFed(message)).toBe(false)
    expect(chat.history).toHaveLength(2)
    expect(chat.history[1].some((entry) => entry.entryKey?.ref === 'req-other')).toBe(true)
  })
})

const PAUSED = assistantRef('req-paused')
const RESUMED = assistantRef('req-resumed')

const waitingStep = () =>
  thought('step-1', {
    author_name: 'git_push',
    interrupted: true,
    in_progress: false,
    message: 'Tool call is waiting for user approval.',
  })

/** A chat whose one entry is paused on a waiting step, keyed `PAUSED` */
const pausedChat = (): { chat: Conversation; entry: ChatMessage } => {
  const { chat, message } = sentEntry()
  Object.assign(message, {
    inProgress: false,
    stream: null,
    entryKey: { ...PAUSED },
    thoughts: [waitingStep()],
  })
  return { chat, entry: chat.history[0][0] }
}

/** The decide stream: its ack (the approved decision, the pause completes), then `steps` */
const decideWith = (steps: Step[]) => {
  const ack = `${JSON.stringify({
    generated: '',
    context: { decision: assistantDecision('step-1', 'approved') },
    last: false,
  })}\n`
  client.decide.mockResolvedValue(script([ack, ...steps]) as never)
}

/** The events stream reports the step's open decision, and the user allows it */
const decide = () => {
  pendingDecisionsStore.put(CHAT_ID, assistantDecision('step-1'))
  return chatGenerationStore.decideToolCall('step-1', ToolCallAction.ALLOW)
}

describe('a decision resumes the turn while the events stream is attached', () => {
  const resumed = turnFrames(RESUMED, 5, [
    frame({ thought: thought('t-r', { message: 'Pushing' }) }),
    frame({ generated_chunk: 'Do' }),
    frame({ generated_chunk: 'ne' }),
  ])
  const resumedEnd = turnFrames(RESUMED, 6, [
    frame({ last: true, generated: 'Done', time_elapsed: 1.5 } as never),
  ])

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('waiting'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
    chatGenerationStore.toolCallChoices = {}
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
  })

  it('decide lines first, then the events copy: each resumed frame once, under the new key (AC5)', async () => {
    const { chat, entry } = pausedChat()
    conversationEventsStore.attach(chat)
    const seen: unknown[] = []
    decideWith([
      sendLines(resumed),
      () => {
        dispatch(structuredClone(resumed))
        seen.push(
          streamed(entry),
          entry.thoughts?.map((t) => t.message),
          entry.entryKey
        )
      },
      sendLines(resumedEnd),
    ])

    await decide()

    // The allowed step's waiting text is cleared by its decision
    expect(seen).toEqual(['Done', ['', 'Pushing'], RESUMED])
    expect(entry.response).toBe('Done')
    expect(entry.inProgress).toBe(false)
  })

  it('events copy first, held until the decide line keys the entry: each frame once, the decide ends the turn (AC5)', async () => {
    const { chat, entry } = pausedChat()
    conversationEventsStore.attach(chat)
    vi.mocked(api.get).mockReturnValue(
      new Promise(() => {
        // The key refresh never answers
      }) as never
    )
    const seen: unknown[] = []
    decideWith([
      () => {
        dispatch(structuredClone(resumed))
      },
      sendLines(resumed),
      () => {
        seen.push(
          streamed(entry),
          entry.thoughts?.map((t) => t.message),
          entry.entryKey
        )
        dispatch(structuredClone(resumedEnd))
      },
      sendLines(resumedEnd),
    ])

    await decide()

    // The allowed step's waiting text is cleared by its decision
    expect(seen).toEqual(['Done', ['', 'Pushing'], RESUMED])
    expect(chat.history.flat()).toHaveLength(1)
    expect(entry.response).toBe('Done')
    expect(entry.processingTime).toBe(1.5)
    expect(entry.inProgress).toBe(false)
    expect(sendEnded.has(entry)).toBe(true)
  })

  it('a resync during the decide stream shows the text from before the pause once (AC9)', async () => {
    const { chat, entry } = pausedChat()
    entry.thoughts = []
    const before = turnFrames(PAUSED, 1, [
      frame({ generated_chunk: 'Before. ' }),
      frame({ thought: waitingStep() }),
    ])
    const after = turnFrames(PAUSED, 2, [frame({ generated_chunk: 'After' })])
    const afterEnd = turnFrames(PAUSED, 3, [frame({ last: true, generated: 'Before. After' })])
    conversationEventsStore.attach(chat)
    dispatch(structuredClone(before))
    expect(entry.response).toBe('Before. ')
    mockChatsStore.getChat.mockImplementation(async () => conversationEventsStore.attach(chat))
    const seen: unknown[] = []
    decideWith([
      sendLines(after),
      async () => {
        // The server refuses the cursor: the chat is loaded again, which listens again
        client.events.mockRejectedValueOnce({ status: 422 })
        conversationEventsStore.attach(chat)
        await flush()
        dispatch(structuredClone(before))
        dispatch(structuredClone(after))
        seen.push(entry.response, streamed(entry), entry.thoughts?.length)
      },
      sendLines(afterEnd),
    ])

    await decide()

    expect(mockChatsStore.getChat).toHaveBeenCalled()
    expect(seen).toEqual(['Before. ', 'After', 1])
    expect(entry.response).toBe('Before. After')
  })

  it('a loaded paused entry the decide feeds is rebuilt by the first events replay: pre-pause text once', async () => {
    const { chat, entry } = pausedChat()
    entry.response = 'Before. '
    const before = turnFrames(PAUSED, 1, [
      frame({ generated_chunk: 'Before. ' }),
      frame({ thought: waitingStep() }),
    ])
    const afterEnd = turnFrames(PAUSED, 3, [frame({ last: true, generated: 'Before. After' })])
    conversationEventsStore.attach(chat)
    const seen: unknown[] = []
    decideWith([
      () => {
        dispatch(structuredClone(before))
        seen.push(`${entry.response ?? ''}${streamed(entry)}`)
      },
      sendLines(afterEnd),
    ])

    await decide()

    expect(seen).toEqual(['Before. '])
  })

  it('a resumed ref that differs from the paused key, refreshed before the first decide line, ends on one entry', async () => {
    const { chat, entry } = pausedChat()
    conversationEventsStore.attach(chat)
    vi.mocked(api.get).mockResolvedValue({
      json: async () => ({
        id: CHAT_ID,
        conversation_name: 'Chat',
        history: [
          { historyIndex: 0, message: 'Go', date: '2026-12-04T10:00:00Z', entryKey: PAUSED },
          {
            historyIndex: 0,
            message: '',
            date: '2026-12-04T10:00:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: PAUSED,
          },
          { historyIndex: 1, message: 'Go', date: '2026-12-04T10:01:00Z', entryKey: RESUMED },
          {
            historyIndex: 1,
            message: '',
            date: '2026-12-04T10:01:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: RESUMED,
            in_progress: true,
          },
        ],
      }),
    } as never)
    decideWith([
      async () => {
        dispatch(structuredClone(resumed))
        await flush()
      },
      sendLines(resumed),
      sendLines(resumedEnd),
    ])

    await decide()

    expect(chat.history.flat()).toHaveLength(1)
    expect(entry.entryKey).toEqual(RESUMED)
    expect(entry.response).toBe('Done')
  })

  it('a refused key is logged and the decide stream still renders on its own entry', async () => {
    const { chat, entry } = pausedChat()
    const holder = { role: 'User', request: 'Other', entryKey: { ...RESUMED } } as ChatMessage
    chat.history.push([holder])
    conversationEventsStore.attach(chat)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    decideWith([sendLines(resumed), sendLines(resumedEnd)])

    await decide()

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('held by another entry'),
      expect.objectContaining(RESUMED)
    )
    expect(entry.entryKey).toEqual(PAUSED)
    expect(entry.response).toBe('Done')
    warn.mockRestore()
  })

  it('a turn_frames item under the paused key after re-keying lands on the same entry, no append', async () => {
    const { chat, entry } = pausedChat()
    conversationEventsStore.attach(chat)
    const seen: unknown[] = []
    decideWith([
      sendLines(resumed),
      () => {
        dispatch(turnFrames(PAUSED, 9, [frame({ generated_chunk: '!' })]))
        seen.push(chat.history.flat().length, streamed(entry))
      },
      sendLines(resumedEnd),
    ])

    await decide()

    expect(seen).toEqual([1, 'Done!'])
    // The turn's end reads the chat's workspace support by design; no other read may happen
    const reads = vi.mocked(api.get).mock.calls.map(([url]) => url)
    expect(reads).not.toContainEqual(expect.not.stringMatching(/^v1\/workspaces\/conversations\//))
  })

  describe('a turn this tab sends is finalized by its send stream only', () => {
    let completeSpy: ReturnType<typeof vi.spyOn>
    let readySpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      completeSpy = vi.spyOn(chatGenerationStore, '_completeCleanTurn')
      readySpy = vi.spyOn(responseReadyStore, 'markResponseReady').mockImplementation(() => {})
    })

    afterEach(() => {
      completeSpy.mockRestore()
      readySpy.mockRestore()
    })

    it('an events last while the send stream feeds the entry, then the send ends: once', async () => {
      const { chat, message } = sentEntry()
      message.entryKey = { ...REF }

      await sendRequest(chat, [
        () => {
          conversationEventsStore.attach(chat)
          dispatch(structuredClone(body))
        },
        sendLines(body),
        () => {
          dispatch(structuredClone(ending))
        },
        sendLines(ending),
      ])
      await flush()

      expect(completeSpy).toHaveBeenCalledTimes(1)
      expect(readySpy).toHaveBeenCalledTimes(1)
    })

    it('the send ends the turn first, an events last arrives after: once', async () => {
      const { chat, message } = sentEntry()
      message.entryKey = { ...REF }

      await sendRequest(chat, [sendLines(body), sendLines(ending)])
      conversationEventsStore.attach(chat)
      dispatch(structuredClone(ending))
      await flush()

      expect(sendEnded.has(message)).toBe(true)
      expect(completeSpy).toHaveBeenCalledTimes(1)
      expect(readySpy).toHaveBeenCalledTimes(1)
    })
  })
})
