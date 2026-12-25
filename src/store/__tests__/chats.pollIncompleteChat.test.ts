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

import { CHAT_POLL_INTERVAL_MS, MAX_CHAT_POLL_ATTEMPTS } from '@/constants/chats'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  assistantRef,
  conversationState,
  createEventsClient,
  frame,
  turnFrames,
} from '@/store/__tests__/fixtures/conversationFeed'
import { pausedHistoryItemBackend } from '@/store/__tests__/fixtures/toolCallResume.fixtures'
import { appInfoStore } from '@/store/appInfo'
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationEventsStore } from '@/store/conversationEvents'
import {
  createConversationStreamClient,
  cursorCovered,
  pendingDecisionsStore,
} from '@/store/conversationStream'
import { responseReadyStore } from '@/store/responseReady'
import api from '@/utils/api'
import storage from '@/utils/storage'

import { chatsStore } from '../chats'

vi.mock('valtio', () => ({ proxy: vi.fn((obj) => obj), ref: vi.fn((obj) => obj) }))
vi.mock('@/utils/api', () => ({
  default: { delete: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn(), stream: vi.fn() },
  ABORT_ERROR: 'AbortError',
}))
vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/utils/storage', () => ({
  default: { put: vi.fn(), get: vi.fn(), getObject: vi.fn(), remove: vi.fn() },
}))
const mockRouter = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/hooks/useVueRouter', () => ({
  router: mockRouter,
  useVueRouter: () => ({ ...mockRouter, currentRoute: { value: { params: {} } } }),
}))

const advancePolls = async (count: number): Promise<void> => {
  if (count <= 0) return
  await vi.runOnlyPendingTimersAsync()
  await advancePolls(count - 1)
}

const mockUserStore = vi.hoisted(() => ({ user: { userId: 'user-1' } }))
vi.mock('@/store/user', () => ({ userStore: mockUserStore }))

