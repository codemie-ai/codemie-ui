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

import ChatPrompt from '../ChatPrompt'

const { chatGen, chats, draft, ctx } = vi.hoisted(() => ({
  chatGen: { stopChatGeneration: vi.fn(), createChatGeneration: vi.fn(), toolCallChoices: {} },
  chats: {
    currentChat: {
      id: 'chat-1',
      history: [] as unknown[],
      isInterrupted: false,
      isWorkflow: false,
      assistantIds: ['a1'],
    },
  },
  draft: {
    initial: { message: 'hello', messageRaw: '<p>hello</p>' },
    saveDraft: vi.fn(),
    clearDraft: vi.fn(),
  },
  ctx: {
    selectedSkills: [],
    isSharedPage: false,
    dynamicToolsConfig: null,
    contextOverride: null as any,
    setMentionSignal: vi.fn(),
  },
}))

vi.mock('valtio', () => ({
  proxy: <T extends object>(obj: T): T => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
  ref: vi.fn((v) => v),
}))
vi.mock('@/store/chats', () => ({ chatsStore: chats }))
vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: chatGen }))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { defaultAssistant: { id: 'a1' } },
}))
vi.mock('@/store/user', () => ({
  userStore: { userData: { stt_support: false }, user: { userId: 'u1' } },
}))
vi.mock('../../../hooks/useChatPromptDraft', () => ({ useChatPromptDraft: () => draft }))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: false }) }))
vi.mock('@/hooks/useFileUpload', () => ({
  useFileUpload: () => ({ addFiles: vi.fn(), hasActiveUploads: false }),
}))
vi.mock('../../../hooks/useChatContext', () => ({ useChatContext: () => ctx }))
vi.mock('../../../hooks/useFilePaste', () => ({
  useFilePaste: () => ({ setupPasteHandler: vi.fn() }),
}))
vi.mock('@/components/Editor/Editor', () => ({ default: () => null }))
vi.mock('@/components/Editor/quillModules', () => ({
  getAnyMentions: vi.fn(() => []),
  getAssistantMentions: vi.fn(() => []),
  getMessageTextWithMentions: vi.fn((_, msg) => msg),
}))
vi.mock('@/components/markdown/Markdown.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/markdown/Markdown.utils')>()
  return { ...actual, sanitizeMessage: vi.fn((m) => m) }
})
vi.mock('../ChatPromptFileUpload', () => ({ default: () => null }))
vi.mock('../ChatPromptLlmSelector', () => ({ default: () => null }))
vi.mock('../ChatPromptSkillsButton', () => ({ default: () => null }))
vi.mock('../ChatPromptDatasourcesButton', () => ({ default: () => null }))
vi.mock('../ChatPromptStarters', () => ({ default: () => null }))
vi.mock('../ChatPromptVoiceRecorder', () => ({ default: () => null }))
vi.mock('../DynamicToolsSettings', () => ({ default: () => null }))
vi.mock('../../ChatControls', () => ({ default: () => null }))
vi.mock('@/assets/icons/stop.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/play.svg?react', () => ({ default: () => null }))

const items = [{ id: 'ds-1', name: 'One', context_type: 'code' }]
const mentions = vi.mocked(getAssistantMentions)

beforeEach(() => {
  vi.clearAllMocks()
  mentions.mockReturnValue([])
  ctx.contextOverride = items
})

describe('ChatPrompt mention signal', () => {
  it('publishes none, other and multiple from the typed tags', () => {
    render(<ChatPrompt />)
    expect(ctx.setMentionSignal).toHaveBeenLastCalledWith('none')
  })

  it('publishes other for a different assistant tag', () => {
    mentions.mockReturnValue(['a2'])
    render(<ChatPrompt />)
    expect(ctx.setMentionSignal).toHaveBeenLastCalledWith('other')
  })

  it('treats a tag of the active assistant as none', () => {
    mentions.mockReturnValue(['a1'])
    render(<ChatPrompt />)
    expect(ctx.setMentionSignal).toHaveBeenLastCalledWith('none')
  })

  it('publishes multiple for two distinct tags', () => {
    mentions.mockReturnValue(['a2', 'a3'])
    render(<ChatPrompt />)
    expect(ctx.setMentionSignal).toHaveBeenLastCalledWith('multiple')
  })
})

describe('ChatPrompt send passes contextOverride', () => {
  it('includes the selection for the active assistant', () => {
    render(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: /send/i }))
    expect(chatGen.createChatGeneration).toHaveBeenCalledWith(
      expect.objectContaining({ assistantId: 'a1', contextOverride: items })
    )
  })

  it('omits it when a different assistant is tagged', () => {
    mentions.mockReturnValue(['a2'])
    render(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: /send/i }))
    const options = chatGen.createChatGeneration.mock.calls[0][0]
    expect(options.assistantId).toBe('a2')
    expect(options).not.toHaveProperty('contextOverride')
  })

  it('omits it for an untagged message in a chat with a second assistant', () => {
    chats.currentChat.assistantIds = ['a1', 'a2']
    render(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: /send/i }))
    const options = chatGen.createChatGeneration.mock.calls[0][0]
    expect(options.assistantId).toBe('a1')
    expect(options).not.toHaveProperty('contextOverride')
    chats.currentChat.assistantIds = ['a1']
  })

  it('sends the kept selection once the other tag is removed from the prompt', () => {
    mentions.mockReturnValue(['a2'])
    const { rerender } = render(<ChatPrompt />)

    mentions.mockReturnValue([])
    rerender(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: /send/i }))

    expect(chatGen.createChatGeneration).toHaveBeenCalledTimes(1)
    expect(chatGen.createChatGeneration).toHaveBeenCalledWith(
      expect.objectContaining({ assistantId: 'a1', contextOverride: items })
    )
  })
})
