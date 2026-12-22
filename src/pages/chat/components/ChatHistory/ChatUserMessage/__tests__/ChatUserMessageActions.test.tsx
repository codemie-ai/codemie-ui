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

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chatsStore } from '@/store/chats'
import { ChatMessage } from '@/types/entity/conversation'
import { copyRichTextToClipboard, copyToClipboard } from '@/utils/utils'

import ChatUserMessageActions from '../ChatUserMessageActions'

vi.mock('@/store/chats', async () => {
  const { proxy } = await import('valtio')
  return { chatsStore: proxy({ currentChat: null as unknown }) }
})

vi.mock('@/utils/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/utils')>()),
  copyToClipboard: vi.fn(),
  copyRichTextToClipboard: vi.fn(),
}))

vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: { deleteChatMessage: vi.fn() },
}))

const renderActions = (
  message: Partial<ChatMessage> = {},
  requestRaw: string | undefined = undefined
) =>
  render(
    <ChatUserMessageActions
      message={message as ChatMessage}
      isEditing={false}
      request="hello"
      requestRaw={requestRaw}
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
    vi.clearAllMocks()
    ;(chatsStore as { currentChat: unknown }).currentChat = null
  })

  it('hides Edit, Resend and Delete message in a CodeMinion chat', () => {
    setAssistantType('codeminion')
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
        { id: 'cm-1', type: 'codeminion' },
      ],
    }
    const { unmount } = renderActions({ assistantId: 'a-1' })
    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete message' })).toBeInTheDocument()
    unmount()

    renderActions({ assistantId: 'cm-1' })
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resend message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete message' })).toBeNull()
  })

  it('copies the displayed formatting of a prompt, sanitized, with the plain text beside it', () => {
    renderActions({}, '<p><strong>hello</strong><img src=x onerror=alert(1)></p>')

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    expect(copyRichTextToClipboard).toHaveBeenCalledWith(
      '<p><strong>hello</strong><img src="x"></p>',
      'hello',
      'Message copied to clipboard'
    )
    expect(copyToClipboard).not.toHaveBeenCalled()
  })

  it('copies a prompt without rich content as plain text', () => {
    renderActions()

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    expect(copyToClipboard).toHaveBeenCalledWith('hello', 'Message copied to clipboard')
    expect(copyRichTextToClipboard).not.toHaveBeenCalled()
  })
})
