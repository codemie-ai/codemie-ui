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

import { appInfoStore } from '@/store/appInfo'
import { chatGenerationStore } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { conversationEventsStore } from '@/store/conversationEvents'
import { matchDecision, pendingDecisionsStore } from '@/store/conversationStream'
import type { Conversation } from '@/types/entity/conversation'
import type { PendingDecision } from '@/types/entity/conversationStream'
import api from '@/utils/api'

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
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))

const CHAT_ID = 'chat-1'
const ASSISTANT_ID = 'asst-1'

/** A conversation whose assistant reply is still being generated */
const generatingChat = {
  id: CHAT_ID,
  conversation_name: 'Chat',
  folder: '',
  assistant_ids: [ASSISTANT_ID],
  initial_assistant_id: ASSISTANT_ID,
  assistant_data: [{ assistant_id: ASSISTANT_ID, assistant_name: 'Helper' }],
  history: [
    {
      role: 'User',
      message: 'Explain SSE',
      historyIndex: 0,
      executionId: null,
      date: '2026-12-02T10:00:00.000Z',
    },
    {
      role: 'Assistant',
      message: '',
      historyIndex: 0,
      assistantId: ASSISTANT_ID,
      in_progress: true,
      executionId: null,
      date: '2026-12-02T10:00:01.000Z',
    },
  ],
}

const decision: PendingDecision = {
  item_id: 'assistant:1',
  requested_by: { kind: 'assistant', id: ASSISTANT_ID, name: 'Helper' },
  card: { pending_tool_call_id: 'call-1', tool_name: 'search', tool_args: {} },
  state: 'pending',
  updated_at: '2026-12-02T10:00:02.000Z',
}

/** The events stream: an assistant conversation carries only its decisions there */
const eventsResponse = () =>
  new Response(
    `retry: 60000\n\nevent: decision\ndata: ${JSON.stringify({
      type: 'decision',
      item: decision,
    })}\nid: cur-1\n\n`
  )

const currentChat = () => chatsStore.currentChat as Conversation

const stateItem = (reply: string) => ({
  type: 'conversation_state',
  state: { reply, can_stop: reply === 'running', input: '', sources: {} },
})

describe('opening a conversation while an assistant reply is generating', () => {
  const events = vi.fn()
  const state = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    chatsStore.openedChatsHistory = []
    appInfoStore.isConfigFetched = true
    chatsStore.currentChat = null
    chatGenerationStore.chatAbortControllers = {}
    events.mockImplementation(async () => eventsResponse())
    state.mockResolvedValue(stateItem('waiting'))
    conversationEventsStore.setClient({ events, state, decide: vi.fn(), stop: vi.fn() })
    vi.mocked(api.get).mockImplementation(async (url: string) =>
      url === `v1/conversations/${CHAT_ID}`
        ? ({ json: async () => structuredClone(generatingChat) } as never)
        : ({ json: async () => [] } as never)
    )
  })

  afterEach(() => {
    conversationEventsStore.detach(CHAT_ID)
  })

  it('opens an idle chat with one state read and no events request', async () => {
    state.mockResolvedValue(stateItem('idle'))

    await chatsStore.getChat(CHAT_ID)

    await vi.waitFor(() => expect(state).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(state).toHaveBeenCalledWith(CHAT_ID, expect.any(AbortSignal))
    expect(events).not.toHaveBeenCalled()
    expect(conversationEventsStore.isAttached(CHAT_ID)).toBe(false)
  })

  it('opens from history and the events stream alone: no request to a conversation /stream route', async () => {
    await chatsStore.getChat(CHAT_ID)

    await vi.waitFor(() => expect(events).toHaveBeenCalledTimes(1))
    expect(state).toHaveBeenCalledTimes(1)
    expect(events).toHaveBeenCalledWith(CHAT_ID, null, expect.any(AbortSignal))
    expect(api.stream).not.toHaveBeenCalled()
    expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).not.toContain(
      `v1/conversations/${CHAT_ID}/stream`
    )
    expect(currentChat().history).toHaveLength(1)
    expect(currentChat().history[0]).toHaveLength(1)
    // The events stream brought the pause's decision
    await vi.waitFor(() => expect(pendingDecisionsStore.list(CHAT_ID)).toEqual([decision]))
  })
})

describe('matchDecision binds each waiting card to its own open item', () => {
  const card = (id: string, name = 'search', args: object = { q: 'x' }) =>
    ({ id, author_name: name, input_text: JSON.stringify(args) } as never)
  const item = (
    itemId: string,
    callId: string,
    name = 'search',
    args: Record<string, unknown> = { q: 'x' }
  ): PendingDecision => ({
    ...decision,
    item_id: itemId,
    card: { pending_tool_call_id: callId, tool_name: name, tool_args: args },
  })
  const itemIdOf = (items: PendingDecision[], waiting: never[], step: never) =>
    matchDecision(items, waiting, step)?.item_id ?? null

  it('gives a card without an exact item its own item, not the exact item of a later card', () => {
    const [a, b] = [card('call-a'), card('call-b')]
    const items = [item('item-b', 'call-b'), item('item-a', 'orphan-run-id')]

    expect(itemIdOf(items, [a, b], a)).toBe('item-a')
    expect(itemIdOf(items, [a, b], b)).toBe('item-b')
  })

  it('offers no controls to two interchangeable unmatched cards with two leftover items', () => {
    const [a, b] = [card('call-a'), card('call-b')]
    const items = [item('item-1', 'orphan-1'), item('item-2', 'orphan-2')]

    expect(itemIdOf(items, [a, b], a)).toBeNull()
    expect(itemIdOf(items, [a, b], b)).toBeNull()
  })

  it('pairs a distinct card with its item and leaves two interchangeable cards without one', () => {
    const [d, a, b] = [card('call-d', 'fetch', { u: 1 }), card('call-a'), card('call-b')]
    const items = [
      item('item-1', 'orphan-1'),
      item('item-2', 'orphan-2'),
      item('item-d', 'orphan-d', 'fetch', { u: 1 }),
    ]

    expect(itemIdOf(items, [d, a, b], d)).toBe('item-d')
    expect(itemIdOf(items, [d, a, b], a)).toBeNull()
    expect(itemIdOf(items, [d, a, b], b)).toBeNull()
  })

  it('pairs a card with its item when the stored arguments list their keys in another order', () => {
    const step = card('run-thought-id', 'Web Scrapper', {
      url: 'https://example.com',
      extract_images: false,
      extract_links: true,
      nested: { b: 2, a: 1 },
    })
    const stored = item('item-w', 'call-w', 'web_scrapper', {
      url: 'https://example.com',
      extract_links: true,
      extract_images: false,
      nested: { a: 1, b: 2 },
    })
    stored.card = { ...stored.card, display_name: 'Web Scrapper' }

    expect(itemIdOf([stored], [step], step)).toBe('item-w')
  })

  it('keeps a card without an item when its arguments differ in a value', () => {
    const step = card('run-thought-id', 'search', { q: 'x', page: 1 })

    expect(
      itemIdOf([item('item-1', 'call-1', 'search', { page: 2, q: 'x' })], [step], step)
    ).toBeNull()
  })
})
