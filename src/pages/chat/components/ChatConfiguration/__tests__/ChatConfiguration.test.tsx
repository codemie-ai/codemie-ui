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

import { mockMobileLayout } from '@/test-utils/mobileLayout'
import { Assistant } from '@/types/entity/assistant'
import { Conversation } from '@/types/entity/conversation'

import ChatConfiguration from '../ChatConfiguration'

vi.hoisted(() => vi.resetModules())

const {
  mockChatContext,
  mockChatsStore,
  mockAssistantsStore,
  mockAppInfoStore,
  mockUserStore,
  mockCanEdit,
} = vi.hoisted(() => {
  return {
    mockChatContext: {
      isConfigVisible: false,
      isConfigFormVisible: false,
      selectedAssistant: null as Assistant | null,
      isLoading: false,
      selectedSkills: [],
      setSelectedSkills: vi.fn(),
      closeConfigForm: vi.fn(),
      closeConfig: vi.fn(),
      openConfigForm: vi.fn(),
      hideToolOutputs: false,
      setHideToolOutputs: vi.fn(),
    },
    mockChatsStore: {
      currentChat: null as Conversation | null,
      filteredModels: [] as { label: string; value: string; isDefault?: boolean }[],
      updateChat: vi.fn(),
    },
    mockAssistantsStore: {
      getAssistant: vi.fn(),
      updateAssistant: vi.fn(),
      assistantCategories: [],
    },
    mockAppInfoStore: {
      llmModels: [
        { label: 'GPT-4', value: 'gpt-4', isDefault: true },
        { label: 'GPT-3.5', value: 'gpt-3.5-turbo', isDefault: false },
      ],
      llmRouters: [],
      imageGenerationModels: [{ label: 'GPT Image 1', value: 'gpt-image-1', isDefault: true }],
      getLLMModels: vi.fn(),
      getImageGenerationModels: vi.fn(),
    },
    mockUserStore: {
      user: {
        userId: 'user-123',
        id: 'user-123',
        name: 'Test User',
      },
    },
    mockCanEdit: vi.fn(),
  }
})

vi.mock('@/pages/chat/hooks/useChatContext', () => ({
  useChatContext: vi.fn(() => mockChatContext),
}))

const mockLlmSelector = vi.hoisted(() => vi.fn((_props: Record<string, unknown>) => null))
vi.mock('../ChatConfigLlmSelector', () => ({
  default: (props: Record<string, unknown>) => {
    mockLlmSelector(props)
    return <div>LLM Model</div>
  },
}))

vi.mock('../ChatConfigContextSelector', () => ({
  default: () => <div data-testid="chat-config-context-selector-stub" />,
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => {
    if (store === mockChatsStore) return mockChatsStore
    if (store === mockAssistantsStore) return mockAssistantsStore
    if (store === mockAppInfoStore) return mockAppInfoStore
    return store
  }),
  subscribe: vi.fn(),
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: mockAssistantsStore,
}))
vi.mock('@/store/user', () => ({
  userStore: mockUserStore,
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: mockAppInfoStore,
}))

vi.mock('@/utils/entity', () => ({
  canEdit: mockCanEdit,
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn(() => [false, true]),
}))

vi.mock('@/pages/assistants/components/AssistantForm/AssistantForm', () => ({
  default: ({ assistant }: any) => (
    <div data-testid="assistant-form">
      <div data-testid="form-assistant-name">{assistant?.name}</div>
    </div>
  ),
}))

const mockShowNewIntegrationPopup = vi.fn()

const mockChat: Conversation = {
  id: 'chat-123',
  name: 'Test Chat',
  llmModel: 'gpt-4',
  enableImageGeneration: false,
  imageGenerationModel: null,
  isGroup: false,
  assistantData: [],
} as unknown as Conversation

const mockAssistant: Assistant = {
  id: 'assistant-123',
  name: 'Test Assistant',
  description: 'Test Description',
  icon_url: 'http://example.com/icon.png',
  system_prompt: 'You are a helpful assistant',
  model: 'gpt-4',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
} as Assistant

