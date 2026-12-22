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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import api from '@/utils/api'
import toaster from '@/utils/toaster'

import { appInfoStore } from '../appInfo'
import { assistantsStore } from '../assistants'
import { chatGenerationStore } from '../chatGeneration'
import { chatsStore } from '../chats'
import { conversationEventsStore } from '../conversationEvents'
import { resetEpoch } from '../resetEpoch'
import { sendRefusalStore } from '../sendRefusal'

vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>()
  return {
    ...actual,
    default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), stream: vi.fn() },
  }
})

const cachedChat = (llmModel: string | null) =>
  ({
    id: 'chat-1',
    name: 'chat-1',
    isWorkflow: false,
    assistantIds: ['a1'],
    assistantData: [{ id: 'a1', name: 'A' }],
    history: [],
    llmModel,
    effectiveModel: llmModel,
  } as any)

const savedChat = (model: string) =>
  ({
    json: async () => ({
      id: 'chat-1',
      conversation_name: 'chat-1',
      history: [],
      llm_model: model,
      effective_model: model,
    }),
  } as any)

describe('a send carries a model only when this tab picked one', () => {
  const stream = vi.mocked(api.stream)
  const sentBody = () => stream.mock.calls[0][1] as Record<string, unknown>
  const savedPut = () => vi.spyOn(api, 'put').mockResolvedValue({ json: async () => ({}) } as any)

  beforeEach(() => {
    vi.restoreAllMocks()
    appInfoStore.isConfigFetched = true
    resetEpoch.reset()
    sendRefusalStore.byChat = {}
    stream.mockReset().mockRejectedValue({ parsedError: { message: 'stop here' } })
    vi.spyOn(api, 'get').mockResolvedValue(savedChat('saved-model'))
    vi.spyOn(assistantsStore, 'getAssistant').mockResolvedValue({ id: 'a1', name: 'A' } as any)
    vi.spyOn(assistantsStore, 'updateRecentAssistants').mockImplementation(() => undefined)
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(toaster, 'error').mockImplementation(() => undefined as any)
    chatsStore.openedChatsHistory = [cachedChat('stale-model')]
    ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
    chatsStore.isNewChat = false
    chatsStore.clearModelPickedHere('chat-1')
  })

  afterEach(() => {
    vi.useRealTimers()
    chatsStore.currentChat = null
    chatsStore.openedChatsHistory = []
    chatsStore.isNewChat = false
  })

  const send = () => chatGenerationStore.createChatGeneration({ message: 'hi', assistantId: 'a1' })

  it('waits for a pending save of the chat before it sends', async () => {
    let saved = false
    vi.spyOn(api, 'put').mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            saved = true
            resolve({ json: async () => ({}) })
          }, 10)
        }) as any
    )
    stream.mockImplementation(async () => {
      expect(saved).toBe(true)
      return Promise.reject({ parsedError: { message: 'stop here' } })
    })
    const saving = chatsStore.updateChat('chat-1', { llmModel: 'new-model' })
    await send()
    await saving

    expect(stream).toHaveBeenCalledTimes(1)
    expect(api.get).not.toHaveBeenCalled()
  })

  it('sends once a save hangs past its time limit', async () => {
    vi.useFakeTimers()
    vi.spyOn(api, 'put').mockReturnValue(new Promise(() => {}) as any)
    chatsStore.updateChat('chat-1', { llmModel: 'new-model' })
    const sending = send()
    await vi.advanceTimersByTimeAsync(60_000)
    await sending

    expect(stream).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      'reads no history before a send of a saved chat and sends no llm_model',
      async () => undefined,
      async () => {
        expect(api.get).not.toHaveBeenCalled()
        expect(stream).toHaveBeenCalledTimes(1)
      },
    ],
    [
      'omits llm_model once the pick of a saved chat is stored',
      async () => {
        savedPut()
        await chatsStore.updateChat('chat-1', { llmModel: 'new-model' })
      },
      async () => undefined,
    ],
    [
      'omits llm_model in a stale second tab and shows the saved model on the next read',
      async () => undefined,
      async () => {
        await chatsStore.readUnshownChat('chat-1')
        expect(chatsStore.currentChat?.llmModel).toBe('saved-model')
      },
    ],
  ])('%s', async (_, before, afterSend) => {
    await before()
    await send()

    expect('llmModel' in sentBody()).toBe(false)
    await afterSend()
  })

  it('still sends the pick of a saved chat when its save failed', async () => {
    vi.spyOn(api, 'put').mockRejectedValue(new Error('offline'))
    await chatsStore.updateChat('chat-1', { llmModel: 'new-model' }).catch(() => undefined)
    chatsStore.currentChat!.llmModel = 'new-model'
    await send()

    expect(sentBody().llmModel).toBe('new-model')
  })

  it('sends an explicit null when the pick back to Default was not stored', async () => {
    vi.spyOn(api, 'put').mockRejectedValue(new Error('offline'))
    await chatsStore.updateChat('chat-1', { llmModel: null }).catch(() => undefined)
    await send()

    expect(sentBody()).toHaveProperty('llmModel', null)
  })

  it('keeps the mark when another model was picked while the send was in flight', async () => {
    vi.spyOn(api, 'put').mockRejectedValue(new Error('offline'))
    await chatsStore.updateChat('chat-1', { llmModel: 'first' }).catch(() => undefined)
    const endedStream = { read: async () => ({ done: true, value: undefined }), cancel: vi.fn() }
    stream.mockReset().mockImplementation(async () => {
      await chatsStore.updateChat('chat-1', { llmModel: 'second' }).catch(() => undefined)
      return endedStream as any
    })
    await send()

    expect(sentBody().llmModel).toBe('first')
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(true)
  })

  it('sends the pick copied to a new chat on its first message, and omits it on the next', async () => {
    savedPut()
    const unsaved = { ...cachedChat('picked-model'), id: '' }
    chatsStore.currentChat = unsaved
    chatsStore.isNewChat = true
    vi.spyOn(chatsStore, 'createChat').mockImplementation(async () => {
      const created = cachedChat(null)
      chatsStore.openedChatsHistory = [created]
      ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
      chatsStore.isNewChat = false
      return created
    })
    await send()

    expect(sentBody().llmModel).toBe('picked-model')

    // The first send was accepted: the pick is stored, the next send omits it
    const endedStream = { read: async () => ({ done: true, value: undefined }), cancel: vi.fn() }
    stream.mockReset().mockResolvedValue(endedStream as any)
    await send()
    stream.mockReset().mockRejectedValue({ parsedError: { message: 'stop here' } })
    await send()

    expect('llmModel' in sentBody()).toBe(false)
  })
})
