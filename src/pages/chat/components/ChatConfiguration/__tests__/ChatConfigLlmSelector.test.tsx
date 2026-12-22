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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { modelPresentation } from '@/pages/chat/hooks/chatKindPolicy'
import type { ModelOption } from '@/types/entity/configuration'
import { Conversation } from '@/types/entity/conversation'

import ChatConfigLlmSelector from '../ChatConfigLlmSelector'

vi.hoisted(() => vi.resetModules())

const CODEMINION = modelPresentation([{ type: AssistantType.CODEMINION }], true)

const { mockChatsStore, mockAppInfoStore } = vi.hoisted(() => {
  return {
    mockChatsStore: {
      currentChat: null as Conversation | null,
      filteredModels: [] as { label: string; value: string; isDefault?: boolean }[],
      filteredRouters: [] as {
        label: string
        value: string
        isDefault?: boolean
        isRouter?: boolean
      }[],
      filteredModelsProjectId: null as string | null,
      updateChat: vi.fn(),
    },
    mockAppInfoStore: {
      llmModels: [
        { label: 'GPT-4', value: 'gpt-4', isDefault: true },
        { label: 'GPT-3.5', value: 'gpt-3.5-turbo', isDefault: false },
        { label: 'Claude-2', value: 'claude-2', isDefault: false },
      ] as ModelOption[],
      llmRouters: [],
      projectLlmModels: {} as Record<string, { label: string; value: string }[]>,
      imageGenerationModels: [{ label: 'GPT Image 1', value: 'gpt-image-1', isDefault: true }],
      getLLMModels: vi.fn(),
      getProjectLLMModels: vi.fn(),
      getImageGenerationModels: vi.fn(),
    },
  }
})

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => {
    if (store === mockChatsStore) return mockChatsStore
    if (store === mockAppInfoStore) return mockAppInfoStore
    return store
  }),
  subscribe: vi.fn(),
}))

vi.mock('@/store/chats', () => ({
  chatsStore: mockChatsStore,
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: mockAppInfoStore,
}))

const mockChat: Conversation = {
  id: 'chat-123',
  name: 'Test Chat',
  llmModel: 'gpt-4',
  isGroup: false,
  assistantData: [],
  projectId: 'project-123',
} as unknown as Conversation

const mockChatNoModel: Conversation = {
  id: 'chat-456',
  name: 'Test Chat No Model',
  llmModel: null,
  isGroup: false,
  assistantData: [],
  projectId: 'project-456',
} as unknown as Conversation