describe('ChatConfiguration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatContext.isConfigVisible = false
    mockChatContext.isConfigFormVisible = false
    mockChatContext.selectedAssistant = null
    mockChatContext.isLoading = false
    mockChatsStore.currentChat = mockChat
    mockAssistantsStore.getAssistant = vi.fn()
    mockCanEdit.mockReturnValue(true)
  })

  it('renders sidebar with collapsed state initially', () => {
    mockChatContext.isConfigVisible = false
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.queryByText('General')).not.toBeInTheDocument()
  })

  it('expands sidebar and shows general settings when config is visible', () => {
    mockChatContext.isConfigVisible = true
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.getByText('General')).toBeInTheDocument()
    expect(screen.getByText('LLM Model')).toBeInTheDocument()
    expect(screen.getByText('Image generation')).toBeInTheDocument()
  })

  it('switches from general view to assistant form with loading state', async () => {
    mockChatContext.isConfigVisible = true
    mockChatContext.isConfigFormVisible = false
    const { rerender } = render(
      <ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />
    )

    expect(screen.getByText('General')).toBeInTheDocument()

    // Simulate opening assistant config form in loading state
    mockChatContext.isConfigFormVisible = true
    mockChatContext.isLoading = true
    mockChatContext.selectedAssistant = null
    rerender(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.queryByText('General')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('switches from general view to assistant form with loaded assistant', async () => {
    mockChatContext.isConfigVisible = true
    mockChatContext.isConfigFormVisible = false
    const { rerender } = render(
      <ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />
    )

    expect(screen.getByText('General')).toBeInTheDocument()

    // Simulate opening assistant config form with loaded assistant
    mockChatContext.isConfigFormVisible = true
    mockChatContext.isLoading = false
    mockChatContext.selectedAssistant = mockAssistant
    rerender(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.queryByText('General')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument()
    expect(screen.getByTestId('assistant-form')).toBeInTheDocument()
    expect(screen.getByTestId('form-assistant-name')).toHaveTextContent('Test Assistant')
  })

  it('shows assistant list when chat has connected assistants', () => {
    mockChatContext.isConfigVisible = true
    mockChatsStore.currentChat = {
      ...mockChat,
      assistantData: [{ id: 'assistant-1' }],
    } as Conversation

    const mockConnectedAssistant = {
      id: 'assistant-1',
      name: 'Test Assistant',
    }
    mockAssistantsStore.getAssistant.mockResolvedValue(mockConnectedAssistant)

    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.getByText('General')).toBeInTheDocument()
  })

  it('mounts the datasource context selector in the General section', () => {
    mockChatContext.isConfigVisible = true
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)
    expect(screen.getByTestId('chat-config-context-selector-stub')).toBeInTheDocument()
  })

  it('shows hide tool outputs toggle in General section when config is visible', () => {
    mockChatContext.isConfigVisible = true
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)
    expect(screen.getByText('Hide tool outputs')).toBeInTheDocument()
  })

  describe('when an assistant hides tool outputs', () => {
    const renderWith = (assistantData: unknown[], assistantIds: string[]) => {
      mockChatContext.isConfigVisible = true
      mockChatsStore.currentChat = { ...mockChat, assistantData, assistantIds } as Conversation
      render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)
    }

    it('hides the toggle for a flagged active assistant but keeps other General controls', () => {
      renderWith([{ id: 'a', name: 'A', hideToolOutputs: true }], ['a'])
      expect(screen.queryByText('Hide tool outputs')).not.toBeInTheDocument()
      expect(screen.getByText('General')).toBeInTheDocument()
      expect(screen.getByText('LLM Model')).toBeInTheDocument()
      expect(screen.getByText('Image generation')).toBeInTheDocument()
    })

    it('shows the toggle when the active assistant is not flagged', () => {
      renderWith([{ id: 'a', name: 'A', hideToolOutputs: false }], ['a'])
      expect(screen.getByText('Hide tool outputs')).toBeInTheDocument()
    })

    it('shows the toggle when only a non-active assistant is flagged', () => {
      renderWith(
        [
          { id: 'a', name: 'A', hideToolOutputs: false },
          { id: 'b', name: 'B', hideToolOutputs: true },
        ],
        ['a', 'b']
      )
      expect(screen.getByText('Hide tool outputs')).toBeInTheDocument()
    })

    it('hides the toggle when the active assistant is flagged and another is not', () => {
      renderWith(
        [
          { id: 'a', name: 'A', hideToolOutputs: false },
          { id: 'b', name: 'B', hideToolOutputs: true },
        ],
        ['b', 'a']
      )
      expect(screen.queryByText('Hide tool outputs')).not.toBeInTheDocument()
    })

    it('shows the toggle in a chat with a CodeMinion and a tools assistant', () => {
      renderWith(
        [
          { id: 'a', name: 'A', type: 'codemie', hideToolOutputs: false },
          { id: 'm', name: 'M', type: 'codeminion', hideToolOutputs: false },
        ],
        ['a', 'm']
      )
      expect(screen.getByText('Hide tool outputs')).toBeInTheDocument()
    })

    describe('model selector wiring', () => {
      const FLAG_ON = [{ id: 'features:codeminions', settings: { enabled: true } }]
      afterEach(() => {
        ;(mockAppInfoStore as any).configs = []
      })

      it.each([
        {
          name: 'tells the selector that every assistant is a CodeMinion',
          assistants: [{ id: 'm', name: 'M', type: 'codeminion', hideToolOutputs: false }],
          ids: ['m'],
          showsEffectiveModel: true,
        },
        {
          name: 'does not for a chat mixing a CodeMinion with another assistant',
          assistants: [
            { id: 'a', name: 'A', type: 'codemie', hideToolOutputs: false },
            { id: 'm', name: 'M', type: 'codeminion', hideToolOutputs: false },
          ],
          ids: ['a', 'm'],
          showsEffectiveModel: false,
        },
      ])('$name', ({ assistants, ids, showsEffectiveModel }) => {
        ;(mockAppInfoStore as any).configs = FLAG_ON
        renderWith(assistants, ids)
        expect(mockLlmSelector.mock.calls.at(-1)?.[0]).toMatchObject({
          presentation: { showsEffectiveModel },
        })
      })
    })

    it('hides the toggle in a chat with only a CodeMinion', () => {
      renderWith([{ id: 'm', name: 'M', type: 'codeminion', hideToolOutputs: false }], ['m'])
      expect(screen.queryByText('Hide tool outputs')).not.toBeInTheDocument()
    })

    it('shows the toggle when assistantIds is empty', () => {
      renderWith([{ id: 'a', name: 'A', hideToolOutputs: true }], [])
      expect(screen.getByText('Hide tool outputs')).toBeInTheDocument()
    })
  })
})

