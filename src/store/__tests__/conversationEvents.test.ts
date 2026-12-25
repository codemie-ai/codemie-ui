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
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { agentWorkspaceStore } from '@/store/agentWorkspace'
import { appInfoStore } from '@/store/appInfo'
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationEventsStore } from '@/store/conversationEvents'
import { appliedFrames, conversationPlacement } from '@/store/conversationPlacement'
import { conversationStateStore } from '@/store/conversationState'
import {
  keptEntries,
  pendingDecisionsStore,
  sendEnded,
  waitForDecision,
} from '@/store/conversationStream'
import { isOldRuntimeLocked, setOldRuntimeLock } from '@/store/oldRuntimeLock'
import { resetEpoch } from '@/store/resetEpoch'
import { responseReadyStore } from '@/store/responseReady'
import { DeadlineError, HISTORY_READ_TIMEOUT_MS } from '@/store/utils/deadline'
import type { ChatMessage, Conversation, HistoryRef, Thought } from '@/types/entity/conversation'
import type { ConversationSourceState, PendingDecision } from '@/types/entity/conversationStream'
import api from '@/utils/api'
import Stream from '@/utils/stream'
import { awaitsUser, collectDecidableSteps } from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'

import { minionDecision } from './fixtures/codeminionFeed'
import {
  conversationState,
  createEventsClient,
  decisionItem,
  frame,
  thought,
  turnFrames,
} from './fixtures/conversationFeed'
import { finishStreamsAfterEach } from './fixtures/streams'

