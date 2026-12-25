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
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'

import ChatPrompt from '../ChatPrompt'

vi.hoisted(() => vi.resetModules())

const {
  mockChatGenerationStore,
  mockChatsStore,
  mockStateStore,
  mockConnectionStore,
  mockRefusalStore,
} = vi.hoisted(() => ({
  mockRefusalStore: {
    byChat: {} as Record<
      string,
      {
        text: string
        message: string
        messageRaw: string
        fileNames: string[]
        filesRestored?: boolean
      }
    >,
  },
  mockChatGenerationStore: {
    stopChatGeneration: vi.fn(),
    createChatGeneration: vi.fn(),
    resumeWorkflowExecution: vi.fn(),
    toolCallChoices: {} as Record<string, string>,
  },
  mockChatsStore: { currentChat: {} as Record<string, unknown> },
  mockStateStore: {
    byChat: {} as Record<string, Record<string, unknown>>,
  },
  mockConnectionStore: {
    connected: {} as Record<string, boolean>,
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
vi.mock('@/store/sendRefusal', () => ({ sendRefusalStore: mockRefusalStore }))
vi.mock('@/store/conversationState', () => ({ conversationStateStore: mockStateStore }))
vi.mock('@/store/conversationStream', () => ({ conversationConnectionStore: mockConnectionStore }))
vi.mock('@/store/assistants', () => ({
  assistantsStore: { defaultAssistant: { id: 'assistant-1' } },
}))
vi.mock('@/store/user', () => ({
  userStore: { userData: { stt_support: false }, user: { userId: 'user-1' } },
}))
type Draft = { message: string; messageRaw: string }
// Per-chat drafts as the browser keeps them, so a remounted prompt reads what was saved
const mockDrafts = vi.hoisted(() => new Map<string, Draft>())
vi.mock('../../../hooks/useChatPromptDraft', async () => {
  const { useState } = await import('react')
  return {
    useChatPromptDraft: (chatId?: string) => {
      const [initial] = useState(
        () => (chatId && mockDrafts.get(chatId)) || { message: '', messageRaw: '' }
      )
      return {
        initial,
        saveDraft: (draft: Draft) => {
          if (!chatId) return
          if (draft.messageRaw === '') mockDrafts.delete(chatId)
          else mockDrafts.set(chatId, draft)
        },
        clearDraft: () => chatId && mockDrafts.delete(chatId),
      }
    },
  }
})
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: false }) }))
vi.mock('@/hooks/useFileUpload', () => ({
  createFileMetadata: (fileId: string) => ({ fileId, fileName: fileId, isUploading: false }),
  useFileUpload: ({
    files,
    setFiles,
  }: {
    files: { fileName: string }[]
    setFiles: (value: unknown[]) => void
  }) => ({
    addFiles: vi.fn(),
    hasActiveUploads: false,
    removeFile: (index: number) => setFiles(files.filter((_, i) => i !== index)),
  }),
}))
const mockCanAttach = vi.hoisted(() => ({ value: true }))
vi.mock('../../../hooks/useChatContext', () => ({
  useChatContext: () => ({
    selectedSkills: [],
    isSharedPage: false,
    dynamicToolsConfig: null,
    canAttachFiles: mockCanAttach.value,
    setMentionSignal: vi.fn(),
  }),
}))
vi.mock('../../../hooks/useFilePaste', () => ({
  useFilePaste: () => ({ setupPasteHandler: vi.fn() }),
}))
const mockEditorSetContent = vi.hoisted(() => vi.fn())
vi.mock('@/components/Editor/Editor', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef<
      { focus: () => void; setContent: (messageRaw: string) => void },
      {
        value: { message: string; messageRaw: string }
        disabled?: boolean
        placeholder?: string
        onChange: (v: { message: string; messageRaw: string }) => void
        onSubmit: () => void
      }
    >((props, ref) => {
      useImperativeHandle(ref, () => ({ focus: vi.fn(), setContent: mockEditorSetContent }))
      return (
        <textarea
          data-testid="editor"
          disabled={props.disabled}
          placeholder={props.placeholder}
          value={props.value.message}
          onChange={(e) => props.onChange({ message: e.target.value, messageRaw: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && props.onSubmit()}
        />
      )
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
vi.mock('../ChatPromptFileUpload', async () => {
  const { createElement } = await import('react')
  return {
    default: ({
      files,
      removeFile,
    }: {
      files: { fileName: string }[]
      removeFile: (index: number) => void
    }) =>
      createElement(
        'div',
        null,
        createElement('span', { 'data-testid': 'files' }, files.map((f) => f.fileName).join(',')),
        files.map((_, index) =>
          createElement(
            'button',
            { key: index, type: 'button', onClick: () => removeFile(index) },
            'Remove file'
          )
        )
      ),
  }
})
vi.mock('../ChatPromptDatasourcesButton', () => ({ default: () => null }))
const mockLlmSelector = vi.hoisted(() => vi.fn((_props: Record<string, unknown>) => null))
vi.mock('../ChatPromptLlmSelector', () => ({
  default: (props: Record<string, unknown>) => mockLlmSelector(props),
}))
vi.mock('../ChatPromptSkillsButton', () => ({ default: () => null }))
vi.mock('../ChatPromptStarters', () => ({ default: () => null }))
vi.mock('../ChatPromptVoiceRecorder', () => ({ default: () => null }))
vi.mock('../DynamicToolsSettings', () => ({ default: () => null }))
vi.mock('../../ChatControls', () => ({ default: () => null }))
vi.mock('@/assets/icons/stop.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/play.svg?react', () => ({ default: () => null }))

const chat = (type?: string) => ({
  id: 'chat-1',
  history: [],
  isInterrupted: false,
  isWorkflow: false,
  assistantIds: ['assistant-1'],
  initialAssistantId: 'assistant-1',
  assistantData: [{ id: 'assistant-1', name: 'A', type }],
})

const setState = (reply: string, input: string) => {
  mockStateStore.byChat['chat-1'] = { reply, can_stop: reply === 'running', input, sources: {} }
}

const typeMessage = (text: string) =>
  fireEvent.change(screen.getByTestId('editor'), { target: { value: text } })

describe('ChatPrompt in a CodeMinion chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockStateStore.byChat = {}
    mockConnectionStore.connected = {}
    mockChatsStore.currentChat = chat('codeminion')
    mockDrafts.clear()
  })

  it.each([
    ['running', 'message'],
    ['waiting', 'message'],
    ['idle', 'message'],
    ['idle', 'answer'],
  ])('stays enabled with reply %s and input %s', (reply, input) => {
    setState(reply, input)

    render(<ChatPrompt />)

    expect(screen.getByTestId('editor')).toBeEnabled()
  })

  it('stays enabled when the session can be continued and submits through the generation store', () => {
    setState('idle', 'continue')
    render(<ChatPrompt />)

    const editor = screen.getByTestId('editor')
    expect(editor).toBeEnabled()
    expect(editor).toHaveAttribute(
      'placeholder',
      'The session is stopped. Type a message to continue it'
    )
    fireEvent.change(editor, { target: { value: 'Keep going' } })
    fireEvent.keyDown(editor, { key: 'Enter' })

    expect(mockChatGenerationStore.createChatGeneration).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Keep going' })
    )
  })

  it('cannot send when the chat input is closed', () => {
    setState('idle', 'closed')

    render(<ChatPrompt />)

    expect(screen.getByTestId('editor')).toBeDisabled()
  })

  it('stays enabled in a chat whose events stream reported no state', () => {
    mockChatsStore.currentChat = chat()
    mockStateStore.byChat['chat-2'] = { reply: 'idle', input: 'closed', sources: {} }

    render(<ChatPrompt />)

    expect(screen.getByTestId('editor')).toBeEnabled()
  })

  it('calls stopChatGeneration with turn scope when clicking Stop generation in a CodeMinion chat', () => {
    mockChatsStore.currentChat = {
      ...chat('codeminion'),
      history: [[{ role: 'Assistant', inProgress: true }]],
    }

    render(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: 'Stop generation' }))

    expect(mockChatGenerationStore.stopChatGeneration).toHaveBeenCalledWith('chat-1', 'turn')
  })

  it('calls stopChatGeneration without scope in a non-CodeMinion chat', () => {
    mockChatsStore.currentChat = {
      ...chat('codemie'),
      history: [[{ role: 'Assistant', inProgress: true }]],
    }

    render(<ChatPrompt />)
    fireEvent.click(screen.getByRole('button', { name: 'Stop generation' }))

    expect(mockChatGenerationStore.stopChatGeneration).toHaveBeenCalledWith('chat-1')
  })
})

