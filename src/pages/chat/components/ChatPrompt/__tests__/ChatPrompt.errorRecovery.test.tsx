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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'

import ChatPrompt from '../ChatPrompt'

vi.hoisted(() => vi.resetModules())

const mockEditorFocus = vi.hoisted(() => vi.fn())
const mockUserStore = vi.hoisted(() => ({
  userData: { stt_support: false },
  user: { userId: 'user-1' },
}))

const { mockChatGenerationStore, mockChatsStore, mockUseChatPromptDraft } = vi.hoisted(() => ({
  mockChatGenerationStore: {
    stopChatGeneration: vi.fn(),
    createChatGeneration: vi.fn(),
    resumeWorkflowExecution: vi.fn(),
    toolCallChoices: {} as Record<string, string>,
  },
  mockChatsStore: {
    currentChat: {
      id: 'chat-1',
      history: [[{ inProgress: true }]],
      isInterrupted: false,
      isWorkflow: false,
      assistantIds: ['assistant-1'],
    },
  },
  mockUseChatPromptDraft: {
    initial: { message: '', messageRaw: '' },
    saveDraft: vi.fn(),
    clearDraft: vi.fn(),
  },
}))

vi.mock('valtio', () => ({
  proxy: <T extends object>(obj: T): T => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
  ref: vi.fn((v) => v),
}))

vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: mockChatGenerationStore }))
vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    defaultAssistant: { id: 'assistant-1' },
    getAssistant: vi.fn(async () => undefined),
  },
}))
vi.mock('@/store/user', () => ({
  userStore: mockUserStore,
}))

vi.mock('../../../hooks/useChatPromptDraft', () => ({
  useChatPromptDraft: () => mockUseChatPromptDraft,
}))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: false }) }))
vi.mock('@/hooks/useFileUpload', () => ({
  useFileUpload: () => ({ addFiles: vi.fn(), hasActiveUploads: false }),
}))
vi.mock('../../../hooks/useChatContext', () => ({
  useChatContext: () => ({
    selectedSkills: [],
    isSharedPage: false,
    dynamicToolsConfig: null,
    canAttachFiles: true,
    contextOverride: null,
    setMentionSignal: vi.fn(),
  }),
}))
vi.mock('../../../hooks/useFilePaste', () => ({
  useFilePaste: () => ({ setupPasteHandler: vi.fn() }),
}))
vi.mock('@/components/Editor/Editor', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef<{ focus: () => void }, { disabled?: boolean }>((props, ref) => {
      useImperativeHandle(ref, () => ({ focus: mockEditorFocus }))
      return <div data-testid="editor" data-disabled={String(!!props.disabled)} />
    }),
  }
})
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
vi.mock('../ChatPromptStarters', () => ({ default: () => null }))
vi.mock('../ChatPromptVoiceRecorder', () => ({
  default: () => <div data-testid="voice-recorder" />,
}))
vi.mock('../DynamicToolsSettings', () => ({ default: () => null }))
vi.mock('../../ChatControls', () => ({ default: () => <div data-testid="chat-controls" /> }))
vi.mock('@/assets/icons/stop.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/play.svg?react', () => ({ default: () => null }))

describe('ChatPrompt composer recovery after a failed request', () => {
  const setHistory = (history: unknown[][]) => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history,
      isInterrupted: false,
      isWorkflow: false,
      assistantIds: ['assistant-1'],
    } as typeof mockChatsStore.currentChat
  }

  beforeEach(() => {
    vi.spyOn(appInfoStore, 'getAudioModels').mockResolvedValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('disables composer while inProgress', () => {
    setHistory([[{ inProgress: true }]])

    render(<ChatPrompt />)

    expect(screen.getByTestId('editor')).toHaveAttribute('data-disabled', 'true')
    expect(screen.getByRole('button', { name: /stop generation/i })).toBeInTheDocument()
  })

  it('composer interactive after failed request', () => {
    setHistory([[{ inProgress: false, response: 'Oops! Something went wrong' }]])

    render(<ChatPrompt />)

    expect(screen.getByTestId('editor')).toHaveAttribute('data-disabled', 'false')
    expect(screen.queryByRole('button', { name: /stop generation/i })).not.toBeInTheDocument()
    expect(screen.getByTestId('editor').parentElement).not.toHaveClass('opacity-60')
  })
})
