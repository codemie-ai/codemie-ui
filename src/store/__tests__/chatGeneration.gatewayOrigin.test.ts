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
import type { ChatMessage, Conversation, Thought } from '@/types/entity/conversation'
import { GatewaySummaryRow, groupGatewayChildren, isGatewaySummary } from '@/utils/gatewayGrouping'
import Stream from '@/utils/stream'

import {
  conversationState,
  createEventsClient,
  frame,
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

const CHAT_ID = 'chat-1'
const ASSISTANT_ID = 'asst-1'
const REF = { kind: 'codeminion', ref: 't-1' }
// The backend places setup-time records of a host no repository owns under the run's top step
const SCRIPT = 'setup'
const HOST = 'https://registry.npmjs.org'

let client: ReturnType<typeof createEventsClient>

const sentEntry = (): ChatMessage => {
  const message = {
    role: 'User',
    request: 'Go',
    createdAt: '2026-12-03T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMINION },
    executionId: null,
    inProgress: true,
    stream: new Stream(),
  } as unknown as ChatMessage
  const chat = {
    id: CHAT_ID,
    history: [[message]],
    assistantIds: [ASSISTANT_ID],
    assistantData: [{ id: ASSISTANT_ID, name: 'Assistant', type: AssistantType.CODEMINION }],
  } as unknown as Conversation
  mockChatsStore.currentChat = chat
  mockChatsStore.openedChatsHistory = [chat]
  return chat.history[0][0]
}

const send = (message: ChatMessage, frames: object[]) =>
  chatGenerationStore._handleChunk(
    message,
    frames.map((item) => JSON.stringify(item)).join('\n'),
    CHAT_ID
  )

const setupStep = () =>
  frame({
    thought: thought(SCRIPT, {
      author_name: 'Setup',
      author_type: 'System',
      parent_id: null,
    }),
  })

const gatewayFrame = (n: number, line: string, mark = '✓', parentId: string | null = SCRIPT) =>
  frame({
    frame_id: `gw:${n}`,
    thought: thought(`gw:${n}`, {
      author_name: `Gateway ${mark}`,
      message: `\`${line}\``,
      in_progress: false,
      parent_id: parentId,
      metadata: { kind: 'gateway_verified' },
    }),
  })

const allow = (n: number) => gatewayFrame(n, `GET ${HOST}/pkg-${n}`)

const find = (thoughts: Thought[], id: string): Thought | undefined =>
  thoughts.flatMap((t) => [t, ...(t.children ?? [])]).find((t) => t.id === id)

const attachAndDispatch = (frames: ReturnType<typeof frame>[]) => {
  conversationEventsStore.attach(mockChatsStore.currentChat)
  // The events stream replays the turn from its start: the setup step first, then the records
  conversationEventsStore._dispatch(
    CHAT_ID,
    turnFrames(REF, 2, [{ ...setupStep(), frame_id: 'setup:0' }, ...frames], 'gateway')
  )
}

// An open connection reloads the chat after 45 s of silence, in the middle of a later test file.
afterEach(() => conversationEventsStore.detach(CHAT_ID))

describe('gateway frames in the tab that sent the message', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
  })

  it('draws a gateway row only from the events stream, with the gateway origin', async () => {
    const message = sentEntry()
    const rows = [allow(1), allow(2)]

    // The send stream carries the gateway frames too, without an origin
    await send(message, [{ ...setupStep(), history_ref: REF }, ...rows])
    expect(find(message.thoughts ?? [], 'gw:1')).toBeUndefined()

    attachAndDispatch(rows)

    const row = find(message.thoughts ?? [], 'gw:1')
    expect(row).toMatchObject({ source: 'gateway', parent_id: SCRIPT })
    expect(message.thoughts?.find((t) => t.id === SCRIPT)?.children?.map((c) => c.id)).toEqual([
      'gw:1',
      'gw:2',
    ])
  })

  it('leaves approval cards and refusals to the events stream as well', async () => {
    const message = sentEntry()
    const card = frame({
      frame_id: 'apr-1',
      thought: thought('apr-1', { metadata: { kind: 'codeminion_approval' } }),
    })
    const refusal = frame({
      frame_id: 'llm:1',
      thought: thought('llm:1', { metadata: { kind: 'llm_refused' } }),
    })

    await send(message, [card, refusal, frame({ thought: thought('t-9') })])

    expect(message.thoughts?.map((t) => t.id)).toEqual(['t-9'])
  })

  it('never lets an agent frame take a gateway row', async () => {
    const message = sentEntry()
    await send(message, [{ ...setupStep(), history_ref: REF }])
    attachAndDispatch([allow(1)])
    conversationEventsStore._dispatch(
      CHAT_ID,
      turnFrames(
        REF,
        3,
        [frame({ frame_id: 'a-1', thought: thought('gw:1', { message: 'x' }) })],
        'agent'
      )
    )

    expect(find(message.thoughts ?? [], 'gw:1')).toMatchObject({ source: 'gateway' })
  })
})

describe('a Setup script step with many allowed reads on one host', () => {
  const summariesOf = (message: ChatMessage) => {
    const step = message.thoughts!.find((t) => t.id === SCRIPT)!
    return groupGatewayChildren(step.children ?? [], SCRIPT)
  }

  const build = () => {
    const message = sentEntry()
    const reads = Array.from({ length: 600 }, (_, i) => allow(i + 1))
    const rest = [
      gatewayFrame(601, `GET ${HOST}/blocked`, '✗'),
      gatewayFrame(602, `GET ${HOST}/blocked-2`, '✗'),
      gatewayFrame(603, `POST ${HOST}/-/npm/v1/security/advisories/bulk`),
      gatewayFrame(604, 'GET /relative/path'),
    ]
    return { message, frames: [...reads, ...rest] }
  }

  it('folds the reads in the sending tab and after a reload alike, the rest staying rows', async () => {
    const { message, frames } = build()
    await send(message, [{ ...setupStep(), history_ref: REF }, ...frames])
    attachAndDispatch(frames)

    const rows = summariesOf(message)
    const summary = rows.find(isGatewaySummary) as GatewaySummaryRow
    expect(summary).toMatchObject({ host: 'registry.npmjs.org', count: 600, denied: 2 })
    const single = rows.filter((r) => !isGatewaySummary(r)).map((r) => (r as Thought).id)
    expect(single).toEqual(['gw:601', 'gw:602', 'gw:603', 'gw:604'])
  })

  it('keeps the setup steps beside the folded summary as rows', async () => {
    const { message, frames } = build()
    const npmStep = frame({
      thought: thought('setup:script', {
        author_name: 'npm install',
        author_type: 'System',
        parent_id: SCRIPT,
      }),
    })
    await send(message, [{ ...setupStep(), history_ref: REF }, npmStep])
    attachAndDispatch([npmStep, ...frames])

    const rows = summariesOf(message)
    expect(rows.filter(isGatewaySummary)).toHaveLength(1)
    expect(rows.some((r) => !isGatewaySummary(r) && r.id === 'setup:script')).toBe(true)
  })
})