const mockChatsStore = vi.hoisted(() => ({
  currentChat: null as any,
  openedChatsHistory: [] as any[],
  chats: [] as any[],
  getChat: vi.fn(),
  updateChatListItem: vi.fn(),
  awaitPendingSave: vi.fn(),
  isModelPickedHere: vi.fn(() => false),
  markModelPickedHere: vi.fn(),
  clearModelPickedHere: vi.fn(),
  pollIncompleteChat: vi.fn(),
  refreshTurnFiles: vi.fn(),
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

const CHAT_ID = 'chat-1'
const ASSISTANT_ID = 'asst-1'

const key = (ref: string, kind: HistoryRef['kind'] = 'assistant'): HistoryRef => ({ kind, ref })

const entry = (fields: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'User',
    request: 'Go',
    createdAt: '2026-12-03T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Assistant' },
    executionId: null,
    inProgress: false,
    ...fields,
  } as ChatMessage)

const openChat = (history: ChatMessage[][]): Conversation => {
  const chat = {
    id: CHAT_ID,
    history,
    assistantIds: [ASSISTANT_ID],
    assistantData: [{ id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMIE }],
  } as unknown as Conversation
  mockChatsStore.currentChat = chat
  mockChatsStore.openedChatsHistory = [chat]
  conversationEventsStore.attach(chat)
  return chat
}

const dispatch = conversationEventsStore._dispatch.bind(conversationEventsStore, CHAT_ID)

const assistantDecision = (stepId: string, state: PendingDecision['state']): PendingDecision => ({
  item_id: `assistant:${stepId}`,
  requested_by: { kind: 'assistant', id: ASSISTANT_ID, name: 'Assistant' },
  card: { pending_tool_call_id: stepId, tool_name: 'search', tool_args: {} },
  state,
  updated_at: '2026-12-03T10:00:00.000Z',
})

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

let client: ReturnType<typeof createEventsClient>

finishStreamsAfterEach()

describe('conversation events routed by concern', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }] as never
    appInfoStore.isConfigFetched = true
    client = createEventsClient()
    conversationEventsStore.setClient(client)
    chatGenerationStore.toolCallChoices = {}
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    conversationPlacement.clear(CHAT_ID)
    conversationStateStore.clearOptimisticStop(CHAT_ID)
    conversationPlacement.clearClosedPreStop(CHAT_ID)
    conversationStateStore.byChat = {}
  })

  describe('reset_epoch', () => {
    afterEach(() => {
      conversationStateStore.byChat = {}
      vi.restoreAllMocks()
    })

    it("hands the state's epoch to the epoch watcher, whatever the chat's kind", () => {
      const observe = vi.spyOn(resetEpoch, 'observeState')
      openChat([])

      dispatch(conversationState('idle', { reset_epoch: 3 }))
      expect(observe).toHaveBeenCalledWith(CHAT_ID, 3)
    })

    it('ignores the epoch with the flag off', () => {
      appInfoStore.configs = [
        { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } },
      ] as never
      appInfoStore.isConfigFetched = true
      const observe = vi.spyOn(resetEpoch, 'observeState')
      openChat([])

      dispatch(conversationState('idle', { reset_epoch: 3 }))
      expect(observe).not.toHaveBeenCalled()
    })
  })

  describe('turn_frames', () => {
    it("renders an assistant's answer from generated on the last frame under its entry, stamped with the origin (AC1, AC4)", () => {
      const other = entry({ entryKey: key('req-0'), response: 'Earlier' })
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[other], [target]])

      dispatch(
        turnFrames(key('req-1'), 1, [
          frame({ thought: thought('t-1', { message: 'Searching' }) }),
          frame({ generated_chunk: 'Hel' }),
        ])
      )
      expect(target.inProgress).toBe(true)
      dispatch(
        turnFrames(key('req-1'), 2, [
          frame({ generated_chunk: 'lo' }),
          frame({ last: true, generated: 'Hello' }),
        ])
      )

      expect(target.response).toBe('Hello')
      expect(target.inProgress).toBe(false)
      expect(target.thoughts?.[0]).toMatchObject({ id: 't-1', source: 'assistant' })
      expect(other.response).toBe('Earlier')
      expect(other.thoughts).toBeUndefined()
    })

    it('shows a refused reset or a failed agent start as a failed turn: an error note and the turn closed', () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])

      dispatch(
        turnFrames(key('req-1'), 4, [
          frame({
            thought: thought('turn:4', {
              author_name: 'System',
              author_type: 'System',
              message: 'The turn ended early: error.',
              in_progress: false,
              error: true,
            }),
          }),
          frame({ last: true }),
        ])
      )

      expect(target.inProgress).toBe(false)
      expect(target.thoughts?.[0]).toMatchObject({
        id: 'turn:4',
        message: 'The turn ended early: error.',
        error: true,
        in_progress: false,
      })
      expect(vi.mocked(toaster.error)).not.toHaveBeenCalled()
    })

    it('stamps the thoughts with the origin of their item, whatever the frames claim (AC4)', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])

      dispatch(
        turnFrames(
          key('req-1'),
          3,
          [
            frame({ thought: thought('t-1', { message: 'Looking', author_type: 'Agent' }) }),
            frame({ last: true, generated: 'Fixed it.' }),
          ],
          'agent'
        )
      )

      expect(target.response).toBe('Fixed it.')
      expect(target.thoughts?.[0]).toMatchObject({ id: 't-1', source: 'agent' })
    })

    it('applies a frame_id once when the same frames arrive again (AC1)', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])
      const item = turnFrames(key('req-1'), 1, [
        frame({ thought: thought('t-1', { message: 'abc' }) }),
      ])

      dispatch(item)
      dispatch(structuredClone(item))

      expect(target.thoughts?.[0].message).toBe('abc')
    })

    it('does not exempt a frame without frame_id from dedup: it is not applied blindly', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])
      const item = turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'x', frame_id: null })])

      dispatch(item)
      dispatch(structuredClone(item))

      expect(target.response ?? '').not.toContain('xx')
      expect(target.response ?? '').toBe('')
    })

    it('rebuilds the open turn from its frames the first time this listen sees it, once', () => {
      const target = entry({
        entryKey: key('req-1'),
        inProgress: true,
        response: 'partial',
        thoughts: [{ ...thought('t-1', { message: 'one' }) } as Thought],
      })
      openChat([[target]])

      dispatch(
        turnFrames(key('req-1'), 1, [frame({ thought: thought('t-1', { message: 'one' }) })])
      )
      dispatch(
        turnFrames(key('req-1'), 2, [frame({ thought: thought('t-1', { message: ' two' }) })])
      )

      expect(target.thoughts?.map((t) => t.message)).toEqual(['one two'])
      expect(target.response).toBe('')
    })

    it('shows a reloaded open turn once from its replay, then its live frames (AC1)', () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true, response: 'Hel' })
      openChat([[target]])
      const replay = turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'Hel' })])

      dispatch(replay)
      dispatch(structuredClone(replay))
      dispatch(turnFrames(key('req-1'), 2, [frame({ generated_chunk: 'lo' })]))

      expect(target.response).toBe('Hello')
      expect(target.inProgress).toBe(true)
    })

    it('applies each frame_id once on its entry when a reconnect replays part of a batch', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])
      const second = turnFrames(key('req-1'), 2, [
        frame({ generated_chunk: 'b' }),
        frame({ generated_chunk: 'c' }),
      ])

      dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'a' })]))
      dispatch({ ...second, chat: [second.chat[0]] })
      dispatch(second)
      dispatch(turnFrames(key('req-1'), 3, [frame({ generated_chunk: 'd' })]))

      expect(target.response).toBe('abcd')
    })

    it('does not rebuild an entry a send stream feeds when the events stream re-attaches', () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true, response: 'S' })
      const chat = openChat([[target]])
      sendEnded.feed(target)
      appliedFrames.take(target, [frame({ generated_chunk: 'S', frame_id: 's-1' })], {
        requireId: false,
      })

      dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'S', frame_id: 's-1' })]))
      conversationEventsStore.attach(chat)
      dispatch(turnFrames(key('req-1'), 2, [frame({ generated_chunk: 'B' })]))

      expect(target.response).toBe('SB')
      sendEnded.unfeed(target)
    })

    describe('a kept entry the events feed replays', () => {
      const keptWithStream = (frameFields: { frame_id?: string }) => {
        vi.useFakeTimers()
        const stream = new Stream()
        stream.start()
        stream.push('Hi')
        vi.advanceTimersByTime(100)
        const target = entry({ entryKey: key('req-1'), inProgress: true, stream })
        const chat = openChat([[target]])
        keptEntries.mark(target, new Date())
        appliedFrames.take(target, [frame({ generated_chunk: 'Hi', ...frameFields })], {
          requireId: false,
        })
        conversationEventsStore.attach(chat)
        return { target, stream }
      }

      afterEach(() => {
        vi.useRealTimers()
      })

      it("shows a kept entry's reply once when the events feed replays it with the same frame ids", () => {
        const { target, stream } = keptWithStream({ frame_id: 'k-1' })

        dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'Hi', frame_id: 'k-1' })]))
        vi.advanceTimersByTime(200)

        expect(stream.getStream()).toBe('Hi')
        keptEntries.settle({ history: [[target]] } as unknown as Conversation)
      })

      it('rebuilds a kept entry with an id-less ledger and shows the replayed text once', () => {
        const { target, stream } = keptWithStream({})

        dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'Hi', frame_id: 'k-1' })]))
        vi.advanceTimersByTime(200)

        expect(stream.getStream()).toBe('Hi')
        keptEntries.settle({ history: [[target]] } as unknown as Conversation)
      })

      it('keeps the full replayed text when a rebuilt kept entry settles as stopped', () => {
        const { target } = keptWithStream({})

        dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'Hi', frame_id: 'k-1' })]))
        keptEntries.settle({ history: [[target]] } as unknown as Conversation)

        expect(target.response).toBe('Hi')
        expect(target.inProgress).toBe(false)
      })
    })

    it('rebuilds a fed entry that received a line without frame_id', () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true, response: 'S' })
      openChat([[target]])
      sendEnded.feed(target)
      appliedFrames.take(target, [frame({ generated_chunk: 'S' })], { requireId: false })

      dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'S' })]))

      expect(target.response).toBe('S')
      sendEnded.unfeed(target)
    })

    it('records nothing for a held frame that is dropped, and does not carry the turn', async () => {
      openChat([[entry({ entryKey: key('req-1') })]])
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({ id: CHAT_ID, conversation_name: 'Chat', history: [] }),
      } as never)

      dispatch(turnFrames(key('ghost'), 1, [frame({ generated_chunk: 'x' })]))
      await flush()
      dispatch(conversationState('running'))

      expect(conversationEventsStore.carriesTurns(CHAT_ID)).toBe(false)
    })

    it('carries the turn once a frame landed on an entry', () => {
      openChat([[entry({ entryKey: key('req-1') })]])

      dispatch(turnFrames(key('req-1'), 1, [frame({ generated_chunk: 'x' })]))

      expect(conversationEventsStore.carriesTurns(CHAT_ID)).toBe(true)
    })

    it('stamps the gateway origin on a thought already applied, without appending it again', () => {
      const waiting = thought('g-1', { message: 'Waiting' })
      const target = entry({
        entryKey: key('req-1'),
        inProgress: true,
        thoughts: [{ ...waiting } as Thought],
      })
      openChat([[target]])
      sendEnded.feed(target)
      appliedFrames.take(target, [frame({ thought: waiting, frame_id: 'gw:1:0' })], {
        requireId: false,
      })

      dispatch(
        turnFrames(key('req-1'), 1, [frame({ thought: waiting, frame_id: 'gw:1:0' })], 'gateway')
      )

      expect(target.thoughts).toHaveLength(1)
      expect(target.thoughts?.[0]).toMatchObject({ message: 'Waiting', source: 'gateway' })
      sendEnded.unfeed(target)
    })

    const sendHi = async (chat: Conversation): Promise<ChatMessage> => {
      vi.spyOn(chatGenerationStore, '_sendRequest').mockResolvedValue(undefined)
      vi.spyOn(chatGenerationStore, '_getAssistant').mockResolvedValue({
        id: ASSISTANT_ID,
        name: 'Assistant',
      } as never)
      vi.spyOn(chatGenerationStore, '_updateChatNameIfNeeded').mockImplementation(() => undefined)
      await chatGenerationStore.createChatGeneration({ message: 'Hi', assistantId: ASSISTANT_ID })
      return chat.history[0][0]
    }

    it('a send opens no events stream: its turn arrives on the send stream only', async () => {
      const chat = openChat([])
      conversationEventsStore.detach(CHAT_ID)
      client.events.mockClear()

      await sendHi(chat)

      expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
      expect(client.events).not.toHaveBeenCalled()
    })

    it('shows a turn another tab started once: the refreshed entry is rebuilt from its frames (AC15)', async () => {
      const mine = entry({ entryKey: key('req-1'), response: 'Mine' })
      const chat = openChat([[mine]])
      const backendThought = {
        id: 't-o',
        author_name: 'Tool',
        author_type: 'Tool',
        message: 'abc',
        in_progress: true,
        children: [],
      }
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'Go',
              date: '2026-12-03T10:00:00Z',
              entryKey: key('req-1'),
            },
            {
              historyIndex: 0,
              message: 'Mine',
              date: '2026-12-03T10:00:01Z',
              assistantId: ASSISTANT_ID,
              entryKey: key('req-1'),
            },
            {
              historyIndex: 1,
              message: 'Other',
              date: '2026-12-03T10:01:00Z',
              entryKey: key('req-o'),
            },
            {
              historyIndex: 1,
              message: 'Hel',
              date: '2026-12-03T10:01:01Z',
              assistantId: ASSISTANT_ID,
              entryKey: key('req-o'),
              in_progress: true,
              thoughts: [backendThought],
            },
          ],
        }),
      } as never)

      dispatch(
        turnFrames(key('req-o'), 73, [
          frame({ thought: thought('t-o', { message: 'abc' }) }),
          frame({ generated_chunk: 'Hel' }),
        ])
      )
      await flush()

      const theirs = chat.history[1][0]
      expect(theirs.entryKey).toEqual(key('req-o'))
      expect(theirs.response).toBe('Hel')
      expect(theirs.thoughts?.map((t) => t.message)).toEqual(['abc'])
      expect(theirs.inProgress).toBe(true)
      expect(mine.response).toBe('Mine')

      dispatch(turnFrames(key('req-o'), 74, [frame({ last: true, generated: 'Hello' })]))
      expect(theirs.response).toBe('Hello')
      expect(theirs.inProgress).toBe(false)
    })

    it('merges a late frame into an earlier finished entry without clearing or reopening it', () => {
      const earlier = entry({
        entryKey: key('req-1'),
        response: 'Done before',
        thoughts: [{ ...thought('t-late', { message: 'running' }) } as Thought],
      })
      const open = entry({ entryKey: key('req-2'), inProgress: true })
      openChat([[earlier], [open]])

      dispatch(
        turnFrames(key('req-1'), 9, [
          frame({ thought: thought('t-late', { message: '', in_progress: false }) }),
        ])
      )

      expect(earlier.response).toBe('Done before')
      expect(earlier.thoughts).toHaveLength(1)
      expect(earlier.thoughts?.[0]).toMatchObject({ id: 't-late', in_progress: false })
      expect(earlier.inProgress).toBe(false)
    })

    it("shows a failed last frame's error text as its own paragraph after the answer", () => {
      const budget = 'Budget has been exceeded.'
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])

      dispatch(
        turnFrames(key('req-1'), 1, [
          frame({
            last: true,
            generated: 'Working on it.',
            generated_chunk: budget,
            success: false,
            execution_error: 'lite_llm_budget_exceeded_error',
          }),
        ])
      )

      expect(target.response).toBe(`Working on it.\n\n${budget}`)
    })
  })

  describe('a clean last on a turn no local stream owns', () => {
    const files = ['report.pdf']
    let completeSpy: ReturnType<typeof vi.spyOn>
    let readySpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      completeSpy = vi.spyOn(chatGenerationStore, '_completeCleanTurn')
      readySpy = vi.spyOn(responseReadyStore, 'markResponseReady').mockImplementation(() => {})
      mockChatsStore.refreshTurnFiles.mockImplementation(async (_id, hi, mi) => {
        mockChatsStore.currentChat.history[hi][mi].generatedFileNames = files
      })
    })

    afterEach(() => {
      completeSpy.mockRestore()
      readySpy.mockRestore()
    })

    const fileTurn = (seq: number) =>
      turnFrames(key('req-1'), seq, [
        frame({ generated_chunk: 'Here is the file.' }),
        frame({ last: true, generated: 'Here is the file.' }),
      ])

    it('finalizes a reloaded open turn once: its files, not in progress, response ready', async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true, response: 'Here' })
      openChat([[target]])

      dispatch(fileTurn(1))
      await flush()

      expect(target.generatedFileNames).toEqual(files)
      expect(target.inProgress).toBe(false)
      expect(readySpy).toHaveBeenCalledTimes(1)
    })

    it('finalizes once when the same last arrives again', async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])
      const item = fileTurn(1)

      dispatch(item)
      dispatch(structuredClone(item))
      await flush()

      expect(completeSpy).toHaveBeenCalledTimes(1)
    })

    it('finalizes once a held item that is placed, then repeated', async () => {
      const mine = entry({ entryKey: key('req-0'), response: 'Mine' })
      const chat = openChat([[mine]])
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'Go',
              date: '2026-12-03T10:00:00Z',
              entryKey: key('req-0'),
            },
            {
              historyIndex: 0,
              message: 'Mine',
              date: '2026-12-03T10:00:01Z',
              assistantId: ASSISTANT_ID,
              entryKey: key('req-0'),
            },
            {
              historyIndex: 1,
              message: 'Go',
              date: '2026-12-03T10:01:00Z',
              entryKey: key('req-1'),
            },
            {
              historyIndex: 1,
              message: 'Here',
              date: '2026-12-03T10:01:01Z',
              assistantId: ASSISTANT_ID,
              entryKey: key('req-1'),
              in_progress: true,
            },
          ],
        }),
      } as never)
      const item = fileTurn(1)

      dispatch(item)
      await flush()
      dispatch(structuredClone(item))
      await flush()

      expect(chat.history[1][0].response).toBe('Here is the file.')
      expect(completeSpy).toHaveBeenCalledTimes(1)
    })

    it('does not finalize an error last', async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])

      dispatch(
        turnFrames(key('req-1'), 1, [
          frame({ last: true, generated: 'Partial', success: false, execution_error: 'x' }),
        ])
      )
      await flush()

      expect(completeSpy).not.toHaveBeenCalled()
      expect(readySpy).not.toHaveBeenCalled()
    })

    const pauseTurn = (seq: number) =>
      turnFrames(key('req-1'), seq, [
        frame({
          thought: thought('step-1', {
            author_name: 'search',
            interrupted: true,
            in_progress: false,
            message: 'Tool call is waiting for user approval.',
          }),
        }),
        frame({ last: true, generated: '' }),
      ])

    it("finalizes a turn this tab's send ended on a pause once another tab's decision resumes it", async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])
      const pause = pauseTurn(1)
      // This tab's send stream applies the pause and ends the turn on its `last`
      sendEnded.feed(target)
      appliedFrames.take(target, pause.chat, { requireId: true })
      chatGenerationStore._applyFrames(target, pause.chat)
      sendEnded.mark(target)
      dispatch(pause)
      sendEnded.unfeed(target)

      dispatch(decisionItem(assistantDecision('step-1', 'approved')))
      dispatch(fileTurn(2))
      await flush()

      expect(completeSpy).toHaveBeenCalledTimes(1)
      expect(target.generatedFileNames).toEqual(files)
      expect(target.inProgress).toBe(false)
      expect(readySpy).toHaveBeenCalledTimes(1)
    })

    it("finalizes the resumed end of a turn the events stream paused, once another tab's decision resumes it", async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])

      dispatch(pauseTurn(1))
      await flush()

      expect(completeSpy).not.toHaveBeenCalled()
      expect(readySpy).not.toHaveBeenCalled()
      expect(mockChatsStore.refreshTurnFiles).not.toHaveBeenCalled()

      dispatch(decisionItem(assistantDecision('step-1', 'approved')))
      dispatch(turnFrames(key('req-1'), 2, [frame({ generated_chunk: 'Here is the file.' })]))
      expect(target.inProgress).toBe(true)
      dispatch(turnFrames(key('req-1'), 3, [frame({ last: true, generated: 'Here is the file.' })]))
      await flush()

      expect(completeSpy).toHaveBeenCalledTimes(1)
      expect(target.generatedFileNames).toEqual(files)
      expect(target.inProgress).toBe(false)
      expect(readySpy).toHaveBeenCalledTimes(1)
    })

    it("does not finalize a reopened chat's replayed approval pause; finalizes its resumed end once", async () => {
      const target = entry({
        entryKey: key('req-1'),
        inProgress: false,
        thoughts: [
          {
            ...thought('step-1', {
              author_name: 'search',
              interrupted: true,
              in_progress: false,
              message: 'Tool call is waiting for user approval.',
            }),
          } as Thought,
        ],
      })
      openChat([[target]])

      dispatch(pauseTurn(1))
      await flush()

      expect(completeSpy).not.toHaveBeenCalled()
      expect(readySpy).not.toHaveBeenCalled()
      expect(mockChatsStore.refreshTurnFiles).not.toHaveBeenCalled()
      expect(target.inProgress).toBe(false)

      dispatch(decisionItem(assistantDecision('step-1', 'approved')))
      dispatch(turnFrames(key('req-1'), 2, [frame({ generated_chunk: 'Here is the file.' })]))
      dispatch(turnFrames(key('req-1'), 3, [frame({ last: true, generated: 'Here is the file.' })]))
      await flush()

      expect(completeSpy).toHaveBeenCalledTimes(1)
      expect(readySpy).toHaveBeenCalledTimes(1)
      expect(target.generatedFileNames).toEqual(files)
    })

    it('does not reopen a paused turn for a late thought of a step still waiting', async () => {
      const target = entry({ entryKey: key('req-1'), inProgress: true })
      openChat([[target]])

      dispatch(pauseTurn(1))
      dispatch(
        turnFrames(key('req-1'), 2, [
          frame({ thought: thought('step-1', { interrupted: true, in_progress: false }) }),
        ])
      )

      expect(target.inProgress).toBe(false)
    })

    it('does not finalize a finished history entry that receives a replayed last', async () => {
      const target = entry({ entryKey: key('req-1'), response: 'Done' })
      openChat([[target]])

      dispatch(fileTurn(1))
      await flush()

      expect(completeSpy).not.toHaveBeenCalled()
      expect(readySpy).not.toHaveBeenCalled()
    })
  })

  describe('decision cards', () => {
    const waitingFrame = (id: string) =>
      frame({
        thought: thought(id, {
          author_name: 'search',
          interrupted: true,
          in_progress: false,
          message: 'Tool call is waiting for user approval.',
        }),
      })

    it('a waiting step of a turn is settled by its denied decision item', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])

      dispatch(turnFrames(key('req-1'), 1, [waitingFrame('step-1')]))
      expect(collectDecidableSteps(target.thoughts).map((t) => t.id)).toEqual(['step-1'])

      dispatch(decisionItem(assistantDecision('step-1', 'denied')))

      expect(target.thoughts?.[0]).toMatchObject({ interrupted: false, aborted: true })
      expect(collectDecidableSteps(target.thoughts)).toHaveLength(0)
    })

    it('an agent frame shaped like a waiting step gives the user nothing to decide', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])

      dispatch(turnFrames(key('req-1'), 1, [waitingFrame('agent:fake')], 'agent'))

      expect(collectDecidableSteps(target.thoughts)).toHaveLength(0)
    })

    it('settles each step by its own decision item only', () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])

      dispatch(turnFrames(key('req-1'), 1, [waitingFrame('step-1'), waitingFrame('step-2')]))
      dispatch(decisionItem(assistantDecision('step-1', 'approved')))
      expect(collectDecidableSteps(target.thoughts).map((t) => t.id)).toEqual(['step-2'])

      dispatch(decisionItem(assistantDecision('step-2', 'approved')))
      expect(collectDecidableSteps(target.thoughts)).toHaveLength(0)
    })

    it('settles a step bound to its item by a click after the thoughts are rebuilt and the store cleared', async () => {
      const target = entry({ entryKey: key('req-1') })
      openChat([[target]])
      dispatch(
        turnFrames(key('req-1'), 1, [
          frame({
            thought: thought('step-1', {
              author_name: 'search',
              input_text: JSON.stringify({ q: 1 }),
              interrupted: true,
              in_progress: false,
              message: 'Tool call is waiting for user approval.',
            }),
          }),
        ])
      )
      const item: PendingDecision = {
        ...assistantDecision('wire-1', 'pending'),
        card: { pending_tool_call_id: 'wire-1', tool_name: 'search', tool_args: { q: 1 } },
      }
      pendingDecisionsStore.put(CHAT_ID, item)
      const step = target.thoughts![0]
      await expect(waitForDecision(CHAT_ID, [step], step)).resolves.toEqual(item)

      // A reattach rebuilds the thoughts with the same ids and forgets the reported items
      target.thoughts = structuredClone(target.thoughts)
      pendingDecisionsStore.clear(CHAT_ID)
      dispatch(decisionItem({ ...item, state: 'approved' }))

      expect(target.thoughts?.[0]).toMatchObject({ interrupted: false, aborted: false })
      expect(collectDecidableSteps(target.thoughts)).toHaveLength(0)
    })
  })

  describe('ownedLocally', () => {
    afterEach(() => {
      delete chatGenerationStore.chatAbortControllers[CHAT_ID]
    })

    it('is true while a send or decide stream of this tab runs for the chat', () => {
      expect(conversationEventsStore.ownedLocally(CHAT_ID)).toBe(false)
      chatGenerationStore.chatAbortControllers[CHAT_ID] = new AbortController()
      expect(conversationEventsStore.ownedLocally(CHAT_ID)).toBe(true)
      delete chatGenerationStore.chatAbortControllers[CHAT_ID]
      expect(conversationEventsStore.ownedLocally(CHAT_ID)).toBe(false)
    })
  })

  describe('reconcile after a recovery read', () => {
    /** The recovery read found the reply idle: the stream is closed and the stream store asks */
    const reconcile = (chat: Conversation) => {
      conversationEventsStore.detach(CHAT_ID)
      conversationEventsStore._reconcileIfIdle(chat)
    }

    beforeEach(() => {
      // The state just read decides, so no reply state left by an earlier test may leak in
      conversationStateStore.byChat = {}
    })

    afterEach(() => {
      delete chatGenerationStore.chatAbortControllers[CHAT_ID]
    })

    it('fetches the shown chat with an in-progress entry again, at once (AC7)', () => {
      const chat = openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])

      reconcile(chat)

      expect(mockChatsStore.pollIncompleteChat).toHaveBeenCalledWith(CHAT_ID, true)
    })

    it('fetches nothing while a send or decide stream runs for the chat (AC7)', () => {
      const chat = openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])
      chatGenerationStore.chatAbortControllers[CHAT_ID] = new AbortController()

      reconcile(chat)

      expect(mockChatsStore.pollIncompleteChat).not.toHaveBeenCalled()
    })

    it('fetches nothing for a workflow chat (AC7)', () => {
      const chat = openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])
      chat.isWorkflow = true

      reconcile(chat)

      expect(mockChatsStore.pollIncompleteChat).not.toHaveBeenCalled()
    })

    it('fetches nothing when no entry is in progress (AC7)', () => {
      const chat = openChat([[entry({ entryKey: key('req-1'), response: 'Done' })]])

      reconcile(chat)

      expect(mockChatsStore.pollIncompleteChat).not.toHaveBeenCalled()
    })

    it('fetches nothing for a chat no longer shown (AC7)', () => {
      const chat = openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])
      mockChatsStore.currentChat = { ...chat, id: 'chat-2' }

      reconcile(chat)

      expect(mockChatsStore.pollIncompleteChat).not.toHaveBeenCalled()
    })
  })

  describe('an idle tab whose events stream stalls', () => {
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
      conversationStateStore.byChat = {}
      mockChatsStore.getChat.mockReset()
    })

    it('shows a turn another tab finished once the watchdog reloads the chat', async () => {
      vi.useFakeTimers()
      const chat = openChat([[entry({ entryKey: key('req-1') })]])
      conversationEventsStore.detach(CHAT_ID)
      client.state.mockResolvedValue(conversationState('idle'))
      conversationStateStore.apply(CHAT_ID, {
        reply: 'idle',
        can_stop: false,
        input: null,
        sources: {},
      } as never)
      mockChatsStore.getChat.mockImplementation(async () => {
        mockChatsStore.currentChat.history = [
          [entry({ entryKey: key('req-1') })],
          [entry({ entryKey: key('req-2'), response: 'Done elsewhere' })],
        ]
      })

      conversationEventsStore.attach(chat, 'hist-1')
      await vi.advanceTimersByTimeAsync(45_000 + 1_000)

      expect(mockChatsStore.getChat).toHaveBeenCalledWith(CHAT_ID, { onlyIfStillShown: true })
      expect(mockChatsStore.currentChat.history.flat().at(-1)?.response).toBe('Done elsewhere')
    })
  })

  describe('reload after a refused cursor (AC7)', () => {
    /** The events request is refused (422) and the reload's history read fails with `error` */
    const refuseCursor = async (error: Error) => {
      const chat = { ...openChat([[entry({ entryKey: key('req-1'), inProgress: true })]]) }
      conversationEventsStore.detach(CHAT_ID)
      mockChatsStore.getChat.mockRejectedValueOnce(error)
      client.events.mockRejectedValueOnce({ status: 422 })
      client.state.mockResolvedValue(conversationState('idle'))
      const recover = vi.spyOn(conversationEventsStore, '_recover')

      conversationEventsStore.attach(mockChatsStore.currentChat)
      await vi.waitFor(() =>
        expect(mockChatsStore.getChat).toHaveBeenCalledWith(chat.id, {
          onlyIfStillShown: true,
        })
      )
      await vi.waitFor(() => expect(recover).toHaveBeenCalled())
      return recover
    }

    afterEach(() => {
      vi.restoreAllMocks()
      mockChatsStore.getChat.mockReset()
    })

    it('shows no toast for a status-less deadline rejection and still reaches recovery', async () => {
      await refuseCursor(new DeadlineError('History read timed out after 30000 ms'))

      expect(toaster.error).not.toHaveBeenCalled()
    })

    it('keeps the toast for a status-less rejection that is not the deadline', async () => {
      await refuseCursor(new TypeError('Failed to fetch'))

      expect(toaster.error).toHaveBeenCalled()
    })

    it('keeps the toast for a rejection that carries a status', async () => {
      await refuseCursor(
        Object.assign(new Error('Server'), { status: 500, parsedError: { message: 'Server down' } })
      )

      expect(toaster.error).toHaveBeenCalledWith('Server down')
    })
  })
})

