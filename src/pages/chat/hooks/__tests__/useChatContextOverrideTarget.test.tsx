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

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { INDEX_STATUSES } from '@/constants/dataSources'

import { useChatContextOverrideTarget } from '../useChatContextOverrideTarget'

const { ctx, chats, assistants, flags, dataSources, toast } = vi.hoisted(() => ({
  flags: { enabled: true },
  ctx: {
    mentionSignal: 'none',
    contextOverride: null as any,
    setContextOverride: vi.fn(),
  },
  chats: {
    currentChat: {
      isWorkflow: false,
      assistantIds: ['a1'],
      assistantData: [{ id: 'a1', name: 'A', context: ['Fallback DS'] }],
    } as any,
  },
  assistants: { getAssistant: vi.fn(), defaultAssistant: { id: 'def' } },
  dataSources: { getDataSourceOptions: vi.fn() },
  toast: { info: vi.fn() },
}))

vi.mock('../useChatContext', () => ({ useChatContext: () => ctx }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useFeatureFlag: () => [flags.enabled] }))
vi.mock('valtio', () => ({ proxy: (o: any) => o, useSnapshot: (s: any) => s }))
vi.mock('@/store/chats', () => ({ chatsStore: chats }))
vi.mock('@/store/assistants', () => ({ assistantsStore: assistants }))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: dataSources }))
vi.mock('@/utils/toaster', () => ({ default: toast }))

const row = (id: string) => ({ id, repo_name: `DS ${id}`, index_type: 'code' })

const assistantsById: Record<string, any> = {
  a1: { id: 'a1', project: 'proj-x', context: [{ name: 'Loaded DS' }] },
  a2: { id: 'a2', project: 'proj-empty', context: [] },
  a3: { id: 'a3', project: 'proj-new', context: [] },
}

// Lets the pending promises of the availability check and the assistant load settle
const flush = () =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
  )

beforeEach(() => {
  vi.clearAllMocks()
  ctx.mentionSignal = 'none'
  ctx.contextOverride = null
  flags.enabled = true
  chats.currentChat.isWorkflow = false
  chats.currentChat.assistantIds = ['a1']
  assistants.getAssistant.mockImplementation((id: string) => Promise.resolve(assistantsById[id]))
  // The check is account-wide: it does not depend on the assistant project
  dataSources.getDataSourceOptions.mockResolvedValue([row('1')])
})

