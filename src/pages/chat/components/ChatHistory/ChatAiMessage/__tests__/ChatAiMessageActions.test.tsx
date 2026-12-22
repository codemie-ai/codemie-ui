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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chatsStore } from '@/store/chats'
import { ChatMessage } from '@/types/entity/conversation'
import { copyRichTextToClipboard } from '@/utils/utils'

import ChatAiMessageActions from '../ChatAiMessageActions'

vi.mock('@/store/chats', async () => {
  const { proxy } = await import('valtio')
  return {
    chatsStore: proxy({ currentChat: null as unknown, exportConversationAIMessage: vi.fn() }),
  }
})

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({ resolve: () => ({ href: '#' }) }),
}))

vi.mock('@/utils/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/utils')>()),
  copyRichTextToClipboard: vi.fn(),
}))

// Siblings not under test here
vi.mock('@/components/NavigationMore', () => ({
  default: ({ items }: { items: { title: string; onClick: () => void }[] }) => (
    <div>
      {items.map((item) => (
        <button key={item.title} onClick={item.onClick}>
          {item.title}
        </button>
      ))}
    </div>
  ),
}))
vi.mock('../MessageFeedbackActions/MessageFeedbackActions', () => ({ default: () => null }))
vi.mock('../../ChatHistoryControls', () => ({ default: () => null }))

const DEFAULT_INDEXES = { historyIndex: 0, messageIndex: 0 }

const renderActions = (message: Partial<ChatMessage> = {}, indexes = DEFAULT_INDEXES) =>
  render(
    <ChatAiMessageActions
      isEditing={false}
      indexes={indexes}
      message={{ response: 'hi', ...message } as ChatMessage}
      totalMessages={1}
      onCancelEditing={vi.fn()}
      onConfirmEditing={vi.fn()}
      onStartEditing={vi.fn()}
      onChangeMessageIndex={vi.fn()}
    />
  )

const setAssistantType = (type: string) => {
  ;(chatsStore as { currentChat: unknown }).currentChat = {
    id: 'chat-1',
    isWorkflow: false,
    assistantData: [{ id: 'a-1', type }],
  }
}

describe('ChatAiMessageActions', () => {
  beforeEach(() => {
    ;(chatsStore as { currentChat: unknown }).currentChat = null
  })

  it('hides Edit message in a CodeMinion chat', () => {
    setAssistantType('codeminion')
    renderActions()

    expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
  })

  it('shows Edit message for a codemie assistant', () => {
    setAssistantType('codemie')
    renderActions()

    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
  })

  it('resolves Edit message per message in a chat with an assistant and a CodeMinion', () => {
    ;(chatsStore as { currentChat: unknown }).currentChat = {
      id: 'chat-1',
      isWorkflow: false,
      assistantData: [
        { id: 'a-1', type: 'codemie' },
        { id: 'cm-1', type: 'codeminion' },
      ],
    }
    const { unmount } = renderActions({ assistantId: 'a-1' })
    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
    unmount()

    renderActions({ assistantId: 'cm-1' })
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
  })

  it('copies the answer text only, without tool output or attachments', async () => {
    setAssistantType('codeminion')
    renderActions({
      response: 'final answer',
      thoughts: [{ id: 't1', author_name: 'Bash', message: 'SECRET-TOOL-OUTPUT' }],
      fileNames: ['SECRET-ATTACHMENT.txt'],
    } as unknown as Partial<ChatMessage>)

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    await waitFor(() => expect(copyRichTextToClipboard).toHaveBeenCalled())
    const [html, plain] = vi.mocked(copyRichTextToClipboard).mock.calls[0]
    expect(plain).toBe('final answer')
    expect(`${html}${plain}`).not.toContain('SECRET-TOOL-OUTPUT')
    expect(`${html}${plain}`).not.toContain('SECRET-ATTACHMENT')
  })

  it.each([
    ['an answer after a standalone note', { response: 'hi' }, { historyIndex: 3, messageIndex: 1 }],
    ['a turn with no answer', { response: '' }, { historyIndex: 2, messageIndex: 0 }],
  ])('exports %s by its own history and message index', (_name, message, indexes) => {
    setAssistantType('codeminion')
    const exportFn = vi.fn().mockResolvedValue(false)
    ;(
      chatsStore as unknown as { exportConversationAIMessage: unknown }
    ).exportConversationAIMessage = exportFn
    renderActions(message as Partial<ChatMessage>, indexes)

    fireEvent.click(screen.getByRole('button', { name: 'Export to PDF' }))

    expect(exportFn).toHaveBeenCalledWith(
      'chat-1',
      indexes.historyIndex,
      indexes.messageIndex,
      'pdf'
    )
  })
})
