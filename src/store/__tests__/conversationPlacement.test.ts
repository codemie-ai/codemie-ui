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

import { describe, it, expect, beforeEach, vi } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import type { ChatMessage, Conversation, HistoryRef } from '@/types/entity/conversation'
import type { ConversationState } from '@/types/entity/conversationStream'
import api from '@/utils/api'

import { appliedFrames, conversationPlacement } from '../conversationPlacement'
import { sendEnded } from '../conversationStream'

const mockChatsStore = vi.hoisted(() => ({
  openedChatsHistory: [] as any[],
  currentChat: null as any,
  getChat: vi.fn(),
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/utils/api', () => ({
  default: { delete: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn(), stream: vi.fn() },
  ABORT_ERROR: 'AbortError',
}))

const ASSISTANT_ID = 'asst-1'

let chatSeq = 0
const nextChatId = () => {
  chatSeq += 1
  return `chat-${chatSeq}`
}

const key = (ref: string, kind: HistoryRef['kind'] = 'assistant'): HistoryRef => ({ kind, ref })

const message = (fields: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    request: 'hi',
    createdAt: '2026-12-03T10:00:00Z',
    assistantId: ASSISTANT_ID,
    assistant: {},
    executionId: null,
    ...fields,
  } as ChatMessage)

const openChat = (id: string, history: ChatMessage[][]): Conversation => {
  const chat = {
    id,
    history,
    assistantData: [{ id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMIE }],
  } as unknown as Conversation
  mockChatsStore.openedChatsHistory.push(chat)
  return chat
}

const backendItem = (historyIndex: number, entryKey: HistoryRef | null, role: 'user' | 'ai') => ({
  historyIndex,
  message: role === 'user' ? 'hi' : 'answer',
  date: '2026-12-03T10:00:00Z',
  assistantId: role === 'ai' ? ASSISTANT_ID : undefined,
  executionId: null,
  entryKey,
})

/** GET …/conversations/{id} answering with the given entry keys, one per history index */
const mockRefresh = (id: string, keys: (HistoryRef | null)[]) => {
  const history = keys.flatMap((k, i) => [backendItem(i, k, 'user'), backendItem(i, k, 'ai')])
  vi.mocked(api.get).mockResolvedValueOnce({
    json: async () => ({ id, conversation_name: 'Chat', history, assistant_ids: [] }),
  } as Response)
}

const state = (reply: string): ConversationState => ({
  reply,
  can_stop: reply === 'running',
  input: 'message',
  sources: {},
})

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

