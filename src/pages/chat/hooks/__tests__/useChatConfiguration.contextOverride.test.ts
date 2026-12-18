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

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import storage from '@/utils/storage'

import { useChatConfiguration } from '../useChatConfiguration'

const toasterInfo = vi.hoisted(() => vi.fn())
vi.mock('@/utils/toaster', () => ({ default: { info: toasterInfo, error: vi.fn() } }))
vi.mock('@/utils/storage', () => ({
  default: {
    put: vi.fn(),
    get: vi.fn(() => []),
    getObject: vi.fn((userId: string, key: string, fallback: unknown = {}) => {
      const raw = localStorage.getItem(`${userId}_${key}`)
      return raw ? JSON.parse(raw) : fallback
    }),
    remove: vi.fn(),
  },
}))
vi.mock('@/store/assistants', () => ({ assistantsStore: { getAssistant: vi.fn() } }))
const mockChatsStore = vi.hoisted(() => ({
  currentChat: { id: 'chat-1', history: [{ role: 'user' }] as unknown[] },
}))
vi.mock('@/store/chats', () => ({ chatsStore: mockChatsStore }))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'user-1' } } }))

const items = [{ id: 'ds-1', name: 'One', context_type: 'code' }]
const KEY = 'chat-context-override-chat-1'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockChatsStore.currentChat = { id: 'chat-1', history: [{ role: 'user' }] }
})

describe('useChatConfiguration contextOverride', () => {
  it('starts as null (Default) and persists a selection', () => {
    const { result } = renderHook(() => useChatConfiguration())
    expect(result.current.contextOverride).toBeNull()

    act(() => result.current.setContextOverride(items))

    expect(result.current.contextOverride).toEqual(items)
    expect(storage.put).toHaveBeenCalledWith('user-1', KEY, items)
  })

  it('persists nothing for an empty selection', () => {
    const { result } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride([]))
    expect(storage.put).not.toHaveBeenCalled()
    expect(storage.remove).toHaveBeenCalledWith('user-1', KEY)
  })

  it('loads the stored selection of an existing chat', () => {
    localStorage.setItem(`user-1_${KEY}`, JSON.stringify(items))
    const { result } = renderHook(() => useChatConfiguration())
    expect(result.current.contextOverride).toEqual(items)
  })

  it('loads a malformed stored value as null', () => {
    localStorage.setItem(`user-1_${KEY}`, JSON.stringify([{ id: 1 }, 'x']))
    const { result } = renderHook(() => useChatConfiguration())
    expect(result.current.contextOverride).toBeNull()
  })

  it('does not carry the selection over to a chat with empty history', () => {
    const { result, rerender } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride(items))
    expect(result.current.contextOverride).toEqual(items)

    mockChatsStore.currentChat = { id: 'chat-2', history: [] }
    rerender()

    expect(result.current.contextOverride).toBeNull()
  })

  it('clears the selection and tells the user when another assistant is tagged', () => {
    const { result } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride(items))

    act(() => result.current.setMentionSignal('other'))
    expect(result.current.contextOverride).toBeNull()
    expect(storage.remove).toHaveBeenCalledWith('user-1', KEY)
    expect(toasterInfo).toHaveBeenCalledTimes(1)
  })

  it('does not restore the cleared selection when the tag is removed', () => {
    const { result } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride(items))
    act(() => result.current.setMentionSignal('other'))

    act(() => result.current.setMentionSignal('none'))
    expect(result.current.contextOverride).toBeNull()
  })

  it('drops a stored selection when the chat already has a second assistant', () => {
    localStorage.setItem(`user-1_${KEY}`, JSON.stringify(items))
    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [{ role: 'user' }],
      assistantIds: ['a1', 'a2'],
    } as any
    const { result } = renderHook(() => useChatConfiguration())
    expect(result.current.contextOverride).toBeNull()
    expect(storage.remove).toHaveBeenCalledWith('user-1', KEY)
  })

  it('clears the selection when a second assistant is added to the chat', () => {
    const { result, rerender } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride(items))

    mockChatsStore.currentChat = {
      id: 'chat-1',
      history: [{ role: 'user' }],
      assistantIds: ['a1', 'a2'],
    } as any
    rerender()

    expect(result.current.contextOverride).toBeNull()
  })

  it('clears the selection on multiple', () => {
    const { result } = renderHook(() => useChatConfiguration())
    act(() => result.current.setContextOverride(items))
    act(() => result.current.setMentionSignal('multiple'))
    expect(result.current.contextOverride).toBeNull()
  })

  it('shows no toast when there is no selection to reset', () => {
    const { result } = renderHook(() => useChatConfiguration())
    act(() => result.current.setMentionSignal('other'))
    expect(toasterInfo).not.toHaveBeenCalled()
  })
})