describe('CodeMinion conversation events', () => {
  const MINION_ID = 'cm-1'
  const minionKey = (ref: string) => key(ref, 'codeminion')

  // A chat mixing an assistant and a CodeMinion: both share one feed and one stream
  const openMixedChat = (history: ChatMessage[][]): Conversation => {
    const chat = openChat(history)
    chat.assistantIds = [ASSISTANT_ID, MINION_ID]
    chat.assistantData = [
      { id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMIE },
      { id: MINION_ID, name: 'Minion', type: AssistantType.CODEMINION },
    ] as Conversation['assistantData']
    return chat
  }

  const minionEntry = (ref: string, fields: Partial<ChatMessage> = {}) =>
    entry({ assistantId: MINION_ID, entryKey: minionKey(ref), ...fields })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    client = createEventsClient()
    conversationEventsStore.setClient(client)
    chatGenerationStore.toolCallChoices = {}
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    conversationPlacement.clear(CHAT_ID)
    conversationStateStore.clearOptimisticStop(CHAT_ID)
    conversationPlacement.clearClosedPreStop(CHAT_ID)
    conversationStateStore.byChat = {}
  })

  it("renders a CodeMinion's frames through the same path: its answer is generated, its steps stamped agent (AC4)", () => {
    const target = minionEntry('turn-1')
    openMixedChat([[target]])

    dispatch(
      turnFrames(
        minionKey('turn-1'),
        3,
        [
          frame({ thought: thought('agent:text:0', { message: 'Looking', author_type: 'Agent' }) }),
          frame({
            thought: thought('agent:text:1', { message: 'Fixed it.', author_type: 'Agent' }),
          }),
          frame({ last: true, generated: 'Fixed it.' }),
        ],
        'agent'
      )
    )

    expect(target.response).toBe('Fixed it.')
    // The answer's own text run is not repeated among the thoughts
    expect(target.thoughts).toHaveLength(1)
    expect(target.thoughts?.[0]).toMatchObject({ id: 'agent:text:0', source: 'agent' })
  })

  describe('process steps of a session that ended or goes on', () => {
    const source = (overrides: object) => ({
      reply: 'idle',
      can_stop: false,
      input: null,
      status: null,
      ...overrides,
    })
    const bgStep = (id: string, taskId: string) =>
      thought(id, {
        in_progress: true,
        metadata: {
          background_task: {
            task_id: taskId,
            kind: 'command',
            state: 'running',
            exit_code: null,
          },
        },
      })
    const openSteps = () => {
      const earlier = minionEntry('turn-1', {
        thoughts: [bgStep('agent:process:p1', 'task-1') as Thought],
      })
      const later = minionEntry('turn-2', {
        thoughts: [bgStep('agent:process:p2', 'task-2') as Thought],
      })
      openMixedChat([[earlier], [later]])
      return [earlier, later]
    }

    it("a stopped session (input: 'continue') closes every turn's background steps as stopped (AC5)", () => {
      const [earlier, later] = openSteps()

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'continue',
          sources: { codeminion: source({ status: 'stopped' }) },
        })
      )

      expect(earlier.thoughts?.[0].in_progress).toBe(false)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })
      expect(later.thoughts?.[0].in_progress).toBe(false)
      expect(later.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })
    })

    it('a closed conversation closes them whatever can_stop says', () => {
      const [earlier] = openSteps()

      dispatch(conversationState('idle', { can_stop: true, input: 'closed' }))

      expect(earlier.thoughts?.[0].in_progress).toBe(false)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })
    })

    it('a session idle between turns with can_stop true keeps them open', () => {
      const [earlier, later] = openSteps()

      dispatch(
        conversationState('idle', {
          can_stop: true,
          sources: { codeminion: source({ can_stop: true, status: 'working' }) },
        })
      )

      expect(earlier.thoughts?.[0].in_progress).toBe(true)
      expect(later.thoughts?.[0].in_progress).toBe(true)
    })

    it('a sleeping session closes running background steps as unknown without latching the chat', () => {
      const [earlier] = openSteps()

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'message',
          sources: { codeminion: source({ status: 'sleeping' }) },
        })
      )

      expect(earlier.thoughts?.[0].in_progress).toBe(false)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'unknown' })
      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(false)
    })

    it('an open question keeps running background steps open', () => {
      const [earlier] = openSteps()

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'answer',
          sources: { codeminion: source({ input: 'answer', status: 'working' }) },
        })
      )

      expect(earlier.thoughts?.[0].in_progress).toBe(true)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'running' })
    })

    it('a stopping session engages the stop latch and purges held frames', async () => {
      const [earlier] = openSteps()
      let resolveRefresh = (_v: unknown) => {}
      vi.mocked(api.get).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefresh = resolve
        }) as never
      )
      dispatch(turnFrames(minionKey('held-turn'), 1, [frame({ generated_chunk: 'stale' })]))

      dispatch(
        conversationState('running', {
          can_stop: false,
          input: 'message',
          stop_phase: 'stopping',
          sources: { codeminion: source({ status: 'stopping', stop_phase: 'stopping' }) },
        })
      )

      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(true)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)
      expect(earlier.thoughts?.[0].in_progress).toBe(true)

      resolveRefresh({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 2,
              role: 'assistant',
              message: 'stale',
              date: '2026-12-03T10:02:00Z',
              assistantId: MINION_ID,
              entryKey: minionKey('held-turn'),
            },
          ],
        }),
      })
      await flush()
      expect(mockChatsStore.currentChat.history).toHaveLength(2)
    })

    it('a stop waiting for the current step (after_step) keeps background steps open', () => {
      const [earlier] = openSteps()

      dispatch(
        conversationState('running', {
          can_stop: false,
          input: 'message',
          stop_phase: 'after_step',
          sources: { codeminion: source({ stop_phase: 'after_step' }) },
        })
      )

      expect(earlier.thoughts?.[0].in_progress).toBe(true)
      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(false)
    })

    it('a session_terminal frame with history_ref null latches the chat, purges held frames, and closes background steps', async () => {
      const [earlier] = openSteps()
      const chat = mockChatsStore.currentChat!
      let resolveRefresh!: (value: unknown) => void
      vi.mocked(api.get).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefresh = resolve
        }) as never
      )
      dispatch(
        turnFrames(minionKey('held-before-term'), 1, [frame({ generated_chunk: 'late' })], 'agent')
      )

      dispatch({
        ...turnFrames(
          minionKey('turn-1'),
          1,
          [
            frame({
              thought: thought('sys:term', {
                message: 'Session stopped',
                in_progress: false,
                metadata: { session_terminal: true },
              }),
            }),
          ],
          'gateway'
        ),
        history_ref: null,
      })

      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(true)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)
      expect(earlier.thoughts?.[0].in_progress).toBe(false)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })

      const historyBefore = chat.history.length
      resolveRefresh({
        json: async () => ({
          id: CHAT_ID,
          history: [
            {
              historyIndex: 0,
              role: 'assistant',
              message: 'turn-1',
              entryKey: minionKey('turn-1'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'held',
              entryKey: minionKey('held-before-term'),
            },
          ],
        }),
      })
      await flush()
      expect(chat.history).toHaveLength(historyBefore)
    })

    it('ignores an agent-origin session_terminal frame (CR-012)', () => {
      const [earlier] = openSteps()

      dispatch({
        ...turnFrames(
          minionKey('turn-1'),
          1,
          [
            frame({
              thought: thought('agent:spoof-term', {
                message: 'Spoofed stop',
                in_progress: false,
                metadata: { session_terminal: true },
              }),
            }),
          ],
          'agent'
        ),
        history_ref: null,
      })

      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(false)
      expect(earlier.thoughts?.[0].in_progress).toBe(true)
      expect(earlier.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'running' })
    })

    it('keeps aliased pre-stop refs closed across Continue while new turns proceed', () => {
      const target = minionEntry('turn-1', {
        thoughts: [bgStep('agent:process:p1', 'task-1') as Thought],
      })
      const postContinue = minionEntry('turn-2')
      openMixedChat([[target], [postContinue]])
      // Key replacement records 'turn-1' as an alias of target
      conversationPlacement.keyEntry(CHAT_ID, target, minionKey('turn-1-resumed'))

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'continue',
          sources: {
            codeminion: source({ status: 'stopped', detail: { session_id: 'sess-1' } }),
          },
        })
      )
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1-resumed')).toBe(true)

      // Continue with same session_id in another tab delivers live non-stopped state -> unlatches automatically!
      dispatch(
        conversationState('running', {
          can_stop: true,
          input: 'message',
          sources: {
            codeminion: source({ status: 'working', detail: { session_id: 'sess-1' } }),
          },
        })
      )
      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(false)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)

      // Late frame under the aliased pre-stop ref must not reopen target or its background step
      dispatch(
        turnFrames(
          minionKey('turn-1'),
          5,
          [
            frame({
              thought: bgStep('agent:process:p1', 'task-1'),
            }),
          ],
          'agent'
        )
      )
      expect(target.inProgress).toBe(false)
      expect(target.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })
    })

    it('multi-tab Stop -> Continue unlatches observer tab automatically without reload while pre-stop refs stay closed (Root 1)', () => {
      const preStop = minionEntry('turn-1', {
        thoughts: [bgStep('agent:process:p1', 'task-1') as Thought],
      })
      const postSend = minionEntry('turn-2')
      openMixedChat([[preStop]])

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'continue',
          sources: {
            codeminion: source({ status: 'stopped', detail: { session_id: 'sess-1' } }),
          },
        })
      )
      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(true)

      // Unknown ref while stopped is dropped pre-place() without triggering a refresh
      dispatch(turnFrames(minionKey('unknown-pre-stop'), 1, [frame({ generated_chunk: 'nope' })]))
      expect(api.get).not.toHaveBeenCalled()

      // Another tab clicks Continue (same session_id, no local noteUserSend) -> live state clears stopped!
      mockChatsStore.currentChat.history.push([postSend])
      dispatch(
        conversationState('running', {
          can_stop: true,
          input: 'message',
          sources: {
            codeminion: source({ status: 'working', detail: { session_id: 'sess-1' } }),
          },
        })
      )
      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(false)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)

      // Pre-stop ref stays closed, new turn proceeds normally
      dispatch(
        turnFrames(
          minionKey('turn-1'),
          2,
          [frame({ thought: bgStep('agent:process:p1', 'task-1') })],
          'agent'
        )
      )
      expect(preStop.inProgress).toBe(false)
      expect(preStop.thoughts?.[0].metadata?.background_task).toMatchObject({ state: 'stopped' })

      dispatch(turnFrames(minionKey('turn-2'), 3, [frame({ generated_chunk: 'Hello' })], 'agent'))
      expect(postSend.response).toBe('Hello')
    })

    it('guards setLive in both direct and held paths when latched', () => {
      const target = minionEntry('turn-1', { inProgress: false })
      openMixedChat([[target]])

      dispatch(
        conversationState('idle', {
          can_stop: false,
          input: 'continue',
          sources: { codeminion: source({ status: 'stopped' }) },
        })
      )

      dispatch(turnFrames(minionKey('turn-1'), 1, [frame({ generated_chunk: 'late' })], 'agent'))
      expect(target.inProgress).toBe(false)
    })
  })

  describe('placement hardening, dedup, and refresh', () => {
    const deliveryThought = (
      id: string,
      deliveryId: string,
      extras?: Array<{ delivery_id: string; task_id: string; task_kind: 'command' | 'monitor' }>
    ) => ({
      id,
      author_name: 'Background',
      author_type: 'System',
      message: 'Delivered',
      in_progress: false,
      metadata: {
        background_delivery: {
          delivery_id: deliveryId,
          task_id: 'task-1',
          kind: 'command',
          continuing: true,
          ...(extras ? { deliveries: extras } : {}),
        },
      },
    })

    it('mergeKeys skips assistant_only and already-keyed entries and matches paired groups by historyIndex fallback', async () => {
      const keyed = minionEntry('turn-0', { request: 'first' })
      const unkeyed = minionEntry('', { entryKey: null, request: 'second' })
      const followUp = minionEntry('fu-1', {
        request: '',
        entryKind: 'assistant_only',
        historyIndex: 1,
      })
      // Omit historyIndex on keyed (falls back to 0) and unkeyed (falls back to 2)
      const chat = openMixedChat([[keyed], [followUp], [unkeyed]])

      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'first',
              date: '2026-12-03T10:00:00Z',
              entryKey: minionKey('turn-0-other'),
            },
            {
              historyIndex: 0,
              message: 'ans0',
              date: '2026-12-03T10:00:01Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-0-other'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'fu',
              date: '2026-12-03T10:00:02Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-other'),
            },
            {
              historyIndex: 2,
              message: 'second',
              date: '2026-12-03T10:00:03Z',
              entryKey: minionKey('turn-2'),
            },
            {
              historyIndex: 2,
              message: 'ans2',
              date: '2026-12-03T10:00:04Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-2'),
            },
          ],
        }),
      } as never)

      dispatch(turnFrames(minionKey('turn-2'), 1, [frame({ generated_chunk: 'ok' })], 'agent'))
      await flush()

      expect(keyed.entryKey).toEqual(minionKey('turn-0'))
      expect(followUp.entryKey).toEqual(minionKey('fu-1'))
      expect(unkeyed.entryKey).toEqual(minionKey('turn-2'))
      expect(unkeyed.response).toBe('ok')
      expect(chat.history).toHaveLength(3)
    })

    it('appendEntry inserts concurrent follow-ups sorted by historyIndex and deduplicates by entryKey and delivery_id (including deliveries)', async () => {
      const first = minionEntry('turn-0', { historyIndex: 0, request: 'start' })
      const existingFollowUp = minionEntry('fu-existing', {
        historyIndex: 2,
        entryKind: 'assistant_only',
        thoughts: [
          deliveryThought('bg:del-1', 'del-1', [
            { delivery_id: 'del-nested', task_id: 'task-2', task_kind: 'monitor' },
          ]) as Thought,
        ],
      })
      const chat = openMixedChat([[first], [existingFollowUp]])

      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'start',
              date: '2026-12-03T10:00:00Z',
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 0,
              message: 'ok',
              date: '2026-12-03T10:00:01Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'Earlier follow-up',
              date: '2026-12-03T10:00:02Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-middle'),
              thoughts: [deliveryThought('bg:del-new', 'del-new')],
            },
            {
              historyIndex: 3,
              role: 'assistant',
              message: 'Duplicate delivery',
              date: '2026-12-03T10:00:03Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-dup-delivery'),
              thoughts: [deliveryThought('bg:del-dup', 'del-nested')],
            },
          ],
        }),
      } as never)

      // Both unknown refs arrive concurrently -> single coalesced refresh
      dispatch(turnFrames(minionKey('fu-middle'), 1, [frame({ generated_chunk: 'M' })], 'agent'))
      dispatch(
        turnFrames(minionKey('fu-dup-delivery'), 2, [frame({ generated_chunk: 'D' })], 'agent')
      )
      await flush()

      expect(api.get).toHaveBeenCalledTimes(1)
      expect(api.get).toHaveBeenCalledWith(
        `v1/conversations/${CHAT_ID}`,
        expect.objectContaining({
          params: { include_live: true },
          signal: expect.any(AbortSignal),
        })
      )
      // fu-middle inserted at index 1 (between 0 and 2); fu-dup-delivery skipped due to del-nested
      expect(chat.history.map((g) => g[0].entryKey?.ref)).toEqual([
        'turn-0',
        'fu-middle',
        'fu-existing',
      ])
    })

    it('clears a freshly appended open entry even when the stream is cursor-backed so held frames never duplicate (High 2)', async () => {
      const first = minionEntry('turn-0', { historyIndex: 0, response: 'Initial' })
      const chat = openMixedChat([[first]])
      conversationEventsStore.attach(chat, 'cursor-42')

      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'Go',
              date: '2026-12-03T10:00:00Z',
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 0,
              message: 'Initial',
              date: '2026-12-03T10:00:01Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'Prefix ',
              date: '2026-12-03T10:00:02Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-cursor'),
              in_progress: true,
            },
          ],
        }),
      } as never)

      dispatch(
        turnFrames(minionKey('fu-cursor'), 1, [frame({ generated_chunk: 'Suffix' })], 'agent')
      )
      await flush()

      expect(chat.history[1][0].response).toBe('Suffix')
    })

    it('refresh passes { sessionStopped } from live.state, times out at HISTORY_READ_TIMEOUT_MS, and retries once on onState before dropping', async () => {
      vi.useFakeTimers()
      try {
        const first = minionEntry('turn-0', { historyIndex: 0 })
        const chat = openMixedChat([[first]])
        conversationEventsStore.attach(chat, 'cursor-1')

        // First refresh hangs past HISTORY_READ_TIMEOUT_MS -> times out into 'unmatched'
        vi.mocked(api.get).mockImplementationOnce(
          (_url, options) =>
            new Promise((_resolve, reject) => {
              options?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
            }) as never
        )
        // Second refresh (triggered by onState retry) returns the entry with live.state stopped
        vi.mocked(api.get).mockResolvedValueOnce({
          json: async () => ({
            id: CHAT_ID,
            conversation_name: 'Chat',
            live: {
              state: { reply: 'idle', can_stop: false, input: 'continue', sources: {} },
            },
            history: [
              {
                historyIndex: 0,
                message: 'Go',
                date: '2026-12-03T10:00:00Z',
                entryKey: minionKey('turn-0'),
              },
              {
                historyIndex: 0,
                message: 'ok',
                date: '2026-12-03T10:00:01Z',
                assistantId: MINION_ID,
                entryKey: minionKey('turn-0'),
              },
              {
                historyIndex: 1,
                role: 'assistant',
                message: 'Stopped bg',
                date: '2026-12-03T10:00:02Z',
                assistantId: MINION_ID,
                entryKey: minionKey('fu-retry'),
                thoughts: [
                  {
                    id: 'bg:1',
                    author_name: 'cmd',
                    author_type: 'Tool',
                    message: 'running',
                    in_progress: true,
                    metadata: {
                      background_task: {
                        task_id: 't1',
                        kind: 'command',
                        state: 'running',
                        exit_code: null,
                      },
                    },
                  },
                ],
              },
            ],
          }),
        } as never)

        dispatch(turnFrames(minionKey('fu-retry'), 1, [frame({ generated_chunk: '!' })], 'agent'))
        await vi.advanceTimersByTimeAsync(HISTORY_READ_TIMEOUT_MS + 10)
        expect(chat.history).toHaveLength(1)

        // onState triggers the one retry refresh
        dispatch(conversationState('running', { can_stop: true, input: 'message' }))
        await vi.advanceTimersByTimeAsync(10)

        expect(api.get).toHaveBeenCalledTimes(2)
        expect(chat.history).toHaveLength(2)
        expect(chat.history[1][0].thoughts?.[0].metadata?.background_task).toMatchObject({
          state: 'stopped',
        })
      } finally {
        vi.useRealTimers()
      }
    })

    it('keyEntry retries unmatched held entries once before dropping', async () => {
      const sent = minionEntry('', { entryKey: null, request: 'mine', historyIndex: 0 })
      const chat = openMixedChat([[sent]])
      sendEnded.feed(sent)

      // Initial refresh runs while `sent` is fed & unkeyed -> appendEntry skips, held becomes unmatched
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'mine',
              date: '2026-12-03T10:00:00Z',
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 0,
              message: '',
              date: '2026-12-03T10:00:01Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'BG follow-up',
              date: '2026-12-03T10:00:02Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-after-key'),
            },
          ],
        }),
      } as never)
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          conversation_name: 'Chat',
          history: [
            {
              historyIndex: 0,
              message: 'mine',
              date: '2026-12-03T10:00:00Z',
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 0,
              message: '',
              date: '2026-12-03T10:00:01Z',
              assistantId: MINION_ID,
              entryKey: minionKey('turn-0'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'BG follow-up',
              date: '2026-12-03T10:00:02Z',
              assistantId: MINION_ID,
              entryKey: minionKey('fu-after-key'),
            },
          ],
        }),
      } as never)

      dispatch(
        turnFrames(minionKey('fu-after-key'), 1, [frame({ generated_chunk: 'Done' })], 'agent')
      )
      await flush()
      expect(chat.history).toHaveLength(1)

      // Keying `sent` unblocks appendEntry and triggers the one retry refresh for fu-after-key
      conversationPlacement.keyEntry(CHAT_ID, sent, minionKey('turn-0'))
      await flush()

      expect(api.get).toHaveBeenCalledTimes(2)
      expect(chat.history).toHaveLength(2)
      expect(chat.history[1][0].entryKey).toEqual(minionKey('fu-after-key'))
      sendEnded.unfeed(sent)
    })

    it('POST /stop collects aliased refs into the stop latch and purges held frames', async () => {
      const target = minionEntry('turn-1', { inProgress: true })
      const chat = openMixedChat([[target]])
      conversationPlacement.keyEntry(CHAT_ID, target, minionKey('turn-1-resumed'))
      let resolveRefresh!: (value: unknown) => void
      vi.mocked(api.get).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefresh = resolve
        }) as never
      )
      dispatch(
        turnFrames(minionKey('held-before-stop'), 1, [frame({ generated_chunk: 'x' })], 'agent')
      )

      chatGenerationStore.stopChatGeneration(CHAT_ID)

      expect(conversationStateStore.isStopped(CHAT_ID)).toBe(true)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1')).toBe(true)
      expect(conversationPlacement.isClosedPreStop(CHAT_ID, 'codeminion:turn-1-resumed')).toBe(true)

      resolveRefresh({
        json: async () => ({
          id: CHAT_ID,
          history: [
            {
              historyIndex: 0,
              role: 'assistant',
              message: 'turn-1',
              entryKey: minionKey('turn-1-resumed'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'held',
              entryKey: minionKey('held-before-stop'),
            },
          ],
        }),
      })
      await flush()
      expect(chat.history).toHaveLength(1)
    })

    it('does not reopen entry.inProgress when a held refresh resolves an already-finished follow-up (CR-013)', async () => {
      const target = minionEntry('turn-1', { inProgress: false })
      const chat = openMixedChat([[target]])
      vi.mocked(api.get).mockResolvedValueOnce({
        json: async () => ({
          id: CHAT_ID,
          history: [
            {
              historyIndex: 0,
              role: 'user',
              message: 'Start',
              date: '2026-12-23T10:00:00Z',
              entryKey: minionKey('turn-1'),
            },
            {
              historyIndex: 0,
              role: 'assistant',
              message: 'Started',
              date: '2026-12-23T10:00:01Z',
              in_progress: false,
              entryKey: minionKey('turn-1'),
            },
            {
              historyIndex: 1,
              role: 'assistant',
              message: 'Follow-up complete',
              date: '2026-12-23T10:01:00Z',
              in_progress: false,
              entryKey: minionKey('fu-done'),
            },
          ],
        }),
      } as never)

      dispatch(
        turnFrames(
          minionKey('fu-done'),
          1,
          [frame({ thought: thought('agent:t-done', { message: 'note', in_progress: false }) })],
          'agent'
        )
      )
      await flush()

      expect(chat.history).toHaveLength(2)
      expect(chat.history[1][0].entryKey).toEqual(minionKey('fu-done'))
      expect(chat.history[1][0].inProgress).toBe(false)
    })
  })

  describe('decision cards', () => {
    const gatewayApproval = (id: string) =>
      frame({
        thought: thought(id, {
          author_name: 'Git push',
          interrupted: true,
          in_progress: false,
          message: 'Waiting for your decision',
          metadata: { kind: 'codeminion_approval', approval_id: id },
        }),
      })

    it('a gateway approval waits on the user; a denied decision item settles its card and ends the wait', () => {
      const target = minionEntry('turn-1')
      openMixedChat([[target]])

      dispatch(turnFrames(minionKey('turn-1'), 1, [gatewayApproval('apr-1')], 'gateway'))
      expect(awaitsUser(target)).toBe(true)

      dispatch(decisionItem(minionDecision('apr-1', 'denied')))

      expect(target.thoughts?.[0]).toMatchObject({ interrupted: false, aborted: true })
      expect(awaitsUser(target)).toBe(false)
    })

    it('an agent frame shaped like an approval does not wait on the user', () => {
      const target = minionEntry('turn-1')
      openMixedChat([[target]])

      dispatch(turnFrames(minionKey('turn-1'), 1, [gatewayApproval('agent:fake')], 'agent'))

      expect(awaitsUser(target)).toBe(false)
    })

    it('stays waiting while another gateway approval is pending', () => {
      const target = minionEntry('turn-1')
      openMixedChat([[target]])

      dispatch(
        turnFrames(
          minionKey('turn-1'),
          1,
          [gatewayApproval('apr-1'), gatewayApproval('apr-2')],
          'gateway'
        )
      )
      dispatch(decisionItem(minionDecision('apr-1', 'approved')))
      expect(awaitsUser(target)).toBe(true)

      dispatch(decisionItem(minionDecision('apr-2', 'approved')))
      expect(awaitsUser(target)).toBe(false)
    })
  })
})