describe('conversationPlacement', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.openedChatsHistory = []
    mockChatsStore.currentChat = null
  })

  it('places a frame under the entry whose entryKey equals its history_ref', () => {
    const id = nextChatId()
    const first = message({ entryKey: key('a') })
    const second = message({ entryKey: key('b') })
    openChat(id, [[first], [second]])

    expect(conversationPlacement.place(id, key('b'), vi.fn())).toEqual({
      status: 'placed',
      entry: second,
    })
    expect(conversationPlacement.place(id, key('a'), vi.fn())).toEqual({
      status: 'placed',
      entry: first,
    })
    expect(api.get).not.toHaveBeenCalled()
  })

  it('has no waiting mark: an unkeyed entry never adopts an unmatched key, the key is held', async () => {
    const id = nextChatId()
    const sent = message({ entryKey: null, request: 'mine' })
    openChat(id, [[sent]])

    expect('markWaiting' in conversationPlacement).toBe(false)
    expect('noteSendFrames' in conversationPlacement).toBe(false)
    mockRefresh(id, [null])
    expect(conversationPlacement.place(id, key('theirs'), vi.fn())).toEqual({ status: 'held' })
    await flush()

    expect(sent.entryKey).toBeNull()
  })

  it("keeps another tab's key off the paused entry, refreshes keys in place once and applies held frames after it (AC15)", async () => {
    const id = nextChatId()
    const paused = message({ entryKey: key('paused') })
    const otherTab = message({ entryKey: null })
    openChat(id, [[paused], [otherTab]])

    mockRefresh(id, [key('paused'), key('other-tab')])
    const applied: string[] = []
    expect(conversationPlacement.place(id, key('other-tab'), () => applied.push('f1'))).toEqual({
      status: 'held',
    })
    expect(conversationPlacement.place(id, key('other-tab'), () => applied.push('f2'))).toEqual({
      status: 'held',
    })
    expect(applied).toEqual([])

    await flush()

    expect(api.get).toHaveBeenCalledTimes(1)
    expect(api.get).toHaveBeenCalledWith(`v1/conversations/${id}`)
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(paused.entryKey).toEqual(key('paused'))
    expect(otherTab.entryKey).toEqual(key('other-tab'))
    expect(applied).toEqual(['f1', 'f2'])
    expect(conversationPlacement.place(id, key('other-tab'), vi.fn())).toEqual({
      status: 'placed',
      entry: otherTab,
    })
  })

  it("appends another tab's entry the refresh finds but this tab has not loaded, then applies its frames (AC15)", async () => {
    const id = nextChatId()
    const paused = message({ entryKey: key('paused') })
    const chat = openChat(id, [[paused]])

    mockRefresh(id, [key('paused'), key('other-tab')])
    const apply = vi.fn()
    expect(conversationPlacement.place(id, key('other-tab'), apply)).toEqual({ status: 'held' })
    await flush()

    expect(chat.history).toHaveLength(2)
    const appended = chat.history[1].find((item) => item.entryKey?.ref === 'other-tab')
    expect(appended).toBeDefined()
    expect(paused.entryKey).toEqual(key('paused'))
    expect(apply).toHaveBeenCalledWith(appended)
    expect(mockChatsStore.getChat).not.toHaveBeenCalled()
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(conversationPlacement.place(id, key('other-tab'), vi.fn())).toEqual({
      status: 'placed',
      entry: appended,
    })
  })

  it('does not copy a refreshed key onto an entry at the same position holding another request', async () => {
    const id = nextChatId()
    const mine = message({ entryKey: key('mine'), request: 'mine' })
    const unkeyed = message({ entryKey: null, request: 'also mine' })
    openChat(id, [[mine], [unkeyed]])

    mockRefresh(id, [key('theirs'), key('theirs-2')])
    expect(conversationPlacement.place(id, key('theirs'), vi.fn())).toEqual({ status: 'held' })
    await flush()

    expect(mine.entryKey).toEqual(key('mine'))
    expect(unkeyed.entryKey).toBeNull()
  })

  it('marks an entry the refresh appended, and no entry it only re-keyed', async () => {
    const id = nextChatId()
    const paused = message({ entryKey: key('paused') })
    const chat = openChat(id, [[paused]])

    mockRefresh(id, [key('resumed'), key('other-tab')])
    mockRefresh(id, [key('resumed'), key('other-tab')])
    conversationPlacement.place(id, key('resumed'), vi.fn())
    conversationPlacement.place(id, key('other-tab'), vi.fn())
    await flush()

    expect(conversationPlacement.wasAppended(paused)).toBe(false)
    expect(conversationPlacement.wasAppended(chat.history[1][0])).toBe(true)
  })

  it('replaces the paused entry key with the refreshed one (resumed pause, AC5)', async () => {
    const id = nextChatId()
    const paused = message({ entryKey: key('paused') })
    openChat(id, [[paused]])

    mockRefresh(id, [key('resumed')])
    const apply = vi.fn()
    expect(conversationPlacement.place(id, key('resumed'), apply)).toEqual({ status: 'held' })
    await flush()

    expect(paused.entryKey).toEqual(key('resumed'))
    expect(apply).toHaveBeenCalledWith(paused)
  })

  it('refreshes at most once per key, retries once at the next state change, then drops', async () => {
    const id = nextChatId()
    openChat(id, [[message({ entryKey: key('a') })]])

    mockRefresh(id, [key('a')])
    const apply = vi.fn()
    expect(conversationPlacement.place(id, key('ghost'), apply)).toEqual({ status: 'held' })
    await flush()
    expect(conversationPlacement.place(id, key('ghost'), apply)).toEqual({ status: 'held' })
    await flush()
    expect(api.get).toHaveBeenCalledTimes(1)

    conversationPlacement.onState(id, state('running'))
    expect(apply).not.toHaveBeenCalled()
    expect(conversationPlacement.place(id, key('ghost'), apply)).toEqual({ status: 'dropped' })
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('applies held frames at the retry when the key has matched by then', async () => {
    const id = nextChatId()
    const later = message({ entryKey: null })
    openChat(id, [[message({ entryKey: key('a') })], [later]])

    mockRefresh(id, [key('a'), null])
    const apply = vi.fn()
    expect(conversationPlacement.place(id, key('late'), apply)).toEqual({ status: 'held' })
    await flush()
    expect(apply).not.toHaveBeenCalled()

    later.entryKey = key('late')
    conversationPlacement.onState(id, state('running'))
    expect(apply).toHaveBeenCalledWith(later)
  })
})

