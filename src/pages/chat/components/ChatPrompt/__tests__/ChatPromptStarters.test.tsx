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

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ChatPromptStarters from '../ChatPromptStarters'

const { mockChatsStore, mockAssistantsStore, mockWorkflowsStore } = vi.hoisted(() => ({
  mockChatsStore: {
    currentChat: {
      id: 'chat-1',
      isWorkflow: false,
      assistantIds: ['entity-1'],
      assistantData: [
        {
          id: 'entity-1',
          name: 'My Assistant',
          iconUrl: null,
          conversationStarters: [] as string[],
        },
      ],
    },
  },
  mockAssistantsStore: {
    assistants: [],
    getAssistant: vi.fn(
      (): Promise<{ description: string | null }> =>
        Promise.resolve({ description: 'Assistant description' })
    ),
  },
  mockWorkflowsStore: {
    workflows: [],
    getWorkflow: vi.fn(
      (): Promise<{ description: string | null }> =>
        Promise.resolve({ description: 'Workflow description' })
    ),
  },
}))

vi.mock('valtio', () => ({
  proxy: <T extends object>(obj: T): T => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
  ref: vi.fn((v) => v),
}))

vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/assistants', () => ({ assistantsStore: mockAssistantsStore }))
vi.mock('@/store/workflows', () => ({ workflowsStore: mockWorkflowsStore }))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ appearance: null }) }))

afterEach(() => {
  cleanup()
  mockChatsStore.currentChat = {
    id: 'chat-1',
    isWorkflow: false,
    assistantIds: ['entity-1'],
    assistantData: [
      { id: 'entity-1', name: 'My Assistant', iconUrl: null, conversationStarters: [] },
    ],
  }
  mockAssistantsStore.assistants = []
  mockAssistantsStore.getAssistant = vi.fn(
    (): Promise<{ description: string | null }> =>
      Promise.resolve({ description: 'Assistant description' })
  )
  mockWorkflowsStore.workflows = []
  mockWorkflowsStore.getWorkflow = vi.fn(
    (): Promise<{ description: string | null }> =>
      Promise.resolve({ description: 'Workflow description' })
  )
})

describe('ChatPromptStarters', () => {
  it('shows the assistant description when the chat is an assistant chat', async () => {
    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(screen.getByText('Assistant description')).toBeInTheDocument())
    expect(mockWorkflowsStore.getWorkflow).not.toHaveBeenCalled()
  })

  it('does not show a description when the assistant has none', async () => {
    mockAssistantsStore.getAssistant = vi.fn(
      (): Promise<{ description: string | null }> => Promise.resolve({ description: null })
    )

    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(mockAssistantsStore.getAssistant).toHaveBeenCalled())
    expect(screen.queryByText('Assistant description')).not.toBeInTheDocument()
  })

  it('shows the workflow description when the chat is a workflow chat', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      assistantIds: ['entity-1'],
      assistantData: [
        { id: 'entity-1', name: 'My Workflow', iconUrl: null, conversationStarters: [] },
      ],
    }

    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(screen.getByText('Workflow description')).toBeInTheDocument())
    expect(mockWorkflowsStore.getWorkflow).toHaveBeenCalledWith('entity-1', true)
    expect(mockAssistantsStore.getAssistant).not.toHaveBeenCalled()
  })

  it('does not show a placeholder when the workflow has no description configured', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      assistantIds: ['entity-1'],
      assistantData: [
        { id: 'entity-1', name: 'My Workflow', iconUrl: null, conversationStarters: [] },
      ],
    }
    mockWorkflowsStore.getWorkflow = vi.fn(
      (): Promise<{ description: string | null }> => Promise.resolve({ description: null })
    )

    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(mockWorkflowsStore.getWorkflow).toHaveBeenCalled())
    expect(screen.queryByText('Workflow description')).not.toBeInTheDocument()
  })

  it('degrades to no description when the workflow fetch fails', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      assistantIds: ['entity-1'],
      assistantData: [
        { id: 'entity-1', name: 'My Workflow', iconUrl: null, conversationStarters: [] },
      ],
    }
    mockWorkflowsStore.getWorkflow = vi.fn(() => Promise.reject(new Error('network error')))

    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(mockWorkflowsStore.getWorkflow).toHaveBeenCalled())
    expect(screen.queryByText('Workflow description')).not.toBeInTheDocument()
    expect(screen.getByText('My Workflow')).toBeInTheDocument()
  })

  it('renders workflow description and conversation starters, and reports clicks', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      assistantIds: ['entity-1'],
      assistantData: [
        { id: 'entity-1', name: 'My Workflow', iconUrl: null, conversationStarters: ['Q1'] },
      ],
    }
    const onStarterClick = vi.fn()

    render(<ChatPromptStarters onStarterClick={onStarterClick} />)

    await waitFor(() => expect(screen.getByText('Workflow description')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Q1' }))
    expect(onStarterClick).toHaveBeenCalledWith('Q1')
  })

  it('shows a CodeMinion chat starter and reports the click once', () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: false,
      assistantIds: ['entity-1'],
      assistantData: [
        {
          id: 'entity-1',
          name: 'Minion',
          iconUrl: null,
          type: 'codeminion',
          conversationStarters: ['Fix the build'],
        },
      ],
    } as never
    const onStarterClick = vi.fn()

    render(<ChatPromptStarters onStarterClick={onStarterClick} />)

    fireEvent.click(screen.getByRole('button', { name: 'Fix the build' }))
    expect(onStarterClick).toHaveBeenCalledTimes(1)
    expect(onStarterClick).toHaveBeenCalledWith('Fix the build')
  })

  it('renders no starter buttons for a workflow with empty conversation starters', async () => {
    mockChatsStore.currentChat = {
      id: 'chat-1',
      isWorkflow: true,
      assistantIds: ['entity-1'],
      assistantData: [
        { id: 'entity-1', name: 'My Workflow', iconUrl: null, conversationStarters: [] },
      ],
    }

    render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    await waitFor(() => expect(screen.getByText('Workflow description')).toBeInTheDocument())
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})

describe('ChatPromptStarters brand logo', () => {
  const noAssistantChat = {
    id: 'chat-1',
    isWorkflow: false,
    assistantIds: [] as string[],
    assistantData: [] as never[],
  }

  const setBrand = (brand?: Record<string, unknown>) => {
    ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = brand
      ? { BRAND: brand }
      : undefined
  }

  afterEach(() => setBrand())

  it('shows the brand logo and no bundled logo when a brand has logo files', () => {
    mockChatsStore.currentChat = noAssistantChat
    setBrand({
      product: { name: 'Acme AI', shortName: 'AC' },
      assets: { logoLight: 'acme-light.svg', logoDark: 'acme-dark.svg' },
    })

    const { container } = render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    const img = container.querySelector('img[alt="logo"]') as HTMLImageElement
    expect(img.src).toMatch(/\/brand\/acme-(light|dark)\.svg$/)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('keeps the bundled logos when no brand is set', () => {
    mockChatsStore.currentChat = noAssistantChat

    const { container } = render(<ChatPromptStarters onStarterClick={vi.fn()} />)

    expect(container.querySelector('img[alt="logo"]')).toBeNull()
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0)
  })
})
