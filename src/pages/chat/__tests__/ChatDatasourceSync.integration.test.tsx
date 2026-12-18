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
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import toaster from '@/utils/toaster'

import ChatConfigContextSelector from '../components/ChatConfiguration/ChatConfigContextSelector'
import ChatPromptDatasourcesButton from '../components/ChatPrompt/ChatPromptDatasourcesButton'

const { holder, chats, assistants, dataSources } = vi.hoisted(() => ({
  holder: { value: null as any },
  chats: {
    currentChat: { isWorkflow: false, assistantIds: ['a1'], assistantData: [] } as any,
  },
  assistants: { getAssistant: vi.fn(), defaultAssistant: { id: 'def' } },
  dataSources: { getDataSourceOptions: vi.fn() },
}))

vi.mock('../hooks/useChatContext', () => ({ useChatContext: () => holder.value }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useFeatureFlag: () => [true] }))
vi.mock('valtio', () => ({ proxy: (o: any) => o, useSnapshot: (s: any) => s }))
vi.mock('@/store/chats', () => ({ chatsStore: chats }))
vi.mock('@/store/assistants', () => ({ assistantsStore: assistants }))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: dataSources }))
vi.mock('@/utils/indexing', () => ({ getContextTypeLabel: () => 'code' }))
vi.mock('@/utils/toaster', () => ({ default: { info: vi.fn() } }))
vi.mock('@/components/Popup', () => ({
  default: ({ visible, children, footerContent, onHide }: any) =>
    visible ? (
      <div>
        <button type="button" aria-label="close-popup" onClick={onHide} />
        {children}
        {footerContent}
      </div>
    ) : null,
}))
// The panel's own dropdown is not under test here: it only shows the shared value
vi.mock('@/pages/assistants/components/AssistantForm/components/ContextSelector', () => ({
  default: ({ value }: any) => (
    <div data-testid="panel-selected">{value.map((v: any) => v.name).join(',')}</div>
  ),
}))

const Harness = ({ mentionSignal, initial = null }: { mentionSignal: string; initial?: any }) => {
  const [contextOverride, setContextOverride] = useState<any>(initial)
  holder.value = { contextOverride, setContextOverride, mentionSignal }
  return (
    <>
      <ChatPromptDatasourcesButton />
      <ChatConfigContextSelector />
    </>
  )
}

const row = (id: string) => ({ id, repo_name: `DS ${id}`, index_type: 'code' })

// Lets the availability check and the assistant load settle before asserting on absence
const flush = () =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
  )

beforeEach(() => {
  vi.clearAllMocks()
  chats.currentChat.assistantIds = ['a1']
  assistants.getAssistant.mockResolvedValue({
    id: 'a1',
    project: 'proj',
    context: [{ name: 'Own DS' }],
  })
  dataSources.getDataSourceOptions.mockResolvedValue([row('1'), row('2')])
})

const openModal = async () => {
  fireEvent.click(screen.getByRole('button', { name: /Datasources/ }))
  await screen.findByText('DS 1')
}

const tick = (name: string) => {
  const label = screen.getByText(name).closest('label')!
  fireEvent.click(label.querySelector('input[type="checkbox"]')!)
}

describe('toolbar and panel share one datasource selection, applied on confirm', () => {
  const confirm = (n: number) => fireEvent.click(screen.getByText(`Confirm (${n})`))

  it('a modal tick changes nothing until Confirm, then shows in the panel and on the badge', async () => {
    render(<Harness mentionSignal="none" />)
    await waitFor(() => expect(screen.getByTestId('context-default-badge')).toBeTruthy())
    await openModal()
    tick('DS 1')
    tick('DS 2')
    expect(screen.queryByTestId('datasources-count')).toBeNull()
    expect(screen.getByTestId('panel-selected').textContent).toBe('')
    confirm(2)
    expect(screen.getByTestId('datasources-count').textContent).toBe('2')
    expect(screen.getByTestId('panel-selected').textContent).toBe('DS 1,DS 2')
  })

  it('Clear in the panel removes the badge and restores Default', async () => {
    render(<Harness mentionSignal="none" />)
    await waitFor(() => expect(screen.getByTestId('context-default-badge')).toBeTruthy())
    await openModal()
    tick('DS 1')
    confirm(1)
    fireEvent.click(screen.getByText('Clear'))
    expect(screen.queryByTestId('datasources-count')).toBeNull()
    expect(screen.getByTestId('context-default-badge').textContent).toContain('Own DS')
  })

  it('Clear All then Confirm (0) restores Default in the panel', async () => {
    render(<Harness mentionSignal="none" />)
    await waitFor(() => expect(screen.getByTestId('context-default-badge')).toBeTruthy())
    await openModal()
    tick('DS 1')
    confirm(1)
    fireEvent.click(screen.getByRole('button', { name: /Datasources/ }))
    await screen.findByText('DS 1')
    fireEvent.click(screen.getByText('Clear All'))
    expect(screen.getByTestId('datasources-count').textContent).toBe('1')
    confirm(0)
    expect(screen.queryByTestId('datasources-count')).toBeNull()
    expect(screen.getByTestId('context-default-badge')).toBeTruthy()
  })

  it('Cancel and closing discard the draft and leave the panel untouched', async () => {
    render(
      <Harness mentionSignal="none" initial={[{ id: '1', name: 'DS 1', context_type: 'code' }]} />
    )
    await waitFor(() => expect(screen.getByTestId('datasources-count')).toBeTruthy())
    await openModal()
    tick('DS 2')
    fireEvent.click(screen.getByText('Cancel'))
    expect(screen.getByTestId('datasources-count').textContent).toBe('1')
    expect(screen.getByTestId('panel-selected').textContent).toBe('DS 1')
    await openModal()
    tick('DS 2')
    fireEvent.click(screen.getByLabelText('close-popup'))
    expect(screen.getByTestId('datasources-count').textContent).toBe('1')
    expect(screen.getByTestId('panel-selected').textContent).toBe('DS 1')
  })

  it('hides both when another assistant is tagged, and the button returns with Default', async () => {
    const { rerender } = render(<Harness mentionSignal="none" />)
    await waitFor(() => expect(screen.getByTestId('context-default-badge')).toBeTruthy())
    rerender(<Harness mentionSignal="other" />)
    expect(screen.queryByRole('button', { name: /Datasources/ })).toBeNull()
    expect(screen.queryByTestId('chat-config-context-selector')).toBeNull()
    rerender(<Harness mentionSignal="none" />)
    expect(screen.getByRole('button', { name: /Datasources/ })).toBeTruthy()
  })

  it('hides both controls when the user has no accessible datasources (AC12)', async () => {
    dataSources.getDataSourceOptions.mockResolvedValue([])
    render(<Harness mentionSignal="none" />)
    await flush()
    expect(screen.queryByRole('button', { name: /Datasources/ })).toBeNull()
    expect(screen.queryByTestId('chat-config-context-selector')).toBeNull()
    expect(screen.queryByTestId('context-default-badge')).toBeNull()
  })

  it('clears a stored selection when no datasources are accessible with one notice, with both controls mounted', async () => {
    dataSources.getDataSourceOptions.mockResolvedValue([])
    const stored = [{ id: 'old', name: 'Old', context_type: 'code' }]
    render(<Harness mentionSignal="none" initial={stored} />)
    await flush()
    expect(holder.value.contextOverride).toBeNull()
    expect(toaster.info).toHaveBeenCalledTimes(1)
  })
})