describe('focus management', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockChatContext.isConfigVisible = false
    mockChatContext.isConfigFormVisible = false
    mockChatsStore.currentChat = mockChat
    mockCanEdit.mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('moves focus to the sidebar panel when isConfigVisible transitions to true', () => {
    const { rerender } = render(
      <ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />
    )

    mockChatContext.isConfigVisible = true
    rerender(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    act(() => {
      vi.advanceTimersByTime(100)
    })

    expect(screen.getByTestId('chat-configuration-panel')).toHaveFocus()
  })

  it('restores focus to the previously focused element when isConfigVisible transitions to false', () => {
    const triggerButton = document.createElement('button')
    document.body.appendChild(triggerButton)
    try {
      triggerButton.focus()

      mockChatContext.isConfigVisible = true
      const { rerender } = render(
        <ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />
      )

      act(() => {
        vi.advanceTimersByTime(100)
      })

      // Aside must have focus before we can verify it is restored on close
      expect(screen.getByTestId('chat-configuration-panel')).toHaveFocus()

      mockChatContext.isConfigVisible = false
      rerender(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

      expect(triggerButton).toHaveFocus()
    } finally {
      document.body.removeChild(triggerButton)
    }
  })
})

describe('ChatConfiguration on mobile', () => {
  let restoreLayout = () => {}

  beforeEach(() => {
    vi.clearAllMocks()
    restoreLayout = mockMobileLayout().restore
    mockChatContext.isConfigVisible = true
    mockChatContext.isConfigFormVisible = false
    mockChatsStore.currentChat = mockChat
    mockCanEdit.mockReturnValue(true)
  })

  afterEach(() => {
    restoreLayout()
  })

  it('closes the full-screen configuration from its close button', () => {
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    fireEvent.click(screen.getByRole('button', { name: 'Close configuration' }))

    expect(mockChatContext.closeConfig).toHaveBeenCalledTimes(1)
  })

  it('has no close button on desktop, where the panel has its own toggle', () => {
    restoreLayout()
    render(<ChatConfiguration showNewIntegrationPopup={mockShowNewIntegrationPopup} />)

    expect(screen.queryByRole('button', { name: 'Close configuration' })).not.toBeInTheDocument()
  })
})