describe('useChatContextOverrideTarget', () => {
  it('is available for a single-assistant chat with no tag', async () => {
    const { result } = renderHook(() => useChatContextOverrideTarget())
    expect(result.current.activeAssistantId).toBe('a1')
    await waitFor(() => expect(result.current.isAvailable).toBe(true))
    expect(result.current.project).toBe('proj-x')
    expect(result.current.defaultNames).toEqual(['Loaded DS'])
  })

  it('checks completed datasources across projects (no project filter), one row', async () => {
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await waitFor(() => expect(result.current.isAvailable).toBe(true))
    // No query: the modal's search must not decide whether the controls show (AC12)
    expect(dataSources.getDataSourceOptions).toHaveBeenCalledWith(
      { status: INDEX_STATUSES.COMPLETED },
      0,
      1
    )
  })

  it('falls back to assistantData context while the assistant is not loaded', () => {
    assistants.getAssistant.mockReturnValue(new Promise<never>(() => {}))
    const { result } = renderHook(() => useChatContextOverrideTarget())
    expect(result.current.assistant).toBeNull()
    expect(result.current.isAvailable).toBe(false)
    expect(result.current.defaultNames).toEqual(['Fallback DS'])
  })

  it('is hidden when the user has no accessible completed datasources (AC12)', async () => {
    dataSources.getDataSourceOptions.mockResolvedValue([])
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await waitFor(() => expect(dataSources.getDataSourceOptions).toHaveBeenCalled())
    await flush()
    expect(result.current.isAvailable).toBe(false)
  })

  it('stays hidden while the availability check is pending', async () => {
    dataSources.getDataSourceOptions.mockReturnValue(new Promise<never>(() => {}))
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await waitFor(() => expect(dataSources.getDataSourceOptions).toHaveBeenCalled())
    await flush()
    expect(result.current.isAvailable).toBe(false)
  })

  it('is hidden when the availability check fails', async () => {
    dataSources.getDataSourceOptions.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await waitFor(() => expect(dataSources.getDataSourceOptions).toHaveBeenCalled())
    await flush()
    expect(result.current.isAvailable).toBe(false)
  })

  it('does not check while the assistant is unknown, and does not check in a workflow chat', async () => {
    chats.currentChat.isWorkflow = true
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await flush()
    expect(result.current.isAvailable).toBe(false)
    expect(dataSources.getDataSourceOptions).not.toHaveBeenCalled()
  })

  it.each(['other', 'multiple'])('is unavailable while mentionSignal is %s', async (signal) => {
    ctx.mentionSignal = signal
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await waitFor(() => expect(dataSources.getDataSourceOptions).toHaveBeenCalled())
    await flush()
    expect(result.current.isAvailable).toBe(false)
  })

  it('is unavailable when the feature flags are off', async () => {
    flags.enabled = false
    const { result } = renderHook(() => useChatContextOverrideTarget())
    await flush()
    expect(result.current.isAvailable).toBe(false)
    expect(dataSources.getDataSourceOptions).not.toHaveBeenCalled()
  })

  it('is unavailable in a workflow chat and in a multi-assistant chat', async () => {
    chats.currentChat.isWorkflow = true
    const { result, rerender } = renderHook(() => useChatContextOverrideTarget())
    await flush()
    expect(result.current.isAvailable).toBe(false)
    chats.currentChat.isWorkflow = false
    chats.currentChat.assistantIds = ['a1', 'a2']
    rerender()
    await flush()
    expect(result.current.isAvailable).toBe(false)
  })

  it('ignores a slow response for an assistant that is no longer active', async () => {
    let resolveOld: (v: any) => void = () => undefined
    assistants.getAssistant.mockImplementation((id: string) =>
      id === 'a1'
        ? new Promise((resolve) => {
            resolveOld = resolve
          })
        : Promise.resolve({ id: 'a2', project: 'proj-new', context: [] })
    )
    const { result, rerender } = renderHook(() => useChatContextOverrideTarget())
    chats.currentChat.assistantIds = ['a2']
    rerender()
    await waitFor(() => expect(result.current.project).toBe('proj-new'))
    resolveOld({ id: 'a1', project: 'proj-old', context: [] })
    await flush()
    expect(result.current.project).toBe('proj-new')
  })

  describe('resetSelectionWhenEmpty', () => {
    const stored = [{ id: 'old', name: 'Old', context_type: 'code' }]

    it('clears a stored selection with a notice when the project has no datasources', async () => {
      dataSources.getDataSourceOptions.mockResolvedValue([])
      ctx.contextOverride = stored
      renderHook(() => useChatContextOverrideTarget({ resetSelectionWhenEmpty: true }))
      await waitFor(() => expect(ctx.setContextOverride).toHaveBeenCalledWith(null))
      expect(toast.info).toHaveBeenCalledTimes(1)
    })

    it('leaves a stored selection alone by default', async () => {
      dataSources.getDataSourceOptions.mockResolvedValue([])
      ctx.contextOverride = stored
      renderHook(() => useChatContextOverrideTarget())
      await flush()
      expect(ctx.setContextOverride).not.toHaveBeenCalled()
      expect(toast.info).not.toHaveBeenCalled()
    })

    it('keeps a stored selection when the project has datasources', async () => {
      ctx.contextOverride = stored
      const { result } = renderHook(() =>
        useChatContextOverrideTarget({ resetSelectionWhenEmpty: true })
      )
      await waitFor(() => expect(result.current.isAvailable).toBe(true))
      expect(ctx.setContextOverride).not.toHaveBeenCalled()
    })

    it('keeps a stored selection when the check fails', async () => {
      ctx.contextOverride = stored
      dataSources.getDataSourceOptions.mockRejectedValue(new Error('network'))
      renderHook(() => useChatContextOverrideTarget({ resetSelectionWhenEmpty: true }))
      await flush()
      expect(ctx.setContextOverride).not.toHaveBeenCalled()
    })
  })
})
