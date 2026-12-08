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

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chatsStore } from '@/store/chats'
import { ChatMessage } from '@/types/entity/conversation'

import ChatUserMessageActions from '../ChatUserMessageActions'

vi.mock('@/store/chats', async () => {
  const { proxy } = await import('valtio')
  return { chatsStore: proxy({ currentChat: null as unknown }) }
})

// No assistant kind turns message history off yet: a stand-in kind does, through the features table
vi.mock('@/pages/chat/hooks/useAssistantFeatures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/pages/chat/hooks/useAssistantFeatures')>()
  type Chat = Parameters<typeof actual.messageFeatures>[0]
  return {
    ...actual,
    messageFeatures: (chat: Chat, message: { assistantId?: string }) => {
      const features = actual.messageFeatures(chat, message)
      const assistants = chat?.assistantData ?? []
      const own = assistants.find((a) => a.id === message.assistantId)
      const noHistory = own
        ? own.type === 'no_history'
        : assistants.some((a) => a.type === 'no_history')
      return noHistory ? { ...features, messageHistory: false } : features
    },
  }
})

vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: { deleteChatMessage: vi.fn() },
}))

const renderActions = (message: Partial<ChatMessage> = {}) =>
  render(
    <ChatUserMessageActions
      message={message as ChatMessage}
      isEditing={false}
      request="hello"
      historyIndex={0}
      onCancelEditing={vi.fn()}
      onConfirmEditing={vi.fn()}
      onStartEditing={vi.fn()}
      onResend={vi.fn()}
    />
  )

const setAssistantType = (type: string) => {
  ;(chatsStore as { currentChat: unknown }).currentChat = {
    id: 'chat-1',
    isWorkflow: false,
    assistantData: [{ id: 'a-1', type }],
  }
}

describe('ChatUserMessageActions', () => {
  beforeEach(() => {
    ;(chatsStore as { currentChat: unknown }).currentChat = null
  })

  it('hides Edit, Resend and Delete message in a chat whose assistant kind has no message history', () => {
    setAssistantType('no_history')
    renderActions()

    expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resend message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete message' })).toBeNull()
  })

  it('shows Edit, Resend and Delete message for a codemie assistant', () => {
    setAssistantType('codemie')
    renderActions()

    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete message' })).toBeInTheDocument()
  })

  it('resolves Edit, Resend and Delete per shown message in a mixed chat', () => {
    ;(chatsStore as { currentChat: unknown }).currentChat = {
      id: 'chat-1',
      isWorkflow: false,
      assistantData: [
        { id: 'a-1', type: 'codemie' },
        { id: 'nh-1', type: 'no_history' },
      ],
    }
    const { unmount } = renderActions({ assistantId: 'a-1' })
    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete message' })).toBeInTheDocument()
    unmount()

    renderActions({ assistantId: 'nh-1' })
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resend message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete message' })).toBeNull()
  })
})
