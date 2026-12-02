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

import { getAssistantMentions } from '@/components/Editor/quillModules'
import { chatGenerationStore } from '@/store/chatGeneration'
import type { ChatMessage } from '@/types/entity/conversation'

import ChatUserMessage from '../ChatUserMessage'

const { mockChatsStore, mockUseChatContext } = vi.hoisted(() => ({
  mockUseChatContext: vi.fn(),
  mockChatsStore: {
    currentChat: {
      id: 'chat-1',
      isWorkflow: false,
      history: [] as unknown[],
      assistantIds: ['assistant-1'],
      assistantData: [{ id: 'assistant-1', name: 'A1', type: 'codemie' }],
    },
  },
}))

vi.mock('valtio', () => ({
  proxy: (obj: unknown) => obj,
  useSnapshot: vi.fn(() => mockChatsStore),
  subscribe: vi.fn(),
}))
vi.mock('@/store/chatGeneration', () => ({
  chatGenerationStore: { createChatGeneration: vi.fn() },
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/pages/chat/hooks/useChatContext', () => ({ useChatContext: () => mockUseChatContext() }))
vi.mock('@/hooks/useFileUpload', () => ({
  createFileMetadata: vi.fn((name: string) => ({ fileName: name })),
  useFileUpload: vi.fn(() => ({
    openFilePicker: vi.fn(),
    addFiles: vi.fn(),
    removeFile: vi.fn(),
    hasActiveUploads: false,
    inputProps: { type: 'file', style: { display: 'none' } },
  })),
}))
vi.mock('../ChatUserMessageActions', () => ({
  default: ({ onResend }: { onResend: () => void }) => (
    <button type="button" onClick={onResend}>
      Resend
    </button>
  ),
}))
vi.mock('../EditMessageModal', () => ({ default: () => null }))
vi.mock('@/components/Editor/Editor', () => ({ default: () => null }))
vi.mock('@/components/File', () => ({ default: () => null }))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/components/Editor/quillModules', () => ({
  getAnyMentions: vi.fn(() => []),
  getAssistantMentions: vi.fn(() => []),
  getMessageTextWithMentions: vi.fn((_, msg) => msg),
}))

const message = {
  role: 'User',
  request: 'Hello',
  requestRaw: 'Hello',
  createdAt: '2026-04-30T10:00:00.000Z',
  inProgress: false,
  executionId: null,
} as unknown as ChatMessage

const selection = [{ id: 'ds-1', name: 'DS 1', context_type: 'knowledge_base' }]

const resend = () => {
  render(
    <ChatUserMessage
      message={message}
      indexes={{ historyIndex: 0, messageIndex: 0 }}
      onSubmit={vi.fn()}
    />
  )
  fireEvent.click(screen.getByText('Resend'))
  return vi.mocked(chatGenerationStore.createChatGeneration).mock.calls[0][0]
}

describe('ChatUserMessage resend passes contextOverride', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getAssistantMentions).mockReturnValue([])
    mockUseChatContext.mockReturnValue({
      isSharedPage: false,
      selectedSkills: [],
      canAttachFiles: true,
      contextOverride: selection,
    })
  })

  it('uses the current selection for the chat assistant', () => {
    expect(resend()).toMatchObject({ assistantId: 'assistant-1', contextOverride: selection })
  })

  it('omits it when the message tags a different assistant', () => {
    vi.mocked(getAssistantMentions).mockReturnValue(['assistant-2'])
    const call = resend()
    expect(call.assistantId).toBe('assistant-2')
    expect(call).not.toHaveProperty('contextOverride')
  })
})