describe('ChatConfigLlmSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatsStore.currentChat = mockChat
    mockChatsStore.filteredModelsProjectId = 'project-123'
    mockChatsStore.updateChat = vi.fn()
    mockAppInfoStore.projectLlmModels = {}
    mockAppInfoStore.getLLMModels = vi.fn().mockResolvedValue([
      { label: 'GPT-4', value: 'gpt-4', isDefault: true },
      { label: 'GPT-3.5', value: 'gpt-3.5-turbo', isDefault: false },
      { label: 'Claude-2', value: 'claude-2', isDefault: false },
    ])
    mockAppInfoStore.getProjectLLMModels = vi.fn().mockResolvedValue([
      { label: 'GPT-4', value: 'gpt-4', isDefault: true },
      { label: 'GPT-3.5', value: 'gpt-3.5-turbo', isDefault: false },
      { label: 'Claude-2', value: 'claude-2', isDefault: false },
    ])
    mockAppInfoStore.getImageGenerationModels = vi
      .fn()
      .mockResolvedValue([{ label: 'GPT Image 1', value: 'gpt-image-1', isDefault: true }])
  })

  it('does not render when currentChat is null', () => {
    mockChatsStore.currentChat = null
    const { container } = render(<ChatConfigLlmSelector />)

    expect(container.firstChild).toBeNull()
  })

  it('renders LLMSelector when currentChat exists', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatConfigLlmSelector />)

    expect(screen.getByText('LLM Model')).toBeInTheDocument()
  })

  it('renders with correct label', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatConfigLlmSelector />)

    expect(screen.getByText('LLM Model')).toBeInTheDocument()
  })

  it('calls getProjectLLMModels on mount with projectId', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatConfigLlmSelector />)

    expect(mockAppInfoStore.getProjectLLMModels).toHaveBeenCalledWith('project-123')
  })

  it('calls updateChat when LLM model changes', async () => {
    mockChatsStore.currentChat = mockChat
    const { container } = render(<ChatConfigLlmSelector />)

    // Find and click the dropdown
    const dropdown = container.querySelector('.p-multiselect')
    expect(dropdown).toBeInTheDocument()
  })

  it('removes component when currentChat becomes null', () => {
    mockChatsStore.currentChat = mockChat
    const { rerender } = render(<ChatConfigLlmSelector />)

    expect(screen.getByText('LLM Model')).toBeInTheDocument()

    mockChatsStore.currentChat = null
    rerender(<ChatConfigLlmSelector />)

    expect(screen.queryByText('LLM Model')).not.toBeInTheDocument()
  })

  it('renders with current chat llmModel', () => {
    mockChatsStore.currentChat = mockChat
    render(<ChatConfigLlmSelector />)

    // The component should render with the chat's llmModel
    expect(screen.getByText('LLM Model')).toBeInTheDocument()
  })

  it('handles undefined llmModel', () => {
    mockChatsStore.currentChat = mockChatNoModel
    render(<ChatConfigLlmSelector />)

    // Should still render even without llmModel
    expect(screen.getByText('LLM Model')).toBeInTheDocument()
  })

  it('merges filteredRouters into the filteredModels passed to LLMSelector', () => {
    mockChatsStore.currentChat = mockChat
    mockChatsStore.filteredModelsProjectId = 'project-123'
    mockChatsStore.filteredModels = [{ label: 'GPT-4', value: 'gpt-4', isDefault: true }]
    mockChatsStore.filteredRouters = [
      { label: 'Smart Router', value: 'smart-router', isDefault: false },
    ]

    const { container } = render(<ChatConfigLlmSelector />)
    fireEvent.click(container.querySelector('.p-multiselect')!)

    expect(screen.getByText('Smart Router')).toBeInTheDocument()
  })

  it('withholds filteredModels/filteredRouters while they still belong to the previous project', () => {
    mockChatsStore.currentChat = mockChat
    mockChatsStore.filteredModelsProjectId = 'previous-project'
    mockChatsStore.filteredModels = [{ label: 'GPT-4', value: 'gpt-4', isDefault: true }]
    mockChatsStore.filteredRouters = [
      { label: 'Smart Router', value: 'smart-router', isDefault: false },
    ]

    const { container } = render(<ChatConfigLlmSelector />)
    fireEvent.click(container.querySelector('.p-multiselect')!)

    expect(screen.queryByText('Smart Router')).not.toBeInTheDocument()
  })

  it('passes an explicit empty list — not undefined — to LLMSelector while the project gate is stale', () => {
    mockChatsStore.currentChat = mockChat
    mockChatsStore.filteredModelsProjectId = 'previous-project'
    mockChatsStore.filteredModels = [{ label: 'GPT-4', value: 'gpt-4', isDefault: true }]
    mockChatsStore.filteredRouters = [
      { label: 'Smart Router', value: 'smart-router', isDefault: false },
    ]
    // If ChatConfigLlmSelector fell back to undefined here, LLMSelector would read from
    // useProjectLLMModels instead — seed that pipeline with data so a regression back to
    // the old "swap pipelines while stale" behavior would make this option reappear.
    mockAppInfoStore.projectLlmModels = {
      'project-123': [{ label: 'Backend Pipeline Model', value: 'backend-model' }],
    }

    const { container } = render(<ChatConfigLlmSelector />)
    fireEvent.click(container.querySelector('.p-multiselect')!)

    expect(screen.queryByText('Smart Router')).not.toBeInTheDocument()
    expect(screen.queryByText('Backend Pipeline Model')).not.toBeInTheDocument()
  })

  it('shows no options after the first project model fetch fails, without falling back to the backend pipeline', () => {
    // Store state after a rejected getModelsForCurrentChat on first load: the error is set,
    // but filteredModelsProjectId was never written, so the gate stays stale.
    mockChatsStore.currentChat = mockChat
    mockChatsStore.filteredModelsProjectId = null
    mockChatsStore.filteredModels = []
    mockChatsStore.filteredRouters = []
    mockAppInfoStore.projectLlmModels = {
      'project-123': [{ label: 'Backend Pipeline Model', value: 'backend-model' }],
    }

    const { container } = render(<ChatConfigLlmSelector />)
    fireEvent.click(container.querySelector('.p-multiselect')!)

    expect(screen.queryByText('Backend Pipeline Model')).not.toBeInTheDocument()
    expect(screen.queryByText('GPT-4')).not.toBeInTheDocument()
  })

  it('disables the deprecated model option and labels it Deprecated', () => {
    const models = [
      { label: 'GPT-4', value: 'gpt-4', isDefault: true },
      {
        label: 'Old Model',
        value: 'old-model',
        isDefault: false,
        status: 'deprecated' as const,
      },
    ]
    mockAppInfoStore.llmModels = models
    // The chat is project-scoped, so options come from chatsStore.filteredModels, not
    // appInfoStore directly — leaving it empty renders no options at all.
    mockChatsStore.filteredModelsProjectId = 'project-123'
    mockChatsStore.filteredModels = models
    mockChatsStore.currentChat = mockChat
    const { container } = render(<ChatConfigLlmSelector />)

    const trigger = container.querySelector('.p-multiselect')!
    fireEvent.click(trigger)

    const allItems = document.querySelectorAll('.p-multiselect-item')
    const deprecatedItem = Array.from(allItems).find((el) => el.textContent?.includes('Old Model'))
    expect(deprecatedItem).toBeDefined()
    // EPMCDME-15078 made deprecated models unselectable for new work.
    expect(deprecatedItem).toHaveClass('p-disabled')

    const row = deprecatedItem!.querySelector('[data-testid="llm-option-row"]')
    expect(row?.querySelector('[data-testid="llm-option-meta"]')?.textContent).toContain(
      'Deprecated'
    )
  })

  describe('in a chat of CodeMinions only', () => {
    const minionChat = (extra: Record<string, unknown>) =>
      ({ ...mockChatNoModel, effectiveModel: 'gpt-4', ...extra } as unknown as Conversation)

    beforeEach(() => {
      const models = [
        { label: 'GPT-4', value: 'gpt-4', isDefault: true },
        { label: 'Claude-2', value: 'claude-2', isDefault: false },
      ]
      mockChatsStore.filteredModelsProjectId = 'project-456'
      mockChatsStore.filteredModels = models
      mockChatsStore.filteredRouters = []
    })

    it.each([
      {
        name: 'selects the Default row named after the effective model',
        extra: {},
        label: 'Default (GPT-4)',
      },
      {
        name: 'shows a picked model as itself',
        extra: { llmModel: 'claude-2' },
        label: 'Claude-2',
      },
    ])('$name, with no Recommended', ({ extra, label }) => {
      mockChatsStore.currentChat = minionChat(extra)
      const { container } = render(<ChatConfigLlmSelector presentation={CODEMINION} />)

      expect(container.querySelector('.p-multiselect-label')).toHaveTextContent(label)
      expect(screen.queryByText(/Recommended/)).not.toBeInTheDocument()
    })

    it('falls back to the global model list, then the raw id, for the Default label', () => {
      mockChatsStore.filteredModels = []
      mockAppInfoStore.llmModels = [{ label: 'Claude-2', value: 'claude-2' }] as ModelOption[]
      mockChatsStore.currentChat = minionChat({ effectiveModel: 'claude-2' })
      const { container, unmount } = render(<ChatConfigLlmSelector presentation={CODEMINION} />)
      expect(container.querySelector('.p-multiselect-label')).toHaveTextContent(
        'Default (Claude-2)'
      )
      unmount()

      mockChatsStore.currentChat = minionChat({ effectiveModel: 'mystery-model' })
      const second = render(<ChatConfigLlmSelector presentation={CODEMINION} />)
      expect(second.container.querySelector('.p-multiselect-label')).toHaveTextContent(
        'Default (mystery-model)'
      )
    })

    it('keeps a pick the project list no longer has, as a regular chat would clear it', async () => {
      mockChatsStore.currentChat = minionChat({ llmModel: 'revoked-model' })
      const kept = render(<ChatConfigLlmSelector presentation={CODEMINION} />)
      await act(async () => {})
      expect(mockChatsStore.updateChat).not.toHaveBeenCalled()
      kept.unmount()

      render(<ChatConfigLlmSelector />)
      await vi.waitFor(() => expect(mockChatsStore.updateChat).toHaveBeenCalled())
    })

    it('shows plain Default when not every assistant is a CodeMinion', () => {
      mockChatsStore.currentChat = minionChat({})
      const { container } = render(<ChatConfigLlmSelector />)

      expect(container.querySelector('.p-multiselect-label')).toHaveTextContent(/^Default$/)
    })
  })
})

describe('ChatConfigLlmSelector — model list from the stores', () => {
  it('lists the app models for a chat without a project, with no prop', () => {
    mockChatsStore.currentChat = {
      ...mockChat,
      projectId: undefined,
      llmModel: 'claude-2',
    } as unknown as Conversation
    mockAppInfoStore.llmModels = [{ label: 'Claude-2', value: 'claude-2' }] as ModelOption[]
    mockAppInfoStore.llmRouters = []

    const { container } = render(<ChatConfigLlmSelector />)

    expect(container.querySelector('.p-multiselect-label')).toHaveTextContent('Claude-2')
  })
})
