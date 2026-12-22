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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  installDecisionBackend,
  s5BatchPausedConversation,
  s5FirstPendingId,
  s5SecondStepId,
} from '@/store/__tests__/fixtures/toolCallResume.fixtures'
import { chatGenerationStore } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { sendEnded } from '@/store/conversationStream'
import { ToolCallAction } from '@/types/chatGeneration'
import type { ChatMessage, Thought } from '@/types/entity/conversation'

import ChatAiMessage from '../ChatAiMessage'

// Real Valtio on both stores. The chat store is a bare `proxy()` holding the paused entry, the
// chat generation store is the production one with only the network call stubbed, so a click
// runs the exact AC2 chain: decideToolCall -> toolCallChoices mutation -> useSnapshot re-render.
vi.mock('@/store/chats', async () => {
  const { proxy } = await vi.importActual<typeof import('valtio')>('valtio')
  return {
    chatsStore: proxy({
      currentChat: { id: 'chat-1', isWorkflow: false, history: [] as ChatMessage[][] },
      configs: [],
      openedChatsHistory: [],
    }),
  }
})
const mockFeed = vi.hoisted(() => ({
  client: null as unknown as ReturnType<
    typeof import('@/store/__tests__/fixtures/toolCallResume.fixtures').installDecisionBackend
  >,
}))
vi.mock('@/store/appInfo', async () => {
  const { proxy } = await vi.importActual<typeof import('valtio')>('valtio')
  return { appInfoStore: proxy({ configs: [], isConfigFetched: true }) }
})
vi.mock('@/store/assistants', () => ({ assistantsStore: {} }))
vi.mock('@/store/user', () => ({ userStore: { user: null } }))
vi.mock('@/store/workflowExecutions', () => ({ workflowExecutionsStore: {} }))
vi.mock('@/utils/api', () => ({
  default: { delete: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn(), stream: vi.fn() },
  ABORT_ERROR: 'AbortError',
}))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), getObject: vi.fn(), remove: vi.fn() },
}))
// The decide stream's ack is parsed for real
vi.mock('@/utils/stream', async () => ({
  ...(await vi.importActual<typeof import('@/utils/stream')>('@/utils/stream')),
  default: vi.fn(),
}))
vi.mock('@/utils/mcpAuth', () => ({ parseMCPAuthRequiredErrorPayload: vi.fn() }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/pages/chat/hooks/useChatContext', () => ({
  useChatContext: vi.fn(() => ({
    selectedAssistant: null,
    openConfigForm: vi.fn(),
    closeConfig: vi.fn(),
    isSharedPage: false,
    hideToolOutputs: false,
  })),
}))
vi.mock('@/components/Avatar/Avatar', () => ({ default: () => <div /> }))
vi.mock('@/components/markdown/Markdown', () => ({ default: () => <div /> }))
vi.mock('@/components/markdown/TextBlock', () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}))
vi.mock('../ChatAiMessageActions', () => ({ default: () => <div /> }))
vi.mock('../ThinkingLoader', () => ({ default: () => <div /> }))
vi.mock('../ChatA2uiBlock', () => ({ default: () => null }))
vi.mock('../../ChatUserMessage/EditMessageModal', () => ({ default: () => null }))

const store = chatsStore as unknown as {
  currentChat: { id: string; isWorkflow: boolean; history: ChatMessage[][] }
}

const T = (v: any): Thought => structuredClone(v) as Thought

const batchMessage = (): ChatMessage =>
  ({
    role: 'Assistant',
    response: 'r',
    createdAt: '2026-01-01T00:00:00Z',
    assistant: { id: 'a1', name: 'A' },
    assistantId: 'a1',
    inProgress: false,
    stream: null,
    executionId: null,
    thoughts: s5BatchPausedConversation.thoughts.map(T),
  } as ChatMessage)

// Mirrors ChatHistory: the message comes off the chats snapshot and is the last history item.
const Harness: FC = () => {
  const snapshot = useSnapshot(chatsStore) as unknown as typeof store
  const historyIndex = snapshot.currentChat.history.length - 1
  const message = snapshot.currentChat.history[historyIndex][0]
  return (
    <ChatAiMessage
      indexes={{ historyIndex, messageIndex: 0 }}
      message={message}
      totalMessages={1}
      onChangeMessageIndex={() => undefined}
    />
  )
}

const allowButtons = () => screen.queryAllByRole('button', { name: /allow/i })

describe('ChatAiMessage Allow/Deny against the observable reading flag (AC6)', () => {
  const entry = () => store.currentChat.history[0][0]

  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView']
    chatGenerationStore.toolCallChoices = {}
    // A running turn that waits on the user, its live buffer kept after the stream closed
    store.currentChat.history = [
      [
        {
          ...batchMessage(),
          inProgress: true,
          stream: { getStream: () => '' } as unknown as ChatMessage['stream'],
        },
      ],
    ]
    mockFeed.client = installDecisionBackend([s5FirstPendingId, s5SecondStepId])
    vi.spyOn(chatGenerationStore, '_sendRequest').mockResolvedValue(undefined)
  })

  it('disables the buttons while the stream is read and enables them once it closes', async () => {
    render(<Harness />)
    await act(async () => sendEnded.feed(entry()))
    expect(allowButtons()).toHaveLength(2)
    allowButtons().forEach((button) => expect(button).toBeDisabled())

    await act(async () => sendEnded.unfeed(entry()))

    expect(entry().stream).toBeTruthy()
    allowButtons().forEach((button) => expect(button).toBeEnabled())
  })

  it('takes the decision once the stream has closed with a kept buffer', async () => {
    render(<Harness />)
    act(() => sendEnded.feed(entry()))
    await act(async () => sendEnded.unfeed(entry()))

    await chatGenerationStore.decideToolCall(s5FirstPendingId, ToolCallAction.ALLOW)

    expect(mockFeed.client.decide).toHaveBeenCalledTimes(1)
  })
})