describe('conversationPlacement.keyEntry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.openedChatsHistory = []
    mockChatsStore.currentChat = null
  })

  it('keys the entry and releases the frames held for its ref onto it', async () => {
    const id = nextChatId()
    const sent = message({ entryKey: null, request: 'mine' })
    openChat(id, [[sent]])
    mockRefresh(id, [null])
    const apply = vi.fn()
    expect(conversationPlacement.place(id, key('mine'), apply)).toEqual({ status: 'held' })

    expect(conversationPlacement.keyEntry(id, sent, key('mine'))).toBe(true)

    expect(sent.entryKey).toEqual(key('mine'))
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith(sent)
    await flush()
    expect(apply).toHaveBeenCalledTimes(1)
    expect(conversationPlacement.place(id, key('mine'), vi.fn())).toEqual({
      status: 'placed',
      entry: sent,
    })
  })

  it('refuses a ref another entry already holds', () => {
    const id = nextChatId()
    const other = message({ entryKey: key('taken') })
    const sent = message({ entryKey: null })
    openChat(id, [[other], [sent]])

    expect(conversationPlacement.keyEntry(id, sent, key('taken'))).toBe(false)

    expect(sent.entryKey).toBeNull()
    expect(other.entryKey).toEqual(key('taken'))
  })

  it('replaces the key the entry already holds (a decision resumes the turn)', () => {
    const id = nextChatId()
    const paused = message({ entryKey: key('paused') })
    openChat(id, [[paused]])

    expect(conversationPlacement.keyEntry(id, paused, key('resumed'))).toBe(true)

    expect(paused.entryKey).toEqual(key('resumed'))
  })

  it('appends no fetched entry while a send feeds an unkeyed entry; its frames land once it is keyed', async () => {
    const id = nextChatId()
    const sent = message({ entryKey: null, request: 'mine' })
    const chat = openChat(id, [[sent]])
    sendEnded.feed(sent)
    mockRefresh(id, [key('mine')])
    const apply = vi.fn()

    expect(conversationPlacement.place(id, key('mine'), apply)).toEqual({ status: 'held' })
    await flush()

    expect(chat.history).toHaveLength(1)
    expect(apply).not.toHaveBeenCalled()

    conversationPlacement.keyEntry(id, sent, key('mine'))

    expect(apply).toHaveBeenCalledWith(sent)
    expect(chat.history).toHaveLength(1)
    sendEnded.unfeed(sent)
  })
})

describe('appliedFrames', () => {
  const idFrame = (frameId: string | undefined) =>
    ({
      frame_id: frameId,
      generated_chunk: 'x',
      thought: null,
      generated: null,
      last: false,
    } as never)

  it('takes a repeated frame_id once per entry, whichever entry already holds it', () => {
    const first = message()
    const second = message()

    expect(
      appliedFrames.take(first, [idFrame('f1'), idFrame('f1')], { requireId: true })
    ).toHaveLength(1)
    expect(appliedFrames.take(first, [idFrame('f1')], { requireId: false })).toHaveLength(0)
    expect(appliedFrames.take(second, [idFrame('f1')], { requireId: true })).toHaveLength(1)
    expect(appliedFrames.has(first, 'f1')).toBe(true)
    expect(appliedFrames.has(first, 'f2')).toBe(false)
    expect(appliedFrames.has(first, null)).toBe(false)
  })

  it('keeps an id-less frame only when no id is required, and marks the entry as having seen one', () => {
    const entry = message()

    expect(appliedFrames.take(entry, [idFrame(undefined)], { requireId: true })).toHaveLength(0)
    expect(appliedFrames.sawIdless(entry)).toBe(false)
    expect(appliedFrames.take(entry, [idFrame(undefined)], { requireId: false })).toHaveLength(1)
    expect(appliedFrames.sawIdless(entry)).toBe(true)
  })

  it('forgets the ids and the id-less mark of an entry', () => {
    const entry = message()
    appliedFrames.take(entry, [idFrame('f1'), idFrame(undefined)], { requireId: false })

    appliedFrames.forget(entry)

    expect(appliedFrames.sawIdless(entry)).toBe(false)
    expect(appliedFrames.take(entry, [idFrame('f1')], { requireId: true })).toHaveLength(1)
  })
})