describe('workspace hooks of the conversation events', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    client = createEventsClient()
    conversationEventsStore.setClient(client)
    chatGenerationStore.toolCallChoices = {}
    conversationStateStore.byChat = {}
    agentWorkspaceStore.reset()
    vi.spyOn(responseReadyStore, 'markResponseReady').mockImplementation(() => {})
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    vi.restoreAllMocks()
  })

  const codeminionSource = (status: string) => ({ status } as ConversationSourceState)

  const sleeping = () =>
    conversationState('idle', { sources: { codeminion: codeminionSource('sleeping') } })

  it('refetches the open workspace when a turn of its conversation ends on the events stream', async () => {
    const refetch = vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
    agentWorkspaceStore.currentConversationId = CHAT_ID
    const target = entry({ entryKey: key('req-1'), inProgress: true })
    openChat([[target]])

    dispatch(turnFrames(key('req-1'), 1, [frame({ last: true, generated: 'Done.' })]))
    await flush()

    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('does not refetch when the open workspace belongs to another conversation', async () => {
    const refetch = vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
    agentWorkspaceStore.currentConversationId = 'chat-other'
    const target = entry({ entryKey: key('req-1'), inProgress: true })
    openChat([[target]])

    dispatch(turnFrames(key('req-1'), 1, [frame({ last: true, generated: 'Done.' })]))
    await flush()

    expect(refetch).not.toHaveBeenCalled()
  })

  it('keeps the old-runtime lock through the waking and recovering lifecycle', () => {
    openChat([[entry()]])
    conversationStateStore.byChat[CHAT_ID] = sleeping().state
    setOldRuntimeLock(CHAT_ID)

    dispatch(conversationState('idle', { sources: { codeminion: codeminionSource('waking') } }))
    dispatch(conversationState('idle', { sources: { codeminion: codeminionSource('recovering') } }))

    expect(isOldRuntimeLocked(CHAT_ID)).toBe(true)
  })

  it("clears only this chat's old-runtime lock when the session is recovered", () => {
    openChat([[entry()]])
    conversationStateStore.byChat[CHAT_ID] = conversationState('idle', {
      sources: { codeminion: codeminionSource('recovering') },
    }).state
    setOldRuntimeLock(CHAT_ID)
    setOldRuntimeLock('chat-2')

    dispatch(
      conversationState('running', {
        sources: {
          codeminion: {
            status: 'working',
            detail: {
              recovery: {
                snapshot_time: '2026-12-01T08:00:00Z',
                recovered_at: '2026-12-01T09:00:00Z',
              },
            },
          } as unknown as ConversationSourceState,
        },
      })
    )

    expect(isOldRuntimeLocked(CHAT_ID)).toBe(false)
    expect(isOldRuntimeLocked('chat-2')).toBe(true)
  })
})