describe('pollIncompleteChat and stopChatGeneration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.isConfigFetched = true
    vi.useFakeTimers()
    chatsStore.chats = []
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
  })

  it('does not trigger pollIncompleteChat on getChat for an in-progress workflow chat', async () => {
    const mockChatResponse = {
      id: 'chat-1',
      conversation_name: 'Active Chat',
      is_workflow_conversation: true,
      history: [
        {
          historyIndex: 0,
          message: 'Hello',
          date: '2026-09-08T12:00:00Z',
        },
        {
          historyIndex: 0,
          message: 'How can I assist?',
          date: '2026-09-08T12:00:01Z',
          in_progress: true,
        },
      ],
    }

    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockChatResponse),
    } as any)

    const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

    await chatsStore.getChat('chat-1')

    expect(spyPoll).not.toHaveBeenCalled()
  })

  it('does not poll an in-progress chat while a send stream of this tab owns it', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-own',
          conversation_name: 'Owned',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
            { historyIndex: 0, message: '', date: '2026-09-25T12:00:01Z', in_progress: true },
          ],
        }),
    } as any)
    chatGenerationStore.chatAbortControllers['chat-own'] = new AbortController()
    const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

    try {
      const opened = await chatsStore.getChat('chat-own')
      await advancePolls(2)

      expect(opened?.id).toBe('chat-own')
      expect(spyPoll).not.toHaveBeenCalled()
      expect(
        vi.mocked(api.get).mock.calls.filter(([url]) => url === 'v1/conversations/chat-own')
      ).toHaveLength(1)
    } finally {
      delete chatGenerationStore.chatAbortControllers['chat-own']
    }
  })

  it('calls pollIncompleteChat for a non-workflow in-progress chat when setOpenChat returns falsy', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-2',
          conversation_name: 'Non-workflow',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
            {
              historyIndex: 0,
              message: 'Pending',
              date: '2026-09-25T12:00:01Z',
              in_progress: true,
            },
          ],
        }),
    } as any)
    vi.spyOn(chatsStore, 'setOpenChat').mockImplementationOnce((newChat: any) => {
      chatsStore.currentChat = newChat
      return undefined as any
    })
    const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

    await chatsStore.getChat('chat-2')

    expect(spyPoll).toHaveBeenCalledWith('chat-2')
  })

  describe('getChat decides the poll from the transcript shown', () => {
    const finishedDto = (id: string) => ({
      id,
      conversation_name: 'Shown',
      is_workflow_conversation: false,
      history: [
        { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
        { historyIndex: 0, message: 'Done', date: '2026-09-25T12:00:01Z', in_progress: false },
      ],
    })
    const cachedChat = (id: string, turn: Record<string, unknown>) =>
      ({
        id,
        name: 'Shown',
        history: [[{ request: 'Hi', historyIndex: 0, createdAt: '2026-09-25T12:00:00Z', ...turn }]],
      } as any)

    it('polls when the cached copy is partial and inProgress though the fetched one is finished', async () => {
      chatsStore.openedChatsHistory = [
        cachedChat('chat-ac5', { response: 'part', inProgress: true }),
      ]
      vi.mocked(api.get).mockResolvedValue({
        json: () => Promise.resolve(finishedDto('chat-ac5')),
      } as any)
      const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

      await chatsStore.getChat('chat-ac5')
      await advancePolls(1)

      expect(spyPoll).toHaveBeenCalledWith('chat-ac5')
      expect(chatsStore.currentChat?.history[0][0].inProgress).toBeFalsy()
      expect(chatsStore.currentChat?.history[0][0].response).toBe('Done')
    })

    it('neither polls nor replaces a cached entry that holds only an unsaved auth prompt', async () => {
      const gate = {
        response: '',
        inProgress: false,
        gitlabAuthPrompt: { settingId: 's1', integrationName: 'GitLab' },
      }
      const cached = cachedChat('chat-ac6', gate)
      chatsStore.openedChatsHistory = [cached]
      vi.mocked(api.get).mockResolvedValue({
        json: () => Promise.resolve(finishedDto('chat-ac6')),
      } as any)
      const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

      await chatsStore.getChat('chat-ac6')

      expect(spyPoll).not.toHaveBeenCalled()
      expect(chatsStore.currentChat).toBe(cached)
      expect(chatsStore.currentChat?.history[0][0].gitlabAuthPrompt).toBeTruthy()
    })

    it('does not poll a partial cached entry while a stream of this tab owns the chat', async () => {
      chatsStore.openedChatsHistory = [
        cachedChat('chat-own2', { response: 'part', inProgress: true }),
      ]
      vi.mocked(api.get).mockResolvedValue({
        json: () => Promise.resolve(finishedDto('chat-own2')),
      } as any)
      chatGenerationStore.chatAbortControllers['chat-own2'] = new AbortController()
      const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

      try {
        await chatsStore.getChat('chat-own2')
        expect(spyPoll).not.toHaveBeenCalled()
      } finally {
        delete chatGenerationStore.chatAbortControllers['chat-own2']
      }
    })
  })

  describe('getChat with onlyIfStillShown', () => {
    const finishedDto = (id: string) => ({
      id,
      conversation_name: id,
      is_workflow_conversation: false,
      history: [{ historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' }],
    })
    const shownChat = (id: string) => ({ id, name: id, history: [] } as any)
    const pendingRead = (id: string) => {
      let land: () => void = () => undefined
      vi.mocked(api.get).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            land = () => resolve({ json: () => Promise.resolve(finishedDto(id)) } as any)
          })
      )
      return () => land()
    }

    it('leaves the chat, the last-chat entry and the recent list alone after a switch (AC9)', async () => {
      chatsStore.currentChat = shownChat('chat-old')
      const land = pendingRead('chat-old')
      const spyRecent = vi.spyOn(chatsStore, 'addRecentChat')
      const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

      const pending = chatsStore.getChat('chat-old', { onlyIfStillShown: true, saveAsRecent: true })
      chatsStore.currentChat = shownChat('chat-new')
      // The read starts once the config is known
      await vi.advanceTimersByTimeAsync(0)
      land()

      await expect(pending).resolves.toBeUndefined()
      expect(chatsStore.currentChat?.id).toBe('chat-new')
      expect(storage.put).not.toHaveBeenCalled()
      expect(spyRecent).not.toHaveBeenCalled()
      expect(spyPoll).not.toHaveBeenCalled()
    })

    it('proceeds when the user returned to the same chat while it was pending (AC9)', async () => {
      chatsStore.currentChat = shownChat('chat-back')
      const land = pendingRead('chat-back')

      const pending = chatsStore.getChat('chat-back', { onlyIfStillShown: true })
      chatsStore.currentChat = shownChat('chat-other')
      chatsStore.currentChat = shownChat('chat-back')
      // The read starts once the config is known
      await vi.advanceTimersByTimeAsync(0)
      land()

      await expect(pending).resolves.toMatchObject({ id: 'chat-back' })
      expect(storage.put).toHaveBeenCalledWith('user-1', 'last-chat-id', 'chat-back')
    })

    it('still selects the chat unconditionally by default (AC10)', async () => {
      chatsStore.currentChat = shownChat('chat-old')
      const land = pendingRead('chat-default')

      const pending = chatsStore.getChat('chat-default')
      // The read starts once the config is known
      await vi.advanceTimersByTimeAsync(0)
      land()

      await expect(pending).resolves.toMatchObject({ id: 'chat-default' })
      expect(chatsStore.currentChat?.id).toBe('chat-default')
    })
  })

  it('falls back to polling an opened in-progress chat whose events stream carries no turn', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-4',
          conversation_name: 'Events silent',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
            {
              historyIndex: 0,
              message: 'Pending',
              date: '2026-09-25T12:00:01Z',
              in_progress: true,
            },
          ],
        }),
    } as any)
    vi.spyOn(conversationEventsStore, 'carriesTurns').mockReturnValueOnce(false)
    // The events stream opens and stays silent
    vi.mocked(api.get).mockImplementationOnce(
      () =>
        new Promise(() => {
          // never answers
        })
    )
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-4',
          conversation_name: 'Events silent',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
            { historyIndex: 0, message: 'Answer', date: '2026-09-25T12:00:01Z' },
          ],
        }),
    } as any)

    const opened = await chatsStore.getChat('chat-4')
    await vi.runOnlyPendingTimersAsync()

    expect(api.get).toHaveBeenLastCalledWith('v1/conversations/chat-4', {
      signal: expect.any(AbortSignal),
    })
    expect(opened?.history[0][0].inProgress).toBe(false)
    expect(opened?.history[0][0].response).toBe('Answer')
  })

  it('a chat reopened during generation shows its files and finished state through the poll path', async () => {
    const markSpy = vi.spyOn(responseReadyStore, 'markResponseReady')
    const backend = (assistant: Record<string, unknown>) => ({
      json: () =>
        Promise.resolve({
          id: 'chat-5',
          conversation_name: 'Reopened',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Make a report', date: '2026-12-04T12:00:00Z' },
            { historyIndex: 0, date: '2026-12-04T12:00:01Z', ...assistant },
          ],
        }),
    })
    const running = backend({ message: '', in_progress: true })
    vi.mocked(api.get).mockResolvedValueOnce(running as any)
    vi.spyOn(conversationEventsStore, 'carriesTurns').mockReturnValue(false)
    // The events stream opens and carries no turn_frames
    vi.mocked(api.get).mockImplementationOnce(
      () =>
        new Promise(() => {
          // never answers
        })
    )
    vi.mocked(api.get)
      .mockResolvedValueOnce(running as any)
      .mockResolvedValueOnce(
        backend({ message: 'Report ready', in_progress: false, fileNames: ['report.csv'] }) as any
      )
    const chatGets = () =>
      vi.mocked(api.get).mock.calls.filter(([url]) => url === 'v1/conversations/chat-5').length

    const opened = await chatsStore.getChat('chat-5')
    // One poll at a time: the state read's deadline is a later timer
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

    const pending = () => opened!.history[0][0]
    expect(chatGets()).toBe(2)
    expect(pending().inProgress).toBe(true)
    expect(pending().generatedFileNames).toBeUndefined()
    expect(markSpy).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

    const finished = chatsStore.currentChat!.history[0][0]
    expect(chatGets()).toBe(3)
    expect(finished.generatedFileNames).toEqual(['report.csv'])
    expect(finished.inProgress).toBe(false)
    expect(finished.response).toBe('Report ready')
    expect(markSpy).toHaveBeenCalledTimes(1)

    await advancePolls(3)

    expect(chatGets()).toBe(3)
    expect(markSpy).toHaveBeenCalledTimes(1)
    markSpy.mockRestore()
    vi.mocked(conversationEventsStore.carriesTurns).mockRestore()
  })

  it('opens an in-progress non-workflow chat from history alone: no /stream request, no poll GET while events carry it', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-3',
          conversation_name: 'Non-workflow open',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-09-25T12:00:00Z' },
            {
              historyIndex: 0,
              message: 'Pending',
              date: '2026-09-25T12:00:01Z',
              in_progress: true,
            },
          ],
        }),
    } as any)
    vi.spyOn(conversationEventsStore, 'carriesTurns').mockReturnValueOnce(true)

    await chatsStore.getChat('chat-3')
    await vi.runOnlyPendingTimersAsync()

    expect(api.stream).not.toHaveBeenCalled()
    // The poll fallback stops at once: the events stream carries the turn. The open's own state
    // read is not a poll GET.
    const chatGets = vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => !/\/(events|state)$/.test(String(url)))
    expect(chatGets).toHaveLength(1)
  })

  it('starts no reattach for a paused entry loaded with in_progress=false (AC15)', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-paused',
          conversation_name: 'Paused',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, role: 'User', message: 'go', date: '2026-01-01T00:00:00.000Z' },
            { ...pausedHistoryItemBackend, historyIndex: 0 },
          ],
        }),
    } as any)
    const spyPoll = vi.spyOn(chatsStore, 'pollIncompleteChat')

    const opened = await chatsStore.getChat('chat-paused')
    await vi.runOnlyPendingTimersAsync()

    expect(opened?.history.at(-1)?.[0].inProgress).toBe(false)
    expect(api.stream).not.toHaveBeenCalled()
    expect(spyPoll).not.toHaveBeenCalled()
  })

  it('polls api and updates history reactively until complete', async () => {
    const initialChat = {
      id: 'chat-1',
      name: 'Active Chat',
      history: [
        [
          {
            request: 'Hello',
            response: 'How can I assist?',
            inProgress: true,
          },
        ],
      ],
    }

    chatsStore.openedChatsHistory = [initialChat as any]
    chatsStore.currentChat = initialChat as any

    const mockCompleteResponse = {
      id: 'chat-1',
      conversation_name: 'Active Chat',
      history: [
        {
          historyIndex: 0,
          message: 'Hello',
          date: '2026-09-08T12:00:00Z',
        },
        {
          historyIndex: 0,
          message: 'Here is the response',
          date: '2026-09-08T12:00:01Z',
          in_progress: false,
        },
      ],
    }

    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockCompleteResponse),
    } as any)

    chatsStore.pollIncompleteChat('chat-1')

    // Advance fake timers by polling interval
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

    expect(api.get).toHaveBeenCalledWith('v1/conversations/chat-1', {
      signal: expect.any(AbortSignal),
    })
    expect(initialChat.history[0][0].response).toBe('Here is the response')
    expect(initialChat.history[0][0].inProgress).toBe(false)
  })

  it('stopChatGeneration calls the conversation stop endpoint', () => {
    const mockController = { abort: vi.fn() }
    chatGenerationStore.chatAbortControllers['chat-1'] = mockController as any

    vi.mocked(api.post).mockResolvedValue({
      json: () => Promise.resolve({ message: 'Success' }),
    } as any)

    chatGenerationStore.stopChatGeneration('chat-1')

    expect(mockController.abort).toHaveBeenCalled()
    expect(api.post).toHaveBeenCalledWith('v1/conversations/chat-1/stop')
  })

  it('polls api and updates currentChat when chat is not in openedChatsHistory', async () => {
    const fallbackChat = {
      id: 'chat-fallback',
      name: 'Fallback Chat',
      history: [
        [
          {
            request: 'Question',
            response: 'Pending answer',
            inProgress: true,
          },
        ],
      ],
    }

    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = fallbackChat as any

    const mockCompleteResponse = {
      id: 'chat-fallback',
      conversation_name: 'Fallback Chat',
      history: [
        {
          historyIndex: 0,
          message: 'Question',
          date: '2026-09-08T12:00:00Z',
        },
        {
          historyIndex: 0,
          message: 'Answer resolved',
          date: '2026-09-08T12:00:01Z',
          in_progress: false,
        },
      ],
    }

    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockCompleteResponse),
    } as any)

    chatsStore.pollIncompleteChat('chat-fallback')

    await vi.advanceTimersByTimeAsync(2000)

    expect(api.get).toHaveBeenCalledWith('v1/conversations/chat-fallback', {
      signal: expect.any(AbortSignal),
    })
    expect(fallbackChat.history[0][0].response).toBe('Answer resolved')
    expect(fallbackChat.history[0][0].inProgress).toBe(false)
  })

  it('polls api immediately without delay when immediate=true', async () => {
    const immediateChat = {
      id: 'chat-immediate',
      name: 'Immediate Chat',
      history: [
        [
          {
            request: 'Fast question',
            response: '',
            inProgress: true,
          },
        ],
      ],
    }

    chatsStore.openedChatsHistory = [immediateChat as any]
    chatsStore.currentChat = immediateChat as any

    const mockResponse = {
      id: 'chat-immediate',
      conversation_name: 'Immediate Chat',
      history: [
        { historyIndex: 0, message: 'Fast question', date: '2026-09-23T12:00:00Z' },
        {
          historyIndex: 0,
          message: 'Immediate answer',
          date: '2026-09-23T12:00:01Z',
          in_progress: false,
        },
      ],
    }

    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockResponse),
    } as any)

    chatsStore.pollIncompleteChat('chat-immediate', true)

    await vi.advanceTimersByTimeAsync(0)

    expect(api.get).toHaveBeenCalledWith('v1/conversations/chat-immediate', {
      signal: expect.any(AbortSignal),
    })
    expect(chatsStore.currentChat?.history[0][0].response).toBe('Immediate answer')
    expect(chatsStore.currentChat?.history[0][0].inProgress).toBe(false)
  })

  it('resets inProgress flags when exceeding MAX_CHAT_POLL_ATTEMPTS', async () => {
    const stuckChat = {
      id: 'chat-stuck',
      name: 'Stuck Chat',
      history: [
        [
          {
            request: 'Stuck request',
            response: '',
            inProgress: true,
          },
        ],
      ],
    }

    chatsStore.openedChatsHistory = [stuckChat as any]
    chatsStore.currentChat = stuckChat as any

    const stillInProgressResponse = {
      id: 'chat-stuck',
      conversation_name: 'Stuck Chat',
      history: [
        { historyIndex: 0, message: 'Stuck request', date: '2026-09-23T12:00:00Z' },
        { historyIndex: 0, message: '', date: '2026-09-23T12:00:01Z', in_progress: true },
      ],
    }

    vi.mocked(api.get).mockResolvedValue({
      json: () => Promise.resolve(stillInProgressResponse),
    } as any)

    chatsStore.pollIncompleteChat('chat-stuck', true)

    // Advance poll attempts until max attempts exceeded
    await advancePolls(152)

    expect(chatsStore.currentChat?.history[0][0].inProgress).toBe(false)
  })

  describe('response-ready signal', () => {
    const openRunningChat = () => {
      const chat = {
        id: 'chat-r',
        name: 'Running',
        history: [[{ request: 'Hi', response: '', inProgress: true }]],
      }
      chatsStore.openedChatsHistory = [chat as any]
      chatsStore.currentChat = chat as any
    }

    const backendChat = (assistantMessage: string, inProgress: boolean, status?: string) => ({
      id: 'chat-r',
      conversation_name: 'Running',
      history: [
        { historyIndex: 0, message: 'Hi', date: '2026-10-15T12:00:00Z' },
        {
          historyIndex: 0,
          message: assistantMessage,
          date: '2026-10-15T12:00:01Z',
          in_progress: inProgress,
          status,
        },
      ],
    })

    it.each(['error', 'interrupted'])(
      'does not mark ready when the finished turn has status %s',
      async (status) => {
        const markSpy = vi.spyOn(responseReadyStore, 'markResponseReady')
        openRunningChat()
        vi.mocked(api.get).mockResolvedValueOnce({
          json: () => Promise.resolve(backendChat('Rate limit exceeded', false, status)),
        } as any)

        chatsStore.pollIncompleteChat('chat-r')
        await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

        expect(markSpy).not.toHaveBeenCalled()
        markSpy.mockRestore()
      }
    )

    it('marks the response ready once when polling sees the chat complete', async () => {
      const markSpy = vi.spyOn(responseReadyStore, 'markResponseReady')
      openRunningChat()
      vi.mocked(api.get).mockResolvedValueOnce({
        json: () => Promise.resolve(backendChat('Done', false)),
      } as any)

      chatsStore.pollIncompleteChat('chat-r')
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(markSpy).toHaveBeenCalledTimes(1)
      markSpy.mockRestore()
    })

    it('does not mark ready when the finished message carries no response', async () => {
      const markSpy = vi.spyOn(responseReadyStore, 'markResponseReady')
      openRunningChat()
      vi.mocked(api.get).mockResolvedValueOnce({
        json: () => Promise.resolve(backendChat('', false)),
      } as any)

      chatsStore.pollIncompleteChat('chat-r')
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(markSpy).not.toHaveBeenCalled()
      markSpy.mockRestore()
    })

    it('does not mark ready when the poll gives up on a still-running chat', async () => {
      const markSpy = vi.spyOn(responseReadyStore, 'markResponseReady')
      openRunningChat()
      vi.mocked(api.get).mockResolvedValue({
        json: () => Promise.resolve(backendChat('', true)),
      } as any)

      chatsStore.pollIncompleteChat('chat-r', true)
      await advancePolls(MAX_CHAT_POLL_ATTEMPTS + 2)

      expect(markSpy).not.toHaveBeenCalled()
      markSpy.mockRestore()
      vi.mocked(api.get).mockReset()
    })
  })

  describe('with the real events stream (AC2)', () => {
    const CHAT = 'chat-ac2'
    const running = {
      json: () =>
        Promise.resolve({
          id: CHAT,
          conversation_name: 'Live',
          is_workflow_conversation: false,
          history: [
            {
              historyIndex: 0,
              message: 'Hi',
              date: '2026-12-04T12:00:00Z',
              entryKey: assistantRef('req-1'),
            },
            {
              historyIndex: 0,
              message: '',
              date: '2026-12-04T12:00:01Z',
              in_progress: true,
              entryKey: assistantRef('req-1'),
            },
          ],
        }),
    }
    const chatGets = () =>
      vi.mocked(api.get).mock.calls.filter(([url]) => url === `v1/conversations/${CHAT}`).length

    const openLive = async () => {
      const client = createEventsClient()
      client.state.mockResolvedValue(conversationState('running'))
      conversationEventsStore.setClient(client)
      await chatsStore.getChat(CHAT)
      await vi.advanceTimersByTimeAsync(0)
      expect(conversationEventsStore.isAttached(CHAT)).toBe(true)
    }

    afterEach(() => {
      conversationEventsStore.detach(CHAT)
      conversationEventsStore.setClient(createConversationStreamClient())
      vi.mocked(api.get).mockReset()
    })

    it('makes no further GET once a turn_frames frame landed on an entry', async () => {
      vi.mocked(api.get).mockResolvedValueOnce(running as any)
      await openLive()

      conversationEventsStore._dispatch(
        CHAT,
        turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
      )
      await advancePolls(2)

      expect(chatGets()).toBe(1)
    })

    describe('a partial answer recovered idle (AC6)', () => {
      const finished = {
        json: () =>
          Promise.resolve({
            id: CHAT,
            conversation_name: 'Live',
            is_workflow_conversation: false,
            history: [
              {
                historyIndex: 0,
                message: 'Hi',
                date: '2026-12-04T12:00:00Z',
                entryKey: assistantRef('req-1'),
              },
              {
                historyIndex: 0,
                message: 'Hello world',
                date: '2026-12-04T12:00:01Z',
                entryKey: assistantRef('req-1'),
              },
            ],
          }),
      }
      const shownEntry = () => chatsStore.currentChat!.history.flat().at(-1)!

      /** Opens the chat live with the events request held, and lands a partial frame on its entry */
      const openPartial = async () => {
        const client = createEventsClient()
        const opened: { settle?: (outcome: Response | Error) => void } = {}
        client.events.mockImplementationOnce(
          () =>
            new Promise<Response>((resolve, reject) => {
              opened.settle = (outcome) =>
                outcome instanceof Response ? resolve(outcome) : reject(outcome)
            })
        )
        client.state.mockResolvedValue(conversationState('running'))
        conversationEventsStore.setClient(client)
        vi.mocked(api.get).mockResolvedValueOnce(running as any)
        await chatsStore.getChat(CHAT)
        // An earlier test's resync of this chat may hold the reopen up to 1.2 s; the poll is at 2 s
        await vi.advanceTimersByTimeAsync(1_500)
        expect(client.events).toHaveBeenCalledTimes(1)
        conversationEventsStore._dispatch(
          CHAT,
          turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
        )
        expect(conversationEventsStore.carriesTurns(CHAT)).toBe(true)
        expect(shownEntry().inProgress).toBe(true)
        client.state.mockResolvedValue(conversationState('idle'))
        vi.mocked(api.get).mockResolvedValue(finished as any)
        return (outcome: Response | Error) => opened.settle?.(outcome)
      }

      it('a resync with an idle state ends with the final response', async () => {
        const settle = await openPartial()

        settle(new Response('event: resync\ndata: {"reason":"listener_down"}\n\n'))
        await vi.advanceTimersByTimeAsync(0)

        expect(shownEntry().response).toBe('Hello world')
        expect(shownEntry().inProgress).toBe(false)
      })

      it('a refused cursor (422) with an idle state ends with the final response', async () => {
        const settle = await openPartial()

        settle(Object.assign(new Error('Invalid cursor'), { status: 422 }))
        await vi.advanceTimersByTimeAsync(0)

        expect(shownEntry().response).toBe('Hello world')
        expect(shownEntry().inProgress).toBe(false)
      })

      describe('a failed transcript request', () => {
        /** Recovers the partial reply idle with the first transcript GET failing */
        const recoverWithFailure = async () => {
          vi.spyOn(console, 'error').mockImplementation(() => undefined)
          const settle = await openPartial()
          vi.mocked(api.get).mockRejectedValueOnce(new Error('network'))
          settle(new Response('event: resync\ndata: {"reason":"listener_down"}\n\n'))
          await vi.advanceTimersByTimeAsync(0)
          expect(chatGets()).toBe(2)
          expect(shownEntry().inProgress).toBe(true)
        }

        it('is retried and the reply ends with the final response', async () => {
          await recoverWithFailure()

          await advancePolls(1)

          expect(chatGets()).toBe(3)
          expect(shownEntry().response).toBe('Hello world')
          expect(shownEntry().inProgress).toBe(false)
        })

        it('is not retried once the chat is open but no longer the shown chat', async () => {
          await recoverWithFailure()
          chatsStore.currentChat = null
          expect(chatsStore.openedChatsHistory.some((entry) => entry.id === CHAT)).toBe(true)

          await advancePolls(3)

          expect(chatGets()).toBe(2)
          expect(vi.getTimerCount()).toBe(0)
        })

        it('is not retried once a live reply carries the chat', async () => {
          await recoverWithFailure()
          const carries = vi.spyOn(conversationEventsStore, 'carriesTurns').mockReturnValue(true)

          await advancePolls(3)
          carries.mockRestore()

          expect(chatGets()).toBe(2)
          expect(vi.getTimerCount()).toBe(0)
        })

        it('is given up after MAX_CHAT_POLL_ATTEMPTS failures in a row', async () => {
          await recoverWithFailure()
          vi.mocked(api.get).mockRejectedValue(new Error('network'))

          await advancePolls(MAX_CHAT_POLL_ATTEMPTS + 3)

          expect(chatGets()).toBe(1 + MAX_CHAT_POLL_ATTEMPTS)
          expect(shownEntry().inProgress).toBe(true)
        })
      })
    })

    describe('a snapshot that is stale when it lands', () => {
      const finishedBody = {
        id: CHAT,
        conversation_name: 'Live',
        is_workflow_conversation: false,
        history: [
          {
            historyIndex: 0,
            message: 'Hi',
            date: '2026-12-04T12:00:00Z',
            entryKey: assistantRef('req-1'),
          },
          {
            historyIndex: 0,
            message: 'Hello world',
            date: '2026-12-04T12:00:01Z',
            entryKey: assistantRef('req-1'),
          },
        ],
      }
      const shown = () => chatsStore.currentChat!.history.flat().at(-1)!

      /** Opens the chat live with the poll stopped, then runs poll attempts up to `attempts` */
      const startPoll = async (attempts = 1, keepStream = false) => {
        const client = createEventsClient()
        client.state.mockResolvedValue(conversationState('running'))
        conversationEventsStore.setClient(client)
        vi.mocked(api.get).mockResolvedValueOnce(running as any)
        await chatsStore.getChat(CHAT)
        await vi.advanceTimersByTimeAsync(0)
        // The held connect's silence timer is not a poll timer: these tests count the poll's own
        if (!keepStream) conversationEventsStore.detach(CHAT)
        chatsStore.stopChatCompletionPoll(CHAT)
        vi.mocked(api.get).mockResolvedValue(running as any)
        chatsStore.pollIncompleteChat(CHAT, true)
        await advancePolls(attempts - 2)
        let land: (body?: unknown) => void = vi.fn()
        let fail: (error?: Error) => void = vi.fn()
        vi.mocked(api.get).mockResolvedValueOnce({
          json: () =>
            new Promise((resolve, reject) => {
              land = resolve
              fail = reject
            }),
        } as any)
        if (attempts > 1) await advancePolls(1)
        else {
          chatsStore.stopChatCompletionPoll(CHAT)
          chatsStore.pollIncompleteChat(CHAT, true)
        }
        await vi.advanceTimersByTimeAsync(0)
        const landing = (body: unknown = finishedBody) => {
          land(body)
          return vi.advanceTimersByTimeAsync(0)
        }
        landing.fail = (error = new Error('network')) => {
          fail(error)
          return vi.advanceTimersByTimeAsync(0)
        }
        return landing
      }

      afterEach(() => {
        delete chatGenerationStore.chatAbortControllers[CHAT]
      })

      it('is dropped when a local stream starts owning the chat during the request', async () => {
        const listItem = vi.spyOn(chatsStore, 'updateChatListItem')
        const ready = vi.spyOn(responseReadyStore, 'markResponseReady')
        const land = await startPoll()
        chatGenerationStore.chatAbortControllers[CHAT] = new AbortController()

        await land()

        expect(shown().response).not.toBe('Hello world')
        expect(shown().inProgress).toBe(true)
        expect(listItem).not.toHaveBeenCalled()
        expect(ready).not.toHaveBeenCalled()
      })

      it('is dropped when a frame lands while the body is read', async () => {
        const land = await startPoll(1, true)
        conversationEventsStore._dispatch(
          CHAT,
          turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
        )

        await land()

        expect(shown().response).not.toBe('Hello world')
        expect(shown().inProgress).toBe(true)
      })

      it('is dropped when the stream detaches after a frame landed', async () => {
        const land = await startPoll(1, true)
        conversationEventsStore._dispatch(
          CHAT,
          turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
        )
        conversationEventsStore.detach(CHAT)

        await land()

        expect(shown().response).not.toBe('Hello world')
      })

      it('schedules the next attempt after a drop before the last one', async () => {
        const land = await startPoll()
        chatGenerationStore.chatAbortControllers[CHAT] = new AbortController()
        await land()
        const before = chatGets()

        // The local owner still holds the chat: the next attempt exits before its request
        await advancePolls(1)

        expect(chatGets()).toBe(before)
        expect(vi.getTimerCount()).toBe(0)
      })

      it('clears the spinner after a drop at the last attempt with no owner left', async () => {
        const land = await startPoll(MAX_CHAT_POLL_ATTEMPTS)
        conversationEventsStore._dispatch(
          CHAT,
          turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
        )
        conversationEventsStore.detach(CHAT)

        await land(running.json ? await running.json() : undefined)

        expect(shown().inProgress).toBe(false)
        expect(vi.getTimerCount()).toBe(0)
      })

      it.each([
        ['keeps the spinner while the stream holds a cursor', 'carriesTurns', true, true],
        ['keeps the spinner while a connected stream holds a cursor', 'isConnected', true, true],
        [
          'clears the spinner when a disconnected stream backs nothing',
          'isConnected',
          false,
          false,
        ],
      ] as const)(
        '%s after a drop at the last attempt',
        async (_name, method, backs, inProgress) => {
          const land = await startPoll(MAX_CHAT_POLL_ATTEMPTS)
          conversationEventsStore._dispatch(
            CHAT,
            turnFrames(assistantRef('req-1'), 1, [frame({ generated_chunk: 'Hel' })])
          )
          conversationEventsStore.detach(CHAT)
          const cursor = vi
            .spyOn(conversationEventsStore, 'lastEventId')
            .mockReturnValue('cursor-1')
          const spied = vi.spyOn(conversationEventsStore, method).mockReturnValue(backs)

          await land(running.json ? await running.json() : undefined)
          cursor.mockRestore()
          spied.mockRestore()

          expect(shown().inProgress).toBe(inProgress)
          // A kept spinner leaves no poll timer behind
          if (inProgress) expect(vi.getTimerCount()).toBe(0)
        }
      )

      describe('a poll chain against Stop, delete and reopen', () => {
        /** What Stop does to the shown reply */
        const stopShownReply = () => {
          chatsStore.stopChatCompletionPoll(CHAT)
          chatsStore.currentChat!.history.flat().forEach((msg) => {
            msg.inProgress = false
          })
        }

        beforeEach(() => {
          vi.spyOn(console, 'error').mockImplementation(() => undefined)
        })

        it('Stop during the request: the landing snapshot is not applied nor rescheduled', async () => {
          const land = await startPoll()
          stopShownReply()

          await land(await running.json())

          expect(shown().inProgress).toBe(false)
          expect(vi.getTimerCount()).toBe(0)
        })

        it('Stop during the request: a rejection is neither retried nor logged', async () => {
          const land = await startPoll()
          stopShownReply()

          await land.fail()

          expect(console.error).not.toHaveBeenCalled()
          expect(shown().inProgress).toBe(false)
          expect(vi.getTimerCount()).toBe(0)
        })

        it('Stop while the retry timer is pending: the retry does not run', async () => {
          const land = await startPoll()
          await land.fail()
          expect(vi.getTimerCount()).toBe(1)
          const before = chatGets()
          stopShownReply()

          await advancePolls(2)

          expect(chatGets()).toBe(before)
          expect(vi.getTimerCount()).toBe(0)
        })

        it('its own re-poll keeps the new chain alive', async () => {
          const land = await startPoll()
          chatsStore.pollIncompleteChat(CHAT)

          await land(await running.json())

          // The new chain is the live one: the old request is dropped, the new timer survives
          expect(vi.getTimerCount()).toBe(1)
          vi.mocked(api.get).mockResolvedValue(running as any)
          const before = chatGets()
          await advancePolls(1)
          expect(chatGets()).toBe(before + 1)
        })

        it('deleteChat invalidates the poll in flight: nothing is written back', async () => {
          vi.mocked(api.delete).mockResolvedValue({ json: () => Promise.resolve({}) } as any)
          const land = await startPoll()
          const listItem = vi.spyOn(chatsStore, 'updateChatListItem')
          const ready = vi.spyOn(responseReadyStore, 'markResponseReady')
          const before = JSON.stringify(chatsStore.currentChat)
          chatsStore.deleteChat(CHAT)

          await land()

          expect(JSON.stringify(chatsStore.currentChat)).toBe(before)
          expect(listItem).not.toHaveBeenCalled()
          expect(ready).not.toHaveBeenCalled()
          expect(vi.getTimerCount()).toBe(0)
        })

        describe('Stop, reopen, then the old request ends', () => {
          const reopened = async (attempts = 1) => {
            const land = await startPoll(attempts)
            chatsStore.stopChatCompletionPoll(CHAT)
            vi.mocked(api.get).mockResolvedValue(running as any)
            chatsStore.pollIncompleteChat(CHAT)
            // The new chain's timer, and the deadline of the old request still in flight
            expect(vi.getTimerCount()).toBe(2)
            return land
          }
          const expectNewChainLives = async () => {
            expect(vi.getTimerCount()).toBe(1)
            chatsStore.stopChatCompletionPoll(CHAT)
            expect(vi.getTimerCount()).toBe(0)
          }

          it('as a snapshot', async () => {
            const land = await reopened()
            await land(await running.json())
            await expectNewChainLives()
          })

          it('as an error', async () => {
            const land = await reopened()
            await land.fail()
            await expectNewChainLives()
          })

          it('as the last attempt', async () => {
            const land = await reopened(MAX_CHAT_POLL_ATTEMPTS)
            await land(await running.json())
            await expectNewChainLives()
          })
        })
      })

      it('leaves the spinner after a drop at the last attempt while an owner remains', async () => {
        const land = await startPoll(MAX_CHAT_POLL_ATTEMPTS)
        chatGenerationStore.chatAbortControllers[CHAT] = new AbortController()

        await land(await running.json())

        expect(shown().inProgress).toBe(true)
        expect(vi.getTimerCount()).toBe(0)
      })
    })

    it('keeps polling when the turn frames are dropped by placement', async () => {
      vi.mocked(api.get).mockResolvedValueOnce(running as any)
      await openLive()
      // The placement refresh does not find the frames' entry, nor does the retry
      vi.mocked(api.get).mockResolvedValueOnce(running as any)
      conversationEventsStore._dispatch(
        CHAT,
        turnFrames(assistantRef('ghost'), 1, [frame({ generated_chunk: 'x' })])
      )
      await vi.advanceTimersByTimeAsync(0)
      vi.mocked(api.get).mockResolvedValueOnce(running as any)
      conversationEventsStore._dispatch(CHAT, conversationState('running'))
      await vi.advanceTimersByTimeAsync(0)
      vi.mocked(api.get).mockResolvedValueOnce(running as any)

      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(chatGets()).toBe(4)
    })
  })
})

