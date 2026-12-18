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
  assistantsStore: { defaultAssistant: { id: 'assistant-1' } },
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
    setMentionSignal: vi.fn(),
  }),
}))
vi.mock('../../../hooks/useFilePaste', () => ({
  useFilePaste: () => ({ setupPasteHandler: vi.fn() }),
}))
vi.mock('@/components/Editor/Editor', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef<{ focus: () => void }, object>((_props, ref) => {
      useImperativeHandle(ref, () => ({ focus: mockEditorFocus }))
      return null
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
vi.mock('../ChatPromptDatasourcesButton', () => ({ default: () => null }))
vi.mock('../ChatPromptStarters', () => ({ default: () => null }))
vi.mock('../ChatPromptVoiceRecorder', () => ({
  default: () => <div data-testid="voice-recorder" />,
}))
vi.mock('../DynamicToolsSettings', () => ({ default: () => null }))
vi.mock('../../ChatControls', () => ({
  default: ({ canEditOutput }: { canEditOutput?: boolean }) => (
    <div data-testid="chat-controls" data-can-edit-output={String(canEditOutput)} />
  ),
}))
vi.mock('@/assets/icons/stop.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/play.svg?react', () => ({ default: () => null }))

describe('ChatPrompt', () => {
  describe('voice recorder visibility', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      vi.spyOn(appInfoStore, 'getAudioModels').mockResolvedValue([])
    })

    afterEach(() => {
      mockUserStore.userData.stt_support = false
      appInfoStore.sttModels = []
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      vi.restoreAllMocks()
    })

    it('is hidden when stt_support is false and the API returns no audio models', () => {
      render(<ChatPrompt />)

      expect(screen.queryByTestId('voice-recorder')).not.toBeInTheDocument()
    })

    it('is shown when stt_support is true even without audio models', () => {
      mockUserStore.userData.stt_support = true

      render(<ChatPrompt />)

      expect(screen.getByTestId('voice-recorder')).toBeInTheDocument()
    })

    it('is shown when the API returns audio models even if stt_support is false', () => {
      appInfoStore.sttModels = [{ value: 'whisper', label: 'Whisper', isDefault: false }]

      render(<ChatPrompt />)

      expect(screen.getByTestId('voice-recorder')).toBeInTheDocument()
    })

    it('loads the audio models on mount regardless of stt_support', () => {
      render(<ChatPrompt />)

      expect(appInfoStore.getAudioModels).toHaveBeenCalledOnce()
    })
  })

  describe('handleStopGeneration', () => {
    it('calls stopChatGeneration on the live chatGenerationStore proxy (not snapshot) when stop button is clicked', () => {
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /stop generation/i }))

      expect(mockChatGenerationStore.stopChatGeneration).toHaveBeenCalledOnce()
      expect(mockChatGenerationStore.stopChatGeneration).toHaveBeenCalledWith('chat-1')
    })
  })

  describe('stop button hidden when history is empty', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    it('does not show stop generation button when history is empty', () => {
      render(<ChatPrompt />)

      expect(screen.queryByRole('button', { name: /stop generation/i })).not.toBeInTheDocument()
    })
  })

  describe('stop button visible when only a non-last history group is in-progress', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }], [{ inProgress: false }], [{ inProgress: false }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    it('shows stop generation button when inProgress is on the first group, not the last', () => {
      render(<ChatPrompt />)

      expect(screen.getByRole('button', { name: /stop generation/i })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument()
    })
  })

  describe('draft initialization', () => {
    it('calls saveDraft with the initial draft value on first render', () => {
      mockUseChatPromptDraft.initial = { message: 'saved draft', messageRaw: '<p>saved draft</p>' }
      mockUseChatPromptDraft.saveDraft = vi.fn()

      render(<ChatPrompt />)

      expect(mockUseChatPromptDraft.saveDraft).toHaveBeenCalledWith({
        message: 'saved draft',
        messageRaw: '<p>saved draft</p>',
      })
    })
  })

  describe('draft cleared on submit', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      mockUseChatPromptDraft.initial = { message: 'draft text', messageRaw: '<p>draft text</p>' }
      mockUseChatPromptDraft.clearDraft = vi.fn()
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      mockUseChatPromptDraft.initial = { message: '', messageRaw: '' }
    })

    it('calls clearDraft when the send button is clicked', () => {
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /send/i }))

      expect(mockUseChatPromptDraft.clearDraft).toHaveBeenCalledOnce()
    })

    it('calls clearDraft when the continue button is clicked on an interrupted workflow', () => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [],
        isInterrupted: true,
        isWorkflow: true,
        assistantIds: ['assistant-1'],
      }

      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(mockUseChatPromptDraft.clearDraft).toHaveBeenCalledOnce()
    })
  })

  describe('handleKeyDown', () => {
    it('does NOT focus the editor when Space keydown bubbles from a child element', () => {
      const { container } = render(<ChatPrompt />)
      mockEditorFocus.mockClear()
      const outerWrapper = container.querySelector('[data-onboarding="chat-input"]') as HTMLElement
      const innerEditorContainer = outerWrapper.firstElementChild as HTMLElement

      fireEvent.keyDown(innerEditorContainer, { key: ' ' })

      expect(mockEditorFocus).not.toHaveBeenCalled()
    })

    it('focuses the editor when Space keydown fires directly on the wrapper', () => {
      const { container } = render(<ChatPrompt />)
      mockEditorFocus.mockClear()
      const outerWrapper = container.querySelector('[data-onboarding="chat-input"]') as HTMLElement

      fireEvent.keyDown(outerWrapper, { key: ' ' })

      expect(mockEditorFocus).toHaveBeenCalledOnce()
    })
  })

  describe('tool call pending state', () => {
    beforeEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
        history: [
          [
            {
              inProgress: false,
              thoughts: [
                {
                  id: 'thought-1',
                  author_name: 'search_confluence',
                  interrupted: true,
                  in_progress: false,
                },
              ],
            } as any,
          ],
        ],
      }
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    it('hides the send button when the last thought is interrupted', () => {
      render(<ChatPrompt />)
      expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument()
    })

    const nestedChat = (child: Record<string, unknown>) => ({
      id: 'chat-1',
      isInterrupted: false,
      isWorkflow: false,
      assistantIds: ['assistant-1'],
      history: [
        [
          {
            inProgress: false,
            thoughts: [
              {
                id: 't-parent',
                author_name: 'agent',
                in_progress: false,
                children: [{ id: 't-child', author_name: 'tool', ...child }],
              },
            ],
          } as any,
        ],
      ],
    })

    it('hides the send button when a nested step is waiting', () => {
      mockChatsStore.currentChat = nestedChat({ interrupted: true })
      render(<ChatPrompt />)
      expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument()
    })

    it('keeps blocking while a waiting step has a local choice but no send yet', () => {
      mockChatsStore.currentChat = nestedChat({ interrupted: true })
      mockChatGenerationStore.toolCallChoices = { 't-child': 'allow' }
      render(<ChatPrompt />)
      expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument()
      mockChatGenerationStore.toolCallChoices = {}
    })

    it('does not block on an agent step carrying interrupted: an agent cannot make the chat wait', () => {
      mockChatsStore.currentChat = nestedChat({ interrupted: true, source: 'agent' })
      render(<ChatPrompt />)
      expect(screen.getByRole('button', { name: /send/i })).toBeInTheDocument()
    })

    it('does not block when the nested step was aborted', () => {
      mockChatsStore.currentChat = nestedChat({
        interrupted: false,
        aborted: true,
        message: 'Tool call was denied by the user.',
      })
      render(<ChatPrompt />)
      expect(screen.getByRole('button', { name: /send/i })).toBeInTheDocument()
    })
  })

  describe('interrupted prompt mode is workflow-only', () => {
    const interruptedChat = (isWorkflow: boolean) => ({
      id: 'chat-1',
      history: [],
      isInterrupted: true,
      isWorkflow,
      assistantIds: ['assistant-1'],
    })

    beforeEach(() => {
      mockUseChatPromptDraft.initial = { message: 'draft text', messageRaw: '<p>draft text</p>' }
      mockChatGenerationStore.createChatGeneration = vi.fn()
      mockChatGenerationStore.resumeWorkflowExecution = vi.fn()
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      mockUseChatPromptDraft.initial = { message: '', messageRaw: '' }
    })

    it('keeps a normal prompt in an interrupted assistant chat and submits through the normal path', () => {
      mockChatsStore.currentChat = interruptedChat(false)
      render(<ChatPrompt />)

      expect(screen.queryByRole('button', { name: /continue/i })).not.toBeInTheDocument()
      expect(screen.queryByTestId('chat-controls')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /send/i }))

      expect(mockChatGenerationStore.resumeWorkflowExecution).not.toHaveBeenCalled()
      expect(mockChatGenerationStore.createChatGeneration).toHaveBeenCalledOnce()
    })

    it('keeps Continue and ChatControls in an interrupted workflow chat', () => {
      mockChatsStore.currentChat = interruptedChat(true)
      render(<ChatPrompt />)

      expect(screen.getByTestId('chat-controls')).toHaveAttribute('data-can-edit-output', 'true')
      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(mockChatGenerationStore.resumeWorkflowExecution).toHaveBeenCalledOnce()
      expect(mockChatGenerationStore.createChatGeneration).not.toHaveBeenCalled()
    })
  })

  describe('stopped run waiting for sign-in', () => {
    const stoppedChat = (stopKind: 'user_token' | 'mcp' | null, executionStatus: string) => ({
      id: 'chat-1',
      history: [[{ inProgress: false, executionId: 'exec-1', executionStatus, stopKind }]],
      isInterrupted: false,
      isWorkflow: true,
      assistantIds: ['assistant-1'],
    })

    beforeEach(() => {
      vi.clearAllMocks()
      mockUseChatPromptDraft.initial = { message: '', messageRaw: '' }
      mockChatGenerationStore.resumeWorkflowExecution = vi.fn()
      mockChatGenerationStore.createChatGeneration = vi.fn()
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
    })

    it('resumes with an empty submit for a user_token stop', () => {
      mockChatsStore.currentChat = stoppedChat('user_token', 'AUTHENTICATION_REQUIRED') as any
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(mockChatGenerationStore.resumeWorkflowExecution).toHaveBeenCalledOnce()
      expect(mockChatGenerationStore.createChatGeneration).not.toHaveBeenCalled()
    })

    it('does not offer Edit Output for a sign-in stop without an interrupted state', () => {
      mockChatsStore.currentChat = stoppedChat('user_token', 'AUTHENTICATION_REQUIRED') as any
      render(<ChatPrompt />)

      expect(screen.getByTestId('chat-controls')).toHaveAttribute('data-can-edit-output', 'false')
    })

    it('keeps the normal prompt for an mcp stop: a new message starts a new run', () => {
      mockUseChatPromptDraft.initial = { message: 'start again', messageRaw: 'start again' }
      mockChatsStore.currentChat = stoppedChat('mcp', 'AUTHENTICATION_REQUIRED') as any
      render(<ChatPrompt />)

      expect(screen.queryByRole('button', { name: /continue/i })).not.toBeInTheDocument()
      expect(screen.queryByTestId('chat-controls')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /send/i }))

      expect(mockChatGenerationStore.createChatGeneration).toHaveBeenCalledOnce()
      expect(mockChatGenerationStore.resumeWorkflowExecution).not.toHaveBeenCalled()
    })

    it('shows no resume mode without a stop kind', () => {
      mockChatsStore.currentChat = stoppedChat(null, 'In Progress') as any
      render(<ChatPrompt />)

      expect(screen.queryByRole('button', { name: /continue/i })).not.toBeInTheDocument()
    })
  })

  describe('notification permission', () => {
    const interruptedChat = () => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [],
        isInterrupted: true,
        isWorkflow: true,
        assistantIds: ['assistant-1'],
      }
    }

    beforeEach(() => {
      vi.clearAllMocks()
      interruptedChat()
      mockUseChatPromptDraft.initial = { message: '', messageRaw: '' }
    })

    afterEach(() => {
      mockChatsStore.currentChat = {
        id: 'chat-1',
        history: [[{ inProgress: true }]],
        isInterrupted: false,
        isWorkflow: false,
        assistantIds: ['assistant-1'],
      }
      delete (window as any).Notification
    })

    const stubNotification = (
      permission: NotificationPermission,
      requestPermission: () => unknown
    ) => {
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        writable: true,
        value: Object.assign(vi.fn(), { permission, requestPermission }),
      })
    }

    it('does not request permission on mount', () => {
      const request = vi.fn().mockResolvedValue('granted')
      stubNotification('default', request)

      render(<ChatPrompt />)

      expect(request).not.toHaveBeenCalled()
    })

    it('requests permission once when a prompt is submitted with permission default', () => {
      const request = vi.fn().mockResolvedValue('granted')
      stubNotification('default', request)
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(request).toHaveBeenCalledOnce()
      expect(mockChatGenerationStore.resumeWorkflowExecution).toHaveBeenCalledOnce()
    })

    it('still submits when the permission request rejects', () => {
      stubNotification('default', () => Promise.reject(new Error('blocked')))
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(mockChatGenerationStore.resumeWorkflowExecution).toHaveBeenCalledOnce()
    })

    it('does not request permission when it is already denied', () => {
      const request = vi.fn()
      stubNotification('denied', request)
      render(<ChatPrompt />)

      fireEvent.click(screen.getByRole('button', { name: /continue/i }))

      expect(request).not.toHaveBeenCalled()
      expect(mockChatGenerationStore.resumeWorkflowExecution).toHaveBeenCalledOnce()
    })
  })
})