describe('workspace refresh during and after a turn of the events stream', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    client = createEventsClient()
    conversationEventsStore.setClient(client)
    chatGenerationStore.toolCallChoices = {}
    conversationStateStore.byChat = {}
    agentWorkspaceStore.reset()
    agentWorkspaceStore.currentConversationId = CHAT_ID
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
    vi.useRealTimers()
    vi.restoreAllMocks()
    agentWorkspaceStore.reset()
  })

  it('refetches at once for a batch and once more at the window end for the batches inside it (AC11)', () => {
    const refetch = vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
    openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])

    dispatch(turnFrames(key('req-1'), 1, [frame({ frame_id: 'f1', generated_chunk: 'a' })]))
    // f1 again: the send stream may have brought it first, so only f2 is fresh
    dispatch(
      turnFrames(key('req-1'), 2, [
        frame({ frame_id: 'f1', generated_chunk: 'a' }),
        frame({ frame_id: 'f2', generated_chunk: 'b' }),
      ])
    )
    dispatch(turnFrames(key('req-1'), 3, [frame({ frame_id: 'f3', generated_chunk: 'c' })]))
    expect(refetch).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(2000)
    expect(refetch).toHaveBeenCalledTimes(2)
  })

  it('a failed turn ends on the events stream with one refetch at once', () => {
    const refetch = vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
    openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])

    dispatch(
      turnFrames(key('req-1'), 1, [frame({ frame_id: 'f1', last: true, execution_error: 'boom' })])
    )

    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('frames of another chat take no window: the open chat refetches at once on its next batch', () => {
    const refetch = vi.spyOn(agentWorkspaceStore, 'refetch').mockResolvedValue()
    agentWorkspaceStore.currentConversationId = 'chat-other'
    openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])

    dispatch(turnFrames(key('req-1'), 1, [frame({ frame_id: 'f1', generated_chunk: 'a' })]))
    dispatch(turnFrames(key('req-1'), 2, [frame({ frame_id: 'f2', generated_chunk: 'b' })]))
    expect(refetch).not.toHaveBeenCalled()

    agentWorkspaceStore.currentConversationId = CHAT_ID
    dispatch(turnFrames(key('req-1'), 3, [frame({ frame_id: 'f3', generated_chunk: 'c' })]))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})

