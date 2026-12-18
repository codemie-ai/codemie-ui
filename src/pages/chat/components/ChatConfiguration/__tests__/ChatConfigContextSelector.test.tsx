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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { INDEX_STATUSES } from '@/constants/dataSources'
import { dataSourceStore } from '@/store/dataSources'

import ChatConfigContextSelector from '../ChatConfigContextSelector'

const { ctx, chats, assistants, selectorProps, flags } = vi.hoisted(() => ({
  flags: { enabled: true },
  ctx: {
    contextOverride: null as any,
    setContextOverride: vi.fn(),
    mentionSignal: 'none',
  },
  chats: {
    currentChat: {
      isWorkflow: false,
      assistantIds: ['a1'],
      assistantData: [{ id: 'a1', name: 'A', context: ['Fallback DS'] }],
    } as any,
  },
  assistants: { getAssistant: vi.fn(), defaultAssistant: { id: 'def' } },
  selectorProps: { current: null as any },
}))

vi.mock('../../../hooks/useChatContext', () => ({ useChatContext: () => ctx }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useFeatureFlag: () => [flags.enabled] }))
vi.mock('valtio', () => ({ proxy: (o: any) => o, useSnapshot: (s: any) => s }))
vi.mock('@/store/chats', () => ({ chatsStore: chats }))
vi.mock('@/store/assistants', () => ({ assistantsStore: assistants }))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: { getDataSourceOptions: vi.fn() } }))
vi.mock('@/pages/assistants/components/AssistantForm/components/ContextSelector', () => ({
  default: (props: any) => {
    selectorProps.current = props
    return <div data-testid="selector" />
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  ctx.contextOverride = null
  ctx.mentionSignal = 'none'
  selectorProps.current = null
  flags.enabled = true
  chats.currentChat.isWorkflow = false
  assistants.getAssistant.mockResolvedValue({
    id: 'a1',
    project: 'proj-x',
    context: [{ name: 'Loaded DS' }],
  })
  vi.mocked(dataSourceStore.getDataSourceOptions).mockResolvedValue([
    { id: '1', repo_name: 'DS 1', index_type: 'code' },
  ] as any)
})

const flush = () =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
  )

describe('ChatConfigContextSelector', () => {
  it('shows the Default badge with the assistant datasource names and passes no project', async () => {
    render(<ChatConfigContextSelector />)
    await waitFor(() =>
      expect(screen.getByTestId('context-default-badge').textContent).toContain('Loaded DS')
    )
    expect(selectorProps.current.project).toBeUndefined()
    expect(selectorProps.current.keepSelectedOutsideOptions).toBe(true)
    expect(selectorProps.current.paginated).toBe(true)
    expect(selectorProps.current.withID).toBe(true)
  })

  it('stays hidden until the assistant has loaded, because the assistant must resolve first', async () => {
    assistants.getAssistant.mockRejectedValue(new Error('nope'))
    const { container } = render(<ChatConfigContextSelector />)
    await flush()
    expect(container.firstChild).toBeNull()
    expect(dataSourceStore.getDataSourceOptions).not.toHaveBeenCalled()
  })

  it('is hidden when the user has no accessible completed datasources (AC12)', async () => {
    vi.mocked(dataSourceStore.getDataSourceOptions).mockResolvedValue([])
    const { container } = render(<ChatConfigContextSelector />)
    await waitFor(() => expect(dataSourceStore.getDataSourceOptions).toHaveBeenCalled())
    await flush()
    expect(container.firstChild).toBeNull()
  })

  it('checks the account-wide list without a project filter, one row', async () => {
    render(<ChatConfigContextSelector />)
    await waitFor(() => expect(screen.getByTestId('context-default-badge')).toBeTruthy())
    expect(dataSourceStore.getDataSourceOptions).toHaveBeenCalledWith(
      { status: INDEX_STATUSES.COMPLETED },
      0,
      1
    )
  })

  it('hides the section for multiple mentions and for workflow chats', () => {
    ctx.mentionSignal = 'multiple'
    const { container, rerender } = render(<ChatConfigContextSelector />)
    expect(container.firstChild).toBeNull()
    ctx.mentionSignal = 'none'
    chats.currentChat.isWorkflow = true
    rerender(<ChatConfigContextSelector />)
    expect(container.firstChild).toBeNull()
  })

  it('renders nothing when the datasource feature flags are off', () => {
    flags.enabled = false
    const { container } = render(<ChatConfigContextSelector />)
    expect(container.firstChild).toBeNull()
  })

  it('hides the section while another assistant is tagged', () => {
    ctx.mentionSignal = 'other'
    const { container } = render(<ChatConfigContextSelector />)
    expect(container.firstChild).toBeNull()
  })

  it('stays hidden in a chat with a second assistant even when nothing is tagged', () => {
    chats.currentChat.assistantIds = ['a1', 'a2']
    const { container } = render(<ChatConfigContextSelector />)
    expect(container.firstChild).toBeNull()
    chats.currentChat.assistantIds = ['a1']
  })

  it('shows Clear for a non-empty selection and resets to Default', async () => {
    ctx.contextOverride = [{ id: 'x', name: 'X', context_type: 'code' }]
    render(<ChatConfigContextSelector />)
    await waitFor(() => expect(selectorProps.current).not.toBeNull())
    expect(screen.queryByTestId('context-default-badge')).toBeNull()
    expect(selectorProps.current.value).toEqual(ctx.contextOverride)
    fireEvent.click(screen.getByText('Clear'))
    expect(ctx.setContextOverride).toHaveBeenCalledWith(null)
  })

  it('maps an emptied selection back to null', async () => {
    render(<ChatConfigContextSelector />)
    await waitFor(() => expect(selectorProps.current).not.toBeNull())
    selectorProps.current.onChange([])
    expect(ctx.setContextOverride).toHaveBeenCalledWith(null)
  })
})
