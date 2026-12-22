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

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

import { appInfoStore } from '../appInfo'
import { assistantsStore } from '../assistants'
import { chatGenerationStore } from '../chatGeneration'
import { chatsStore } from '../chats'
import { conversationEventsStore } from '../conversationEvents'
import { resetEpoch } from '../resetEpoch'
import { sendRefusalStore } from '../sendRefusal'

// The unit setup's api mock carries neither `stream` nor the constants the send path reads
vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>()
  return {
    ...actual,
    default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), stream: vi.fn() },
  }
})

const turn = [{ role: 'User', request: 'old', response: 'answer' }] as any[]

const cached = (id: string) =>
  ({
    id,
    name: id,
    isWorkflow: false,
    assistantIds: ['a1'],
    assistantData: [{ id: 'a1', name: 'A' }],
    history: [],
  } as any)

const serverChat = (history: unknown[] = []) =>
  ({
    json: async () => ({ id: 'chat-1', conversation_name: 'chat-1', history }),
  } as any)

describe('a send queued behind a Clear', () => {
  const stream = vi.mocked(api.stream)

  beforeEach(() => {
    vi.restoreAllMocks()
    resetEpoch.reset()
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }] as never
    appInfoStore.isConfigFetched = true
    sendRefusalStore.byChat = {}
    stream.mockReset().mockRejectedValue({ parsedError: { message: 'stop here' } })
    vi.spyOn(api, 'get').mockResolvedValue(serverChat())
    vi.spyOn(assistantsStore, 'getAssistant').mockResolvedValue({ id: 'a1', name: 'A' } as any)
    vi.spyOn(assistantsStore, 'updateRecentAssistants').mockImplementation(() => undefined)
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(toaster, 'error').mockImplementation(() => undefined as any)
    chatsStore.openedChatsHistory = [cached('chat-1'), cached('chat-2')]
    ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
    chatsStore.isNewChat = false
  })

  afterEach(() => {
    chatsStore.currentChat = null
    chatsStore.openedChatsHistory = []
    chatsStore.isNewChat = false
  })

  const queue = (extra: Record<string, unknown> = {}) => {
    const release = resetEpoch.hold('chat-1')
    const sending = chatGenerationStore.createChatGeneration({
      message: 'hi',
      assistantId: 'a1',
      ...extra,
    })
    return { release, sending }
  }
  const sentTo = () => stream.mock.calls.map(([url]) => url)
  const originTurns = () => chatsStore.openedChatsHistory[0].history.flat()
  const showOther = () => {
    ;[, chatsStore.currentChat] = chatsStore.openedChatsHistory
  }

  it.each([
    [
      'another chat is shown at release',
      () => {
        showOther()
      },
      () => {
        expect(originTurns().map((m) => m.request)).toEqual(['hi'])
        expect(chatsStore.openedChatsHistory[1].history).toEqual([])
        expect(chatsStore.currentChat?.id).toBe('chat-2')
      },
    ],
    [
      'the new-chat page is shown at release',
      () => {
        chatsStore.currentChat = { ...cached(''), name: '' }
        chatsStore.isNewChat = true
      },
      () => {
        expect(chatsStore.currentChat?.history).toEqual([])
      },
    ],
  ])('posts to the originating chat only, when %s', async (_, showElsewhere, expectShown) => {
    const create = vi.spyOn(chatsStore, 'createChat')
    const { release, sending } = queue()
    showElsewhere()

    release(false)
    await sending

    expect(create).not.toHaveBeenCalled()
    expect(sentTo()).toEqual(['v1/conversations/chat-1/messages'])
    expectShown()
  })

  it('sends only once the Clear in flight has settled, with the re-read history', async () => {
    let finish!: () => void
    vi.spyOn(api, 'delete').mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({} as any)
      })
    )
    chatsStore.openedChatsHistory[0].history = [turn]
    const clearing = chatsStore.clearChatHistory('chat-1')
    const sending = chatGenerationStore.createChatGeneration({ message: 'hi', assistantId: 'a1' })
    showOther()

    await Promise.resolve()
    expect(stream).not.toHaveBeenCalled()
    finish()
    await clearing
    await sending

    expect(sentTo()).toEqual(['v1/conversations/chat-1/messages'])
    expect(originTurns().map((m) => m.request)).toEqual(['hi'])
  })

  it('sends nothing and keeps the typed text when the chat cannot be read', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({ parsedError: { message: 'Not found' } })
    const { release, sending } = queue()
    showOther()

    release(false)
    await sending

    expect(stream).not.toHaveBeenCalled()
    expect(chatsStore.openedChatsHistory[1].history).toEqual([])
    expect(sendRefusalStore.byChat['chat-1']).toMatchObject({ text: 'Not found', message: 'hi' })
    expect(toaster.error).toHaveBeenCalledWith(
      'The message was not sent: the chat could not be loaded.'
    )
  })

  it('leaves no turn in the originating chat when a queued interactive answer fails', async () => {
    const { release, sending } = queue({ a2uiAction: { version: 'v0.9', action: {} } })
    showOther()

    release(false)
    await sending

    expect(sentTo()).toEqual(['v1/conversations/chat-1/messages'])
    expect(originTurns()).toEqual([])
  })

  it('sends no edit of a turn the Clear emptied, and says so', async () => {
    const { release, sending } = queue({ historyIndex: 0 })

    release(false)
    await sending

    expect(stream).not.toHaveBeenCalled()
    expect(originTurns()).toEqual([])
    expect(toaster.error).toHaveBeenCalledWith('The message was not sent: the chat was cleared.')
  })

  describe('the read of the originating chat while another is shown', () => {
    const failedTurn = [{ role: 'User', request: 'old', status: 'error' }] as any[]

    it.each([
      [
        'keeps the cached history while a reply streams into it',
        [{ role: 'User', request: 'q', response: 'par', inProgress: true }] as any[],
      ],
      ['keeps an unsaved failed turn the fetched history lacks', failedTurn],
    ])('%s', async (_, kept) => {
      chatsStore.openedChatsHistory[0].history = [kept]
      const { release, sending } = queue()
      showOther()

      release(false)
      await sending

      expect(chatsStore.openedChatsHistory[0].history[0]).toEqual(kept)
    })

    it('hands the post-Clear reset epoch to the epoch gate', async () => {
      const observe = vi.spyOn(resetEpoch, 'observeHistory')
      vi.spyOn(api, 'get').mockResolvedValue({
        json: async () => ({
          id: 'chat-1',
          history: [],
          live: { state: { reset_epoch: 'epoch-2' } },
        }),
      } as any)
      const { release, sending } = queue()
      showOther()

      release(false)
      await sending

      expect(observe).toHaveBeenCalledWith('chat-1', 'epoch-2')
    })
  })
})