describe('a history read with a cursor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }] as never
    appInfoStore.isConfigFetched = true
    client = createEventsClient()
    conversationEventsStore.setClient(client)
  })

  it('keeps the open turn the history gave when the stream continues after the cursor, with no hand-made coverage mark', () => {
    const target = entry({ entryKey: key('req-1'), inProgress: true, response: 'Hel' })
    const chat = openChat([[target]])
    conversationEventsStore.attach(chat, 'cursor-1')

    dispatch(turnFrames(key('req-1'), 5, [frame({ generated_chunk: 'lo' })]))

    expect(target.response).toBe('Hello')
    expect(target.inProgress).toBe(true)
  })

  it('keeps the content a stream-appended entry got when a resync listens again after its cursor', async () => {
    const mine = entry({ entryKey: key('req-1'), response: 'Mine' })
    const chat = openChat([[mine]])
    const listen = vi.spyOn(conversationEventsStore, '_listen')
    conversationEventsStore.attach(chat)
    const listener = listen.mock.calls[0][0]
    vi.mocked(api.get).mockResolvedValueOnce({
      json: async () => ({
        id: CHAT_ID,
        conversation_name: 'Chat',
        history: [
          { historyIndex: 0, message: 'Go', date: '2026-12-03T10:00:00Z', entryKey: key('req-1') },
          {
            historyIndex: 0,
            message: 'Mine',
            date: '2026-12-03T10:00:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: key('req-1'),
          },
          { historyIndex: 1, message: 'Go', date: '2026-12-03T10:01:00Z', entryKey: key('req-o') },
          {
            historyIndex: 1,
            message: 'Hel',
            date: '2026-12-03T10:01:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: key('req-o'),
            in_progress: true,
          },
        ],
      }),
    } as never)
    dispatch(turnFrames(key('req-o'), 1, [frame({ generated_chunk: 'Hel' })]))
    await flush()
    const appended = chat.history[1][0]
    expect(appended.response).toBe('Hel')

    listener.lastEventId = 'cursor-9'
    client.state.mockResolvedValue(conversationState('running'))
    conversationEventsStore._resync(listener)
    await vi.waitFor(() => expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(true))
    expect(conversationEventsStore.lastEventId(CHAT_ID)).toBe('cursor-9')

    dispatch(turnFrames(key('req-o'), 2, [frame({ generated_chunk: 'lo' })]))

    expect(appended.response).toBe('Hello')
    listen.mockRestore()
    conversationEventsStore.detach(CHAT_ID)
  })

  it('opens the stream with the cursor and keeps the approvals of the history after attach', async () => {
    const target = entry({ entryKey: key('req-1'), inProgress: true })
    const chat = openChat([[target]])
    conversationEventsStore.detach(chat.id)
    client.state.mockResolvedValue(conversationState('running'))
    const approval = assistantDecision('step-1', 'pending')

    await conversationEventsStore.refreshState(chat, { cursor: 'cursor-1', approvals: [approval] })

    expect(client.events).toHaveBeenCalledWith(CHAT_ID, 'cursor-1', expect.any(AbortSignal))
    expect(pendingDecisionsStore.list(CHAT_ID)).toEqual([approval])
    conversationEventsStore.detach(chat.id)
  })

  it('shows the approval from the history while the state read is still out', async () => {
    const chat = openChat([[entry({ entryKey: key('req-1'), inProgress: true })]])
    conversationEventsStore.detach(chat.id)
    let finishRead = (_: unknown) => {}
    client.state.mockReturnValue(
      new Promise((resolve) => {
        finishRead = resolve
      })
    )
    const approval = assistantDecision('step-1', 'pending')

    const refreshed = conversationEventsStore.refreshState(chat, {
      cursor: 'cursor-1',
      approvals: [approval],
    })

    expect(pendingDecisionsStore.list(CHAT_ID)).toEqual([approval])
    // The read ends here, so no request or retry outlives the test
    mockChatsStore.currentChat = null
    finishRead(conversationState('idle'))
    await refreshed
  })

  it('clears a freshly appended follow-up entry even when the stream holds a cursor so held frames never duplicate thoughts/text (High 2)', async () => {
    const initial = entry({ entryKey: key('turn-0'), inProgress: false, historyIndex: 0 })
    const chat = openChat([[initial]])
    // Attach WITH a cursor (normal idle CodeMinion tab state)
    conversationEventsStore.attach(chat, 'cursor-1')

    // Backend materializer returns the new follow-up already populated with the initial thought & chunk
    vi.mocked(api.get).mockResolvedValueOnce({
      json: async () => ({
        id: CHAT_ID,
        conversation_name: 'Chat',
        history: [
          {
            historyIndex: 0,
            role: 'user',
            message: 'hi',
            date: '2026-12-03T10:00:00Z',
            executionId: null,
          },
          {
            historyIndex: 0,
            role: 'assistant',
            message: 'started',
            date: '2026-12-03T10:00:01Z',
            assistantId: ASSISTANT_ID,
            entryKey: key('turn-0'),
            executionId: null,
          },
          {
            historyIndex: 1,
            role: 'assistant',
            message: 'Follow-up text',
            date: '2026-12-03T10:01:00Z',
            assistantId: ASSISTANT_ID,
            entryKey: key('fu-1'),
            in_progress: true,
            executionId: null,
            thoughts: [
              {
                id: 'agent:think-1',
                author_name: 'Thinking',
                message: 'Inspecting output',
                in_progress: true,
              },
            ],
          },
        ],
      }),
    } as never)

    // Held live frames arrive starting from the beginning of the follow-up turn
    dispatch(
      turnFrames(
        key('fu-1'),
        1,
        [
          frame({
            thought: thought('agent:think-1', {
              author_name: 'Thinking',
              message: 'Inspecting output',
              in_progress: true,
            }),
          }),
          frame({ generated_chunk: 'Follow-up text' }),
        ],
        'agent'
      )
    )
    await flush()

    expect(chat.history).toHaveLength(2)
    const followUp = chat.history[1][0]
    expect(followUp.entryKind).toBe('assistant_only')
    expect(followUp.response).toBe('Follow-up text')
    expect(followUp.thoughts?.[0].message).toBe('Inspecting output')
  })
})