describe('history reads that stall after the headers (AC7)', () => {
  const CHAT = 'chat-stall'
  const STALL_MS = 30_000
  const stalledBody = {
    json: () =>
      new Promise(() => {
        // never settles
      }),
  }
  const finished = {
    json: () =>
      Promise.resolve({
        id: CHAT,
        conversation_name: 'Stalled',
        is_workflow_conversation: false,
        history: [{ historyIndex: 0, message: 'Hi', date: '2026-12-07T12:00:00Z' }],
      }),
  }
  const chatGets = () =>
    vi.mocked(api.get).mock.calls.filter(([url]) => url === `v1/conversations/${CHAT}`).length
  const liveBody = (extra: Record<string, unknown> = {}, assistantType = 'codeminion') => ({
    json: () =>
      Promise.resolve({
        id: CHAT,
        conversation_name: 'Live',
        is_workflow_conversation: false,
        assistant_data: [{ assistant_id: 'a1', assistant_type: assistantType }],
        history: [{ historyIndex: 0, message: 'Hi', date: '2026-12-07T12:00:00Z' }],
        ...extra,
      }),
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockReset()
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }] as never
    appInfoStore.isConfigFetched = true
    chatsStore.chats = []
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
  })

  afterEach(() => {
    chatsStore.stopChatCompletionPoll(CHAT)
    vi.useRealTimers()
  })

  it('getChat rejects after the deadline and passes an abort signal to the request', async () => {
    vi.mocked(api.get).mockResolvedValueOnce(stalledBody as any)

    const outcome = chatsStore.getChat(CHAT).then(
      () => 'resolved',
      (error: Error) => error.message
    )
    await vi.advanceTimersByTimeAsync(STALL_MS)

    expect(await outcome).toBe(`History read timed out after ${STALL_MS} ms`)
    expect(vi.mocked(api.get).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) })
  })

  it('getChat hands the live cursor and approvals to refreshState, and none when absent', async () => {
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    const decisions = [{ id: 'd1' }]
    const wrapped = decisions.map((item) => ({ type: 'decision', item }))
    vi.mocked(api.get).mockResolvedValue(
      liveBody({ live: { cursor: 'c-1', decisions: wrapped } }) as any
    )

    await chatsStore.getChat(CHAT)
    expect(refresh).toHaveBeenLastCalledWith(expect.anything(), {
      cursor: 'c-1',
      approvals: decisions,
    })

    chatsStore.currentChat = null
    chatsStore.openedChatsHistory = []
    vi.mocked(api.get).mockResolvedValue(liveBody() as any)
    await chatsStore.getChat(CHAT)
    expect(refresh).toHaveBeenLastCalledWith(expect.anything(), undefined)
    refresh.mockRestore()
  })

  it('getChat seeds no cursor when the cached in-progress transcript was kept, but keeps the approvals', async () => {
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    const decisions = [{ id: 'd1' }]
    chatsStore.openedChatsHistory = [
      {
        id: CHAT,
        history: [[{ inProgress: true, response: 'partial' }]],
        assistantData: [{ id: 'a1', type: 'codeminion' }],
      },
    ] as any
    vi.mocked(api.get).mockResolvedValueOnce(
      liveBody({
        live: { cursor: 'c-1', decisions: decisions.map((item) => ({ type: 'decision', item })) },
      }) as any
    )

    await chatsStore.getChat(CHAT)

    expect(refresh).toHaveBeenLastCalledWith(expect.anything(), {
      cursor: null,
      approvals: decisions,
    })
    refresh.mockRestore()
  })

  it('a cached regular chat and a poll are read without include_live, and a response without live seeds nothing', async () => {
    const refresh = vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    chatsStore.openedChatsHistory = [
      { id: CHAT, history: [], assistantData: [{ id: 'a1', type: 'regular' }] },
    ] as any
    vi.mocked(api.get).mockResolvedValueOnce(liveBody({}, 'regular') as any)

    await chatsStore.getChat(CHAT)

    expect(vi.mocked(api.get).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) })
    expect(refresh).toHaveBeenLastCalledWith(expect.anything(), undefined)
    refresh.mockRestore()

    vi.mocked(api.get).mockClear()
    vi.mocked(api.get).mockResolvedValue(finished as any)
    chatsStore.currentChat = { id: CHAT, history: [[{ inProgress: true }]] } as any
    chatsStore.pollIncompleteChat(CHAT, true)
    await vi.advanceTimersByTimeAsync(1)

    expect(vi.mocked(api.get).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) })
  })

  describe('a seeded cursor backs the transcript only while the stream is live (AR-6)', () => {
    const openChat = () =>
      ({ id: CHAT, history: [[{ inProgress: true, message: 'cached' }]] } as any)
    const answered = {
      json: () =>
        Promise.resolve({
          id: CHAT,
          conversation_name: 'Answered',
          is_workflow_conversation: false,
          history: [
            { historyIndex: 0, message: 'Hi', date: '2026-12-07T12:00:00Z' },
            { historyIndex: 0, message: 'Done', assistantId: 'a1', date: '2026-12-07T12:00:01Z' },
          ],
        }),
    }
    const shownMessage = () => chatsStore.currentChat!.history[0][0].message
    const downStream = async () => {
      chatsStore.currentChat = openChat()
      const client = createEventsClient()
      client.events.mockRejectedValue(Object.assign(new Error('Bad gateway'), { status: 502 }))
      conversationEventsStore.setClient(client)
      conversationEventsStore.attach(chatsStore.currentChat!, 'c-1')
      await vi.advanceTimersByTimeAsync(0)
    }

    afterEach(() => {
      conversationEventsStore.detach(CHAT)
      conversationEventsStore.setClient(createConversationStreamClient())
      vi.mocked(api.get).mockReset()
    })

    it('replaces an incomplete chat when the events stream answers 502 and no frame landed', async () => {
      await downStream()
      expect(conversationEventsStore.lastEventId(CHAT)).toBe('c-1')
      expect(conversationEventsStore.isConnected(CHAT)).toBe(false)
      vi.mocked(api.get).mockResolvedValue(finished as any)

      chatsStore.pollIncompleteChat(CHAT)
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(api.get).toHaveBeenCalledTimes(1)
      expect(shownMessage()).not.toBe('cached')
    })

    it('reads the state once when the poll finds the turn finished and the stream cannot be reached (B1)', async () => {
      await downStream()
      const settle = vi.spyOn(conversationEventsStore, 'settleState').mockResolvedValue(undefined)
      vi.mocked(api.get).mockResolvedValue(answered as any)

      chatsStore.pollIncompleteChat(CHAT)
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(settle).toHaveBeenCalledTimes(1)
      expect(settle).toHaveBeenCalledWith(expect.objectContaining({ id: CHAT }))
      settle.mockRestore()
    })

    it('reads no state when the poll finishes a chat that has no events listener', async () => {
      chatsStore.currentChat = openChat()
      const settle = vi.spyOn(conversationEventsStore, 'settleState').mockResolvedValue(undefined)
      vi.mocked(api.get).mockResolvedValue(answered as any)

      chatsStore.pollIncompleteChat(CHAT)
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(settle).not.toHaveBeenCalled()
      settle.mockRestore()
    })

    it('leaves the transcript while the events stream is connected', async () => {
      chatsStore.currentChat = openChat()
      const client = createEventsClient()
      client.events.mockResolvedValue(new Response(new ReadableStream()))
      conversationEventsStore.setClient(client)
      conversationEventsStore.attach(chatsStore.currentChat!, 'c-1')
      await vi.advanceTimersByTimeAsync(0)
      expect(conversationEventsStore.isConnected(CHAT)).toBe(true)
      vi.mocked(api.get).mockResolvedValue(finished as any)

      chatsStore.pollIncompleteChat(CHAT)
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(api.get).not.toHaveBeenCalled()
      expect(shownMessage()).toBe('cached')
    })

    describe('a poll install re-seeds the stream from the snapshot', () => {
      const runningBody = (extra: Record<string, unknown>, assistantType: string) => ({
        json: () =>
          Promise.resolve({
            id: CHAT,
            conversation_name: 'Running',
            is_workflow_conversation: false,
            assistant_data: [{ assistant_id: 'a1', assistant_type: assistantType }],
            history: [
              { historyIndex: 0, message: 'Hi', date: '2026-12-07T12:00:00Z' },
              {
                historyIndex: 0,
                message: 'Working',
                assistantId: 'a1',
                date: '2026-12-07T12:00:01Z',
                in_progress: true,
              },
            ],
            ...extra,
          }),
      })
      const decisionItem = { item_id: 'd1', requested_by: { kind: 'tool', id: 's', name: 'S' } }

      it.each([
        [
          'a live body',
          'codeminion',
          { live: { cursor: 'c-seed', decisions: [{ type: 'decision', item: decisionItem }] } },
          true,
          true,
          null,
        ],
        ['a regular body', 'regular', {}, false, false, null],
        [
          'a live body at the cursor the stream already holds',
          'codeminion',
          { live: { cursor: 'c-seed', decisions: [] } },
          true,
          false,
          'c-seed',
        ],
      ])('%s', async (_name, assistantType, extra, live, reseeded, ownCursor) => {
        chatsStore.currentChat = {
          ...openChat(),
          assistantData: [{ id: 'a1', type: assistantType }],
        } as any
        chatsStore.openedChatsHistory = [chatsStore.currentChat!]
        const client = createEventsClient()
        // A stream seeded from its own cursor is still connecting: its connect has not answered
        if (!ownCursor) client.events.mockResolvedValue(new Response(new ReadableStream()))
        client.state.mockResolvedValue(conversationState('running'))
        conversationEventsStore.setClient(client)
        // A stream with no cursor of its own: the poll is not held
        conversationEventsStore.attach(chatsStore.currentChat!, ownCursor ?? undefined)
        await vi.advanceTimersByTimeAsync(0)
        expect(conversationEventsStore.isConnected(CHAT)).toBe(!ownCursor)
        vi.mocked(api.get).mockResolvedValue(runningBody(extra, assistantType) as any)
        const detach = vi.spyOn(conversationEventsStore, 'detach')

        chatsStore.pollIncompleteChat(CHAT)
        await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

        expect(api.get).toHaveBeenCalledTimes(1)
        if (live) {
          expect(vi.mocked(api.get).mock.calls[0][1]).toMatchObject({
            params: { include_live: true },
          })
        }
        if (reseeded) {
          expect(client.state).toHaveBeenCalledTimes(1)
          expect(client.events).toHaveBeenCalledTimes(2)
          expect((client.events.mock.calls[1] as unknown[])[1]).toBe('c-seed')
          expect(pendingDecisionsStore.list(CHAT).map((item) => item.item_id)).toEqual(['d1'])
          chatsStore.currentChat!.history.flat().forEach((entry) => {
            expect(cursorCovered.has(CHAT, entry)).toBe(true)
          })
        } else {
          if (!live) {
            expect(vi.mocked(api.get).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) })
          }
          expect(detach).not.toHaveBeenCalled()
          expect(client.state).not.toHaveBeenCalled()
          expect(client.events).toHaveBeenCalledTimes(1)
        }
        detach.mockRestore()
      })
    })

    it('leaves the transcript once a frame landed, though the stream is down again', async () => {
      await downStream()
      conversationEventsStore.noteTurnCarried(CHAT)
      vi.mocked(api.get).mockResolvedValue(finished as any)

      chatsStore.pollIncompleteChat(CHAT)
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

      expect(api.get).not.toHaveBeenCalled()
      expect(shownMessage()).toBe('cached')
    })
  })

  it('a poll snapshot read while a frame lands is dropped, never installed behind it', async () => {
    chatsStore.currentChat = {
      id: CHAT,
      history: [[{ inProgress: true, message: 'cached' }]],
    } as any
    vi.mocked(api.get).mockImplementation(async () => {
      conversationEventsStore.noteTurnCarried(CHAT)
      return finished as any
    })

    chatsStore.pollIncompleteChat(CHAT)
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)

    expect(chatsStore.currentChat!.history[0][0].message).toBe('cached')
  })

  it('a poll whose body stalls retries through the backoff', async () => {
    chatsStore.currentChat = { id: CHAT, history: [[{ inProgress: true }]] } as any
    vi.mocked(api.get)
      .mockResolvedValueOnce(stalledBody as any)
      .mockResolvedValue(finished as any)

    chatsStore.pollIncompleteChat(CHAT, true)
    await vi.advanceTimersByTimeAsync(STALL_MS - 1)
    expect(chatGets()).toBe(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(console.error).toHaveBeenCalledWith(
      `Error polling incomplete chat ${CHAT}:`,
      expect.objectContaining({ message: `History read timed out after ${STALL_MS} ms` })
    )
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS)
    expect(chatGets()).toBe(2)
  })

  it('passes sessionStopped into transformChatBEtoFE when polling a stopped session (CR-011)', async () => {
    const initialChat = {
      id: 'chat-poll-stopped',
      name: 'Stopped BG',
      history: [[{ request: 'Run', response: '', inProgress: true }]],
    }
    chatsStore.openedChatsHistory = [initialChat as any]
    chatsStore.currentChat = initialChat as any

    vi.mocked(api.get).mockResolvedValueOnce({
      json: () =>
        Promise.resolve({
          id: 'chat-poll-stopped',
          conversation_name: 'Stopped BG',
          live: {
            state: {
              reply: 'idle',
              can_stop: false,
              input: 'continue',
              sources: {
                codeminion: {
                  reply: 'idle',
                  can_stop: false,
                  input: 'continue',
                  status: 'stopped',
                  detail: {},
                },
              },
            },
          },
          history: [
            { historyIndex: 0, role: 'user', message: 'Run', date: '2026-12-23T12:00:00Z' },
            {
              historyIndex: 0,
              role: 'assistant',
              message: 'Done',
              date: '2026-12-23T12:00:01Z',
              in_progress: false,
              thoughts: [
                {
                  id: 'agent:bg:task-1',
                  author_name: 'Run',
                  message: 'running...',
                  in_progress: true,
                  metadata: {
                    background_task: {
                      task_id: 'task-1',
                      kind: 'command',
                      state: 'running',
                      exit_code: null,
                    },
                  },
                },
              ],
            },
          ],
        }),
    } as any)

    chatsStore.pollIncompleteChat('chat-poll-stopped', true)
    await vi.advanceTimersByTimeAsync(0)

    expect((initialChat.history[0][0] as any).thoughts?.[0]).toMatchObject({
      in_progress: false,
      aborted: true,
      metadata: { background_task: { state: 'stopped' } },
    })
  })
})