describe('ChatPrompt while a turn runs elsewhere', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockStateStore.byChat = {}
    mockConnectionStore.connected = {}
    mockChatsStore.currentChat = chat()
    mockDrafts.clear()
  })

  it('disables Send while the reply runs and the listener is connected', () => {
    setState('running', 'message')
    mockConnectionStore.connected['chat-1'] = true
    render(<ChatPrompt />)

    typeMessage('Hello')

    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })

  it('enables Send while the reply runs but the listener is disconnected', () => {
    setState('running', 'message')
    mockConnectionStore.connected['chat-1'] = false
    render(<ChatPrompt />)

    typeMessage('Hello')

    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  })

  it('enables Send when the connected chat is idle', () => {
    setState('idle', 'message')
    mockConnectionStore.connected['chat-1'] = true
    render(<ChatPrompt />)

    typeMessage('Hello')

    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  })
})

describe('ChatPrompt after a refused send', () => {
  const REFUSAL = {
    text: 'This chat already has a CodeMinion. A chat can hold only one CodeMinion; start a new chat to talk to another one.',
    message: 'Hello agent',
    messageRaw: 'Hello agent',
    fileNames: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockStateStore.byChat = {}
    mockConnectionStore.connected = {}
    mockChatsStore.currentChat = chat()
    mockRefusalStore.byChat = {}
    mockDrafts.clear()
  })

  it('shows the inline message under the prompt and restores the typed text', () => {
    const { rerender } = render(<ChatPrompt />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    mockRefusalStore.byChat = { 'chat-1': REFUSAL }
    act(() => rerender(<ChatPrompt />))

    expect(screen.getByRole('alert')).toHaveTextContent(REFUSAL.text)
    expect(screen.getByTestId('editor')).toHaveValue('Hello agent')
    // A focused Quill editor ignores a value change: the text is written into the editor itself
    expect(mockEditorSetContent).toHaveBeenCalledWith('Hello agent')
  })

  it('restores the typed text of a chat that is not created yet, whose id is empty', () => {
    mockChatsStore.currentChat = { ...chat(), id: '' }
    const { rerender } = render(<ChatPrompt />)

    mockRefusalStore.byChat = { '': REFUSAL }
    act(() => rerender(<ChatPrompt />))

    expect(screen.getByRole('alert')).toHaveTextContent(REFUSAL.text)
    expect(screen.getByTestId('editor')).toHaveValue('Hello agent')
  })

  it('does not overwrite text typed after the refusal', () => {
    const { rerender } = render(<ChatPrompt />)
    typeMessage('Something else')

    mockRefusalStore.byChat = { 'chat-1': REFUSAL }
    act(() => rerender(<ChatPrompt />))

    expect(screen.getByTestId('editor')).toHaveValue('Something else')
    expect(mockEditorSetContent).not.toHaveBeenCalled()
  })

  it('keeps the restored files visible and removable while attachments are locked', () => {
    mockCanAttach.value = false
    try {
      mockRefusalStore.byChat = { 'chat-1': { ...REFUSAL, fileNames: ['file-a'] } }
      render(<ChatPrompt />)
      expect(screen.getByTestId('files')).toHaveTextContent('file-a')

      fireEvent.click(screen.getByRole('button', { name: 'Remove file' }))
      expect(screen.queryByTestId('files')).not.toBeInTheDocument()
    } finally {
      mockCanAttach.value = true
    }
  })

  it('restores the files once, so a remount after the user removed them keeps them empty', () => {
    mockRefusalStore.byChat = { 'chat-1': { ...REFUSAL, fileNames: ['file-a'] } }

    const { unmount } = render(<ChatPrompt />)
    expect(screen.getByTestId('files')).toHaveTextContent('file-a')
    expect(mockRefusalStore.byChat['chat-1'].filesRestored).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }))
    expect(screen.getByTestId('files')).toBeEmptyDOMElement()
    unmount()

    render(<ChatPrompt />)
    expect(screen.getByTestId('files')).toBeEmptyDOMElement()
    expect(screen.getByRole('alert')).toHaveTextContent(REFUSAL.text)
  })

  it('shows the message of the open chat only', () => {
    mockRefusalStore.byChat = { 'chat-2': REFUSAL }

    render(<ChatPrompt />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ChatPrompt model selector wiring', () => {
  const minion = { id: 'cm-1', name: 'M', type: 'codeminion' }
  const regular = { id: 'a-1', name: 'A', type: 'codemie' }
  const lastProps = () => mockLlmSelector.mock.calls.at(-1)?.[0]

  beforeEach(() => {
    vi.clearAllMocks()
    mockStateStore.byChat = {}
    mockConnectionStore.connected = {}
    mockDrafts.clear()
    appInfoStore.configs = [{ id: 'features:codeminions', settings: { enabled: true } }] as never[]
  })

  afterEach(() => {
    appInfoStore.configs = []
  })

  it.each([
    {
      name: 'tells the selector that every assistant is a CodeMinion',
      assistantData: [minion],
      showsEffectiveModel: true,
    },
    {
      name: 'does not tell it so for a chat mixing a CodeMinion with another assistant',
      assistantData: [regular, minion],
      showsEffectiveModel: false,
    },
  ])('$name', ({ assistantData, showsEffectiveModel }) => {
    mockChatsStore.currentChat = { ...chat(), assistantData }
    render(<ChatPrompt />)

    expect(lastProps()).toMatchObject({ presentation: { showsEffectiveModel } })
  })
})
