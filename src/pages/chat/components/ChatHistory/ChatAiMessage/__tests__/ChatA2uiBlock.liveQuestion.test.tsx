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

import { act, render, screen } from '@testing-library/react'
import { FC } from 'react'
import { useSnapshot } from 'valtio'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { A2UI_PROTOCOL_VERSION, CATALOG_ID } from '@/a2ui/config'
import { AssistantType } from '@/constants/assistants'
import { ChatContext, type ChatContextValue } from '@/pages/chat/hooks/useChatContext'
import { chatGenerationStore } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { conversationEventsStore } from '@/store/conversationEvents'
import type { ChatMessage, Conversation } from '@/types/entity/conversation'
import Stream from '@/utils/stream'

import {
  conversationState,
  createEventsClient,
  frame,
  turnFrames,
} from '../../../../../../store/__tests__/fixtures/conversationFeed'
import ChatA2uiBlock from '../ChatA2uiBlock'

// Valtio's notifications are not what is under test: the snapshot is the live store itself and each
// step re-renders explicitly, so the render reads exactly what the frames and states left behind
vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  proxy: <T,>(value: T) => value,
  useSnapshot: <T,>(value: T) => value,
  subscribe: vi.fn(() => () => undefined),
}))
vi.mock('@/store/chats', () => ({
  chatsStore: {
    currentChat: null as unknown,
    openedChatsHistory: [] as unknown[],
    chats: [] as unknown[],
    getChat: vi.fn(),
    updateChatListItem: vi.fn(),
    refreshTurnFiles: vi.fn(() => Promise.resolve()),
  },
}))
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
const SURFACE = 'q1'

const store = chatsStore as unknown as { currentChat: Conversation; openedChatsHistory: unknown[] }

const questionEnvelopes = [
  { version: A2UI_PROTOCOL_VERSION, createSurface: { surfaceId: SURFACE, catalogId: CATALOG_ID } },
  {
    version: A2UI_PROTOCOL_VERSION,
    updateComponents: {
      surfaceId: SURFACE,
      components: [
        { id: 'root', component: 'Column', children: ['q0', 'answer'] },
        { id: 'q0', component: 'TextField', label: 'Repo', value: { path: '/answers/0' } },
        { id: 'answer', component: 'Button', child: 'lbl', action: { event: { name: 'answer' } } },
        { id: 'lbl', component: 'Text', text: 'Answer' },
      ],
    },
  },
]

const CHAT_CONTEXT = { isSharedPage: false } as ChatContextValue

const Harness: FC = () => {
  const snapshot = useSnapshot(chatsStore) as unknown as typeof store
  const { history } = snapshot.currentChat
  const historyIndex = history.length - 1
  const messageIndex = history[historyIndex].length - 1
  return (
    <ChatContext.Provider value={CHAT_CONTEXT}>
      <ChatA2uiBlock
        message={history[historyIndex][messageIndex]}
        indexes={{ historyIndex, messageIndex }}
        isFormEditing={false}
        onSubmitted={() => undefined}
      />
    </ChatContext.Provider>
  )
}

const entry = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    request: 'Go',
    createdAt: '2026-12-03T10:00:00.000Z',
    assistantId: ASSISTANT_ID,
    assistant: { id: ASSISTANT_ID, name: 'Minion', type: AssistantType.CODEMINION },
    executionId: null,
    inProgress: true,
    stream: new Stream(),
    ...overrides,
  } as unknown as ChatMessage)

const openChat = (history: ChatMessage[][]) => {
  const chat = {
    id: CHAT_ID,
    history,
    assistantIds: [ASSISTANT_ID],
    assistantData: [{ id: ASSISTANT_ID, name: 'Minion', type: AssistantType.CODEMINION }],
  } as unknown as Conversation
  store.currentChat = chat
  store.openedChatsHistory = [chat]
  conversationEventsStore.attach(store.currentChat)
  // the entry as the app holds it: through the store's proxy, so its changes notify
  return store.currentChat.history.at(-1)!.at(-1)!
}

let view: ReturnType<typeof render>

const dispatch = (item: object) =>
  act(() => {
    conversationEventsStore._dispatch(CHAT_ID, item as never)
    view.rerender(<Harness />)
  })

const card = () =>
  turnFrames(
    REF,
    2,
    [
      frame({ frame_id: 'c:0', a2ui: questionEnvelopes[0] }),
      frame({ frame_id: 'c:1', a2ui: questionEnvelopes[1] }),
    ],
    'agent'
  )

const openState = () =>
  conversationState('waiting', {
    input: 'answer',
    can_stop: true,
    sources: {
      codeminion: { reply: 'waiting', can_stop: true, input: 'answer', status: 'running' },
    },
  } as never)

const sentLines = (message: ChatMessage) =>
  act(async () => {
    await chatGenerationStore._handleChunk(
      message,
      JSON.stringify({ ...frame({ generated_chunk: 'Working' }), history_ref: REF }) + '\n',
      CHAT_ID
    )
  })

const blocked = () =>
  screen.getByTestId('a2ui-surface-fieldset').className.includes('pointer-events-none')

// An open connection reloads the chat after 45 s of silence, in the middle of a later test file.
afterEach(() => conversationEventsStore.detach(CHAT_ID))

describe('CodeMinion question form in the tab that sent the message', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const client = createEventsClient()
    client.state.mockResolvedValue(conversationState('idle'))
    conversationEventsStore.setClient(client)
    conversationEventsStore.detach(CHAT_ID)
  })

  it.each([
    ['card, then state', ['card', 'state']],
    ['state, then card', ['state', 'card']],
  ])('is answerable: %s', async (_name, order) => {
    const message = openChat([[entry()]])
    await sentLines(message)
    view = render(<Harness />)
    for (const step of order) dispatch(step === 'card' ? card() : openState())

    expect(await screen.findByTestId('a2ui-surface-fieldset')).toBeTruthy()
    expect(blocked()).toBe(false)
  })

  it.each([
    ['card, then state', ['card', 'state']],
    ['state, then card', ['state', 'card']],
  ])('is answerable beside an earlier entry in progress: %s', async (_name, order) => {
    const earlier = entry({ request: 'Earlier' })
    const message = openChat([[earlier], [entry()]])
    await sentLines(message)
    view = render(<Harness />)
    for (const step of order) dispatch(step === 'card' ? card() : openState())
    expect(await screen.findByTestId('a2ui-surface-fieldset')).toBeTruthy()
    expect(blocked()).toBe(false)
  })
})
