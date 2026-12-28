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

import { AssistantType } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

import { appInfoStore } from '../appInfo'
import { chatsStore, mergeModelSettings } from '../chats'
import { conversationEventsStore } from '../conversationEvents'
import { conversationStateStore } from '../conversationState'
import { resetEpoch } from '../resetEpoch'

describe('chatsStore.getModelsForCurrentChat', () => {
  const mockModels = [
    { value: 'gpt-4', label: 'GPT-4', isPremium: true },
    { value: 'gpt-3.5', label: 'GPT-3.5', isPremium: false },
    { value: 'claude-3', label: 'Claude 3', isPremium: false },
  ]

  const mockProjectModels = [
    { value: 'gpt-4', label: 'GPT-4', isPremium: true },
    { value: 'claude-3', label: 'Claude 3', isPremium: false },
  ]

  const mockRouters = [
    { value: 'smart-router', label: 'Smart Router', tiers: {} as any },
    { value: 'other-router', label: 'Other Router', tiers: {} as any },
  ]

  const projectRouterEntry = { value: 'smart-router', label: 'Smart Router', isRouter: true }

  const setProjectModels = (models: unknown[]) => {
    appInfoStore.getProjectLLMModels = vi.fn().mockResolvedValue(models)
  }

  beforeEach(() => {
    vi.clearAllMocks()
    chatsStore.currentChat = null
    chatsStore.filteredModels = []
    chatsStore.filteredRouters = []
    chatsStore.filteredModelsProjectId = null
    appInfoStore.llmModels = mockModels
    appInfoStore.llmRouters = mockRouters
    appInfoStore.projectLlmRouters = { zoo: mockRouters, 'next-project': mockRouters }
    setProjectModels([...mockProjectModels, projectRouterEntry])
  })

  afterEach(() => {
    chatsStore.currentChat = null
    chatsStore.filteredModels = []
    chatsStore.filteredRouters = []
    chatsStore.filteredModelsProjectId = null
  })

  it('returns the project models without routers for a chat with projectId', async () => {
    chatsStore.currentChat = { id: '1', projectId: 'zoo', llmModel: 'gpt-4' } as any

    const result = await chatsStore.getModelsForCurrentChat()

    expect(appInfoStore.getProjectLLMModels).toHaveBeenCalledWith('zoo')
    expect(result).toEqual(mockProjectModels)
    expect(chatsStore.filteredModels).toEqual(mockProjectModels)
    expect(chatsStore.filteredModelsProjectId).toBe('zoo')
  })

  it('keeps only the routers the project list names, with their full router options', async () => {
    chatsStore.currentChat = { id: '2', projectId: 'zoo', llmModel: 'gpt-4' } as any

    await chatsStore.getModelsForCurrentChat()

    expect(chatsStore.filteredRouters).toEqual([mockRouters[0]])
  })

  it('offers a project router missing from the list loaded without a project', async () => {
    appInfoStore.llmRouters = [mockRouters[1]]
    chatsStore.currentChat = { id: '2', projectId: 'zoo', llmModel: 'smart-router' } as any

    await chatsStore.getModelsForCurrentChat()

    expect(chatsStore.filteredRouters).toEqual([mockRouters[0]])
  })

  it('offers no routers from an earlier response when the project request fails', async () => {
    setProjectModels([])
    chatsStore.currentChat = { id: '2', projectId: 'zoo', llmModel: 'smart-router' } as any

    await chatsStore.getModelsForCurrentChat()

    expect(chatsStore.filteredRouters).toEqual([])
  })

  it('returns all models and routers for a chat without projectId', async () => {
    chatsStore.currentChat = { id: '3', llmModel: 'gpt-4' } as any

    const result = await chatsStore.getModelsForCurrentChat()

    expect(appInfoStore.getProjectLLMModels).not.toHaveBeenCalled()
    expect(result).toEqual(mockModels)
    expect(chatsStore.filteredRouters).toEqual(mockRouters)
  })

  it('handles errors gracefully', async () => {
    chatsStore.currentChat = { id: '4', projectId: 'invalid', llmModel: 'gpt-4' } as any
    appInfoStore.getProjectLLMModels = vi.fn().mockRejectedValue(new Error('Network error'))
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(chatsStore.getModelsForCurrentChat()).rejects.toThrow('Network error')

    expect(consoleErrorSpy).toHaveBeenCalled()
    consoleErrorSpy.mockRestore()
  })

  it('keeps the previous project identity until the new lists arrive', async () => {
    chatsStore.filteredModels = mockProjectModels
    chatsStore.filteredModelsProjectId = 'previous-project'
    chatsStore.currentChat = { id: 'chat-b', projectId: 'next-project' } as any
    let resolveModels!: (models: unknown[]) => void
    appInfoStore.getProjectLLMModels = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveModels = resolve
      })
    )

    const pending = chatsStore.getModelsForCurrentChat()
    await Promise.resolve()

    expect(chatsStore.filteredModelsProjectId).toBe('previous-project')

    resolveModels([...mockProjectModels, projectRouterEntry])
    await pending

    expect(chatsStore.filteredModelsProjectId).toBe('next-project')
    expect(chatsStore.filteredModels).toEqual(mockProjectModels)
    expect(chatsStore.filteredRouters).toEqual([mockRouters[0]])
  })

  it.each(['previous-project', 'next-project'])(
    'ignores an older response for %s arriving after the current request completes',
    async (previousProjectId) => {
      let resolvePrevious!: (models: unknown[]) => void
      appInfoStore.getProjectLLMModels = vi
        .fn()
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolvePrevious = resolve
          })
        )
        .mockResolvedValueOnce([mockModels[1], projectRouterEntry])
      chatsStore.currentChat = { id: 'chat-a', projectId: previousProjectId } as any
      const previousRequest = chatsStore.getModelsForCurrentChat()

      chatsStore.currentChat = { id: 'chat-b', projectId: 'next-project' } as any
      await chatsStore.getModelsForCurrentChat()
      resolvePrevious(mockProjectModels)
      await previousRequest

      expect(chatsStore.filteredModels).toEqual([mockModels[1]])
      expect(chatsStore.filteredRouters).toEqual([mockRouters[0]])
      expect(chatsStore.filteredModelsProjectId).toBe('next-project')
    }
  )

  it('keeps loading the current project when an older request finishes first', async () => {
    let resolvePrevious!: (models: unknown[]) => void
    let resolveCurrent!: (models: unknown[]) => void
    appInfoStore.getProjectLLMModels = vi
      .fn()
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolvePrevious = resolve
        })
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveCurrent = resolve
        })
      )
    chatsStore.currentChat = { id: 'chat-a', projectId: 'previous-project' } as any
    const previousRequest = chatsStore.getModelsForCurrentChat()
    chatsStore.currentChat = { id: 'chat-b', projectId: 'next-project' } as any
    const currentRequest = chatsStore.getModelsForCurrentChat()

    resolvePrevious(mockProjectModels)
    await previousRequest

    expect(chatsStore.loading).toBe(true)
    expect(chatsStore.filteredModelsProjectId).toBeNull()
    expect(chatsStore.filteredModels).toEqual([])
    expect(chatsStore.filteredRouters).toEqual([])

    resolveCurrent([mockModels[1], projectRouterEntry])
    await currentRequest

    expect(chatsStore.loading).toBe(false)
    expect(chatsStore.filteredModelsProjectId).toBe('next-project')
    expect(chatsStore.filteredModels).toEqual([mockModels[1]])
    expect(chatsStore.filteredRouters).toEqual([mockRouters[0]])
  })
})

describe('chatsStore.clearChatHistory', () => {
  const ok = {} as any

  const shown = () => ({ id: 'chat-1', history: [] } as any)

  beforeEach(() => {
    appInfoStore.isConfigFetched = true
    vi.restoreAllMocks()
    chatsStore.currentChat = shown()
    chatsStore.openedChatsHistory = []
  })

  afterEach(() => {
    chatsStore.currentChat = null
    chatsStore.openedChatsHistory = []
  })

  it('sends the DELETE with the global error handling, reloads only while still shown and publishes no Clear state', async () => {
    const del = vi.spyOn(api, 'delete').mockResolvedValue(ok)
    const reload = vi.spyOn(chatsStore, 'getChat').mockResolvedValue(undefined)
    const listItem = vi.spyOn(chatsStore, 'updateChatListItem').mockImplementation(() => undefined)

    await chatsStore.clearChatHistory('chat-1')

    expect(del).toHaveBeenCalledWith('v1/conversations/chat-1/history')
    expect(reload).toHaveBeenCalledWith('chat-1', { onlyIfStillShown: true })
    expect(listItem).not.toHaveBeenCalled()
    expect(chatsStore).not.toHaveProperty('clearByChat')
  })

  it('rejects with the DELETE error, so the global handling can show it, and does not reload', async () => {
    vi.spyOn(api, 'delete').mockRejectedValue({ status: 500 })
    const reload = vi.spyOn(chatsStore, 'getChat').mockResolvedValue(undefined)

    await expect(chatsStore.clearChatHistory('chat-1')).rejects.toEqual({ status: 500 })

    expect(reload).not.toHaveBeenCalled()
  })

  it('rejects when the reload fails, with no toast, shows no old history and detaches the stream', async () => {
    vi.spyOn(api, 'delete').mockResolvedValue(ok)
    vi.spyOn(chatsStore, 'getChat').mockRejectedValue(new Error('load failed'))
    const toast = vi.spyOn(toaster, 'error').mockImplementation(() => undefined as any)
    const detach = vi.spyOn(conversationEventsStore, 'detach')
    chatsStore.currentChat = { id: 'chat-1', history: [[{ message: 'old' }]] } as any

    await expect(chatsStore.clearChatHistory('chat-1')).rejects.toThrow('load failed')

    expect(toast).not.toHaveBeenCalled()
    expect(chatsStore.currentChat?.history).toEqual([])
    expect(detach).toHaveBeenCalledWith('chat-1')
  })

  it('drops the cached history and leaves a chat the user left alone', async () => {
    vi.spyOn(api, 'delete').mockResolvedValue(ok)
    const reload = vi.spyOn(chatsStore, 'getChat').mockResolvedValue(undefined)
    chatsStore.openedChatsHistory = [{ id: 'chat-1', history: [[{ message: 'old' }]] }] as any
    chatsStore.currentChat = { id: 'chat-2', history: [] } as any

    await chatsStore.clearChatHistory('chat-1')

    expect(chatsStore.openedChatsHistory[0].history).toEqual([])
    expect(reload).not.toHaveBeenCalled()
    expect(chatsStore.currentChat?.id).toBe('chat-2')
  })
})

describe('chatsStore.updateChat with the default model', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    chatsStore.currentChat = null
    chatsStore.chats = []
    chatsStore.isNewChat = false
  })

  it('clears the effective model locally when the pick goes back to null, outside the PUT payload', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ json: async () => ({}) } as any)
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1', llmModel: 'gpt-4', effectiveModel: 'gpt-4' } as any
    chatsStore.chats = [{ id: 'chat-1', llmModel: 'gpt-4', effectiveModel: 'gpt-4' } as any]

    await chatsStore.updateChat('chat-1', { llmModel: null })

    expect(chatsStore.currentChat?.effectiveModel).toBeNull()
    expect((chatsStore.chats[0] as any).effectiveModel).toBeNull()
    expect(JSON.stringify(put.mock.calls[0][1])).not.toContain('effective')
  })

  it('keeps the effective model when another field changes', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({ json: async () => ({}) } as any)
    chatsStore.currentChat = { id: 'chat-1', effectiveModel: 'gpt-4' } as any

    await chatsStore.updateChat('chat-1', { name: 'Renamed' })

    expect(chatsStore.currentChat?.effectiveModel).toBe('gpt-4')
  })
})

describe('the "picked here" model mark', () => {
  const deferredPuts = () => {
    const resolvers: Array<() => void> = []
    const put = vi.spyOn(api, 'put').mockImplementation(
      () =>
        new Promise((r) => {
          resolvers.push(() => r({ json: async () => ({}) }))
        }) as any
    )
    return { put, resolve: (index: number) => resolvers[index]() }
  }

  afterEach(() => {
    vi.restoreAllMocks()
    chatsStore.currentChat = null
    chatsStore.isNewChat = false
    chatsStore.clearModelPickedHere('chat-1')
  })

  it('is set by a pick and cleared once its save resolves', async () => {
    const { resolve } = deferredPuts()
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1' } as any

    const saving = chatsStore.updateChat('chat-1', { llmModel: 'gpt-4' })
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(true)

    await flushPromises()
    resolve(0)
    await saving
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(false)
  })

  it('stays when the save fails, and is not set by another field', async () => {
    vi.spyOn(api, 'put').mockRejectedValue(new Error('offline'))
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1' } as any

    await chatsStore.updateChat('chat-1', { name: 'n' }).catch(() => undefined)
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(false)

    await chatsStore.updateChat('chat-1', { llmModel: 'gpt-4' }).catch(() => undefined)
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(true)
    expect(chatsStore.currentChat?.llmModel).toBe('gpt-4')
  })

  it('keeps the later pick and its mark until the later save is stored', async () => {
    const { resolve } = deferredPuts()
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1' } as any

    const first = chatsStore.updateChat('chat-1', { llmModel: 'first' })
    const second = chatsStore.updateChat('chat-1', { llmModel: 'second' })
    expect(chatsStore.currentChat?.llmModel).toBe('second')

    await flushPromises()
    resolve(0)
    await first
    await flushPromises()
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(true)
    expect(chatsStore.currentChat?.llmModel).toBe('second')

    resolve(1)
    await second
    expect(chatsStore.currentChat?.llmModel).toBe('second')
    expect(chatsStore.isModelPickedHere('chat-1')).toBe(false)
  })

  it('sends the saves of a chat one after another with the last pick last', async () => {
    const { put, resolve } = deferredPuts()
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1' } as any
    const done = vi.fn()

    const first = chatsStore.updateChat('chat-1', { llmModel: 'a' })
    const second = chatsStore.updateChat('chat-1', { llmModel: 'b' })
    chatsStore.awaitPendingSave('chat-1').then(done)
    await flushPromises()
    expect(put).toHaveBeenCalledTimes(1)

    await flushPromises()
    resolve(0)
    await first
    await flushPromises()
    expect(put).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(put.mock.calls[1][1])).toContain('b')
    expect(done).not.toHaveBeenCalled()

    resolve(1)
    await second
    await flushPromises()
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('still sends the later save when the earlier one failed', async () => {
    const put = vi
      .spyOn(api, 'put')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ json: async () => ({}) } as any)
    chatsStore.isNewChat = false
    chatsStore.currentChat = { id: 'chat-1' } as any

    const first = chatsStore.updateChat('chat-1', { llmModel: 'a' })
    const second = chatsStore.updateChat('chat-1', { llmModel: 'b' })
    await first.catch(() => undefined)
    await second

    expect(put).toHaveBeenCalledTimes(2)
    expect(chatsStore.currentChat?.llmModel).toBe('b')
  })

  it('is cleared when a fresh read merges the server model', () => {
    chatsStore.markModelPickedHere('chat-1')

    mergeModelSettings({ id: 'chat-1' } as any, { llmModel: 'saved', effectiveModel: 'saved' })

    expect(chatsStore.isModelPickedHere('chat-1')).toBe(false)
  })
})

const flushPromises = async () => {
  for (let i = 0; i < 20; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each tick must settle before the next
    await Promise.resolve()
  }
}

describe('chatsStore and reset_epoch', () => {
  const setFlag = (enabled: boolean) => {
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled } }] as never
    appInfoStore.isConfigFetched = true
  }
  const settle = async () => {
    await Promise.resolve()
    await Promise.resolve()
  }
  const historyReads = (get: { mock: { calls: unknown[][] } }) =>
    get.mock.calls.filter(([url]) => url === 'v1/conversations/chat-1')

  const read = (epoch?: number, type: string = AssistantType.CODEMINION) =>
    ({
      json: async () => ({
        id: 'chat-1',
        conversation_name: 'Chat',
        history: [],
        assistant_data: [{ assistant_id: 'a1', assistant_type: type }],
        ...(epoch === undefined ? {} : { live: { state: { reset_epoch: epoch } } }),
      }),
    } as any)
  const isLiveRead = ([, options]: unknown[]) =>
    (options as { params?: unknown } | undefined)?.params !== undefined

  beforeEach(() => {
    vi.restoreAllMocks()
    resetEpoch.reset()
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
    setFlag(true)
  })

  it('with the flag off the history is read without live and a higher epoch is ignored', async () => {
    setFlag(false)
    const get = vi.spyOn(api, 'get').mockResolvedValue(read())
    const observe = vi.spyOn(resetEpoch, 'observeHistory')

    await chatsStore.getChat('chat-1')
    await settle()

    expect(historyReads(get)).toHaveLength(1)
    expect(historyReads(get)[0][1]).not.toHaveProperty('params')
    expect(observe).not.toHaveBeenCalled()
  })

  describe('which reads ask for live state', () => {
    const cached = (assistantType: string) => {
      chatsStore.openedChatsHistory = [
        { id: 'chat-1', history: [], assistantData: [{ id: 'a1', type: assistantType }] },
      ] as any
    }

    it.each([
      ['a cached regular chat', true],
      ['a cold regular chat', false],
    ])('reads the plain URL of %s once, without a query', async (_name, isCached) => {
      if (isCached) cached('codemie')
      const get = vi.spyOn(api, 'get').mockResolvedValue(read(undefined, 'codemie'))

      await chatsStore.getChat('chat-1')

      expect(historyReads(get)).toHaveLength(1)
      expect(historyReads(get)[0][1]).not.toHaveProperty('params')
    })

    it('reads the plain URL of a workflow chat of the list', async () => {
      chatsStore.chats = [{ id: 'chat-1', isWorkflow: true }] as any
      const get = vi.spyOn(api, 'get').mockResolvedValue(read(undefined, 'codemie'))

      await chatsStore.getChat('chat-1')
      await chatsStore.readUnshownChat('chat-1')

      expect(historyReads(get)).toHaveLength(2)
      expect(historyReads(get).some(isLiveRead)).toBe(false)
      chatsStore.chats = []
    })

    it('asks for live state when the cached chat has a CodeMinion', async () => {
      cached(AssistantType.CODEMINION)
      const get = vi.spyOn(api, 'get').mockResolvedValue(read(0))

      await chatsStore.getChat('chat-1')

      expect(historyReads(get)).toHaveLength(1)
      expect(historyReads(get)[0][1]).toHaveProperty('params', { include_live: true })
    })

    it('reads a cold CodeMinion chat plain first, then once more with live state', async () => {
      const get = vi.spyOn(api, 'get').mockResolvedValue(read(0))

      await chatsStore.getChat('chat-1')

      expect(historyReads(get)).toHaveLength(2)
      expect(historyReads(get)[0][1]).not.toHaveProperty('params')
      expect(historyReads(get)[1][1]).toHaveProperty('params', { include_live: true })
    })

    it('reads a cold CodeMinion chat plain only with the flag off', async () => {
      setFlag(false)
      const get = vi.spyOn(api, 'get').mockResolvedValue(read())

      await chatsStore.getChat('chat-1')

      expect(historyReads(get)).toHaveLength(1)
    })
  })

  it.each([
    ['a read made before the config is fetched', (id: string) => chatsStore.getChat(id)],
    ['an unshown read', (id: string) => chatsStore.readUnshownChat(id)],
  ])('%s waits for the config and then asks for live', async (_name, reader) => {
    setFlag(true)
    appInfoStore.isConfigFetched = false
    const get = vi.spyOn(api, 'get').mockResolvedValue(read(0))

    const opened = reader('chat-1')
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
    expect(historyReads(get)).toHaveLength(0)

    appInfoStore.isConfigFetched = true
    await opened

    expect(historyReads(get)).toHaveLength(2)
    expect(historyReads(get)[1][1]).toHaveProperty('params', { include_live: true })
  })

  it('a history read with a higher epoch drops the cached history and reads nothing more', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(read(1))
    await chatsStore.getChat('chat-1')
    chatsStore.openedChatsHistory = [
      {
        id: 'chat-1',
        history: [[{ message: 'old' }]],
        assistantData: [{ id: 'a1', type: AssistantType.CODEMINION }],
      },
    ] as any
    get.mockResolvedValue(read(2))

    await chatsStore.getChat('chat-1')
    await settle()

    expect(chatsStore.openedChatsHistory[0].history.flat()).toEqual([])
    // the cold first open reads twice (plain, then live); the cached second open once
    expect(historyReads(get)).toHaveLength(3)
  })

  it('a higher epoch on a state event reloads the shown chat once, whatever its kind', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(read(undefined, 'codemie'))
    chatsStore.currentChat = { id: 'chat-1', history: [] } as any
    const take = vi.spyOn(chatsStore, 'takeServerHistory')

    resetEpoch.observeState('chat-1', 1)
    resetEpoch.observeState('chat-1', 2)
    await vi.waitFor(() => expect(historyReads(get)).toHaveLength(1))

    expect(take).toHaveBeenCalledTimes(1)
  })

  it('a higher epoch for a chat that is not shown reads nothing', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(read())
    chatsStore.currentChat = { id: 'chat-2', history: [] } as any
    const take = vi.spyOn(chatsStore, 'takeServerHistory')

    resetEpoch.observeState('chat-1', 1)
    resetEpoch.observeState('chat-1', 2)
    await vi.waitFor(() => expect(take).toHaveBeenCalledTimes(1))

    expect(get).not.toHaveBeenCalled()
  })

  it.each([
    ['the epoch a Clear raises in this tab starts no second reload', undefined],
    ['a failed Clear runs the change that arrived meanwhile', { status: 500 }],
  ])('%s', async (_name, failure) => {
    const del = vi.spyOn(api, 'delete')
    if (failure) del.mockRejectedValue(failure)
    else del.mockResolvedValue({} as any)
    vi.spyOn(api, 'get').mockResolvedValue(read())
    chatsStore.currentChat = { id: 'chat-1', history: [] } as any
    const take = vi.spyOn(chatsStore, 'takeServerHistory')
    resetEpoch.observeState('chat-1', 1)

    const clearing = chatsStore.clearChatHistory('chat-1')
    resetEpoch.observeState('chat-1', 2)
    const outcome = await clearing.then(
      () => undefined,
      (error) => error
    )
    await settle()

    expect(outcome).toEqual(failure)
    expect(take).toHaveBeenCalledTimes(1)
  })

  it('two overlapping Clears keep a queued send waiting until the later one ends', async () => {
    const deletes: Array<() => void> = []
    vi.spyOn(api, 'delete').mockImplementation(
      () =>
        new Promise((resolve) => {
          deletes.push(() => resolve({} as any))
        }) as any
    )
    vi.spyOn(api, 'get').mockResolvedValue(read())
    chatsStore.currentChat = { id: 'chat-1', history: [] } as any
    const done = vi.fn()

    const first = chatsStore.clearChatHistory('chat-1')
    const second = chatsStore.clearChatHistory('chat-1')
    resetEpoch.whenReleased('chat-1').then(done)

    deletes[0]()
    await first
    await settle()
    expect(done).not.toHaveBeenCalled()

    deletes[1]()
    await second
    await settle()
    expect(done).toHaveBeenCalledTimes(1)
  })
})

describe('chatsStore.readUnshownChat', () => {
  beforeEach(() => {
    appInfoStore.isConfigFetched = true
    vi.restoreAllMocks()
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
  })

  it('gives the cached chat the fresh model settings and keeps it unselected', async () => {
    chatsStore.openedChatsHistory = [
      { id: 'chat-1', llmModel: 'old', effectiveModel: 'old', history: [] } as any,
    ]
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => ({
        id: 'chat-1',
        conversation_name: 'Chat',
        llm_model: 'fresh',
        effective_model: 'fresh-effective',
        history: [],
      }),
    } as any)

    const result = await chatsStore.readUnshownChat('chat-1')

    expect(result).toBe(chatsStore.openedChatsHistory[0])
    expect(result.llmModel).toBe('fresh')
    expect(result.effectiveModel).toBe('fresh-effective')
    expect(chatsStore.currentChat).toBeNull()
  })
})

describe('chatsStore background hydration and stop latch (EPMCDME-19280)', () => {
  const bgThought = () => ({
    id: 'bg-1',
    tool_name: 'run_shell',
    author_name: 'Shell',
    message: 'running',
    in_progress: true,
    aborted: false,
    error: false,
    metadata: {
      background_task: {
        task_id: 'task-1',
        kind: 'command',
        state: 'running',
        exit_code: null,
      },
    },
  })

  const makePayload = (liveState?: Record<string, unknown>) => ({
    id: 'chat-bg',
    conversation_name: 'BG Chat',
    assistant_ids: ['a1'],
    initial_assistant_id: 'a1',
    assistant_data: [{ assistant_id: 'a1', assistant_type: AssistantType.CODEMINION }],
    history: [
      {
        historyIndex: 0,
        role: 'user',
        message: 'run',
        date: '2026-01-01T10:00:00Z',
        executionId: null,
        entryKey: { kind: 'assistant', ref: 'ref-1' },
      },
      {
        historyIndex: 0,
        role: 'assistant',
        message: 'started',
        date: '2026-01-01T10:00:01Z',
        executionId: null,
        in_progress: false,
        entryKey: { kind: 'assistant', ref: 'ref-1' },
        thoughts: [bgThought()],
      },
    ],
    ...(liveState ? { live: { state: liveState } } : {}),
  })

  beforeEach(() => {
    vi.restoreAllMocks()
    resetEpoch.reset()
    conversationStateStore.clearOptimisticStop('chat-bg')
    delete conversationStateStore.byChat['chat-bg']
    chatsStore.openedChatsHistory = []
    chatsStore.currentChat = null
    appInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }] as never
    appInfoStore.isConfigFetched = true
    vi.spyOn(conversationEventsStore, 'refreshState').mockResolvedValue(undefined)
    vi.spyOn(conversationEventsStore, 'detach').mockImplementation(() => {})
  })

  it('getChat sync-dispatches raw.live.state before setOpenChat renders', async () => {
    const stoppedState = {
      reply: 'idle',
      input: 'continue',
      sources: { codeminion: { detail: { session_id: 'sess-1' } } },
    }
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => makePayload(stoppedState),
    } as any)

    let stateAtRender: unknown
    let stoppedAtRender = false
    const origSetOpenChat = chatsStore.setOpenChat
    vi.spyOn(chatsStore, 'setOpenChat').mockImplementation((...args) => {
      stateAtRender = conversationStateStore.get('chat-bg')
      stoppedAtRender = conversationStateStore.isStopped('chat-bg')
      return origSetOpenChat(...args)
    })

    const chat = await chatsStore.getChat('chat-bg')

    expect(stateAtRender).toEqual(stoppedState)
    expect(stoppedAtRender).toBe(true)
    expect(chat?.history[0][0].thoughts?.[0]).toMatchObject({
      in_progress: false,
      aborted: true,
      metadata: { background_task: { state: 'stopped' } },
    })
  })

  it('getChat keeps running background steps active when session is not stopped', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => makePayload({ reply: 'idle', input: 'message' }),
    } as any)

    const chat = await chatsStore.getChat('chat-bg')

    expect(chat?.history[0][0].thoughts?.[0]).toMatchObject({
      in_progress: true,
      aborted: false,
      metadata: { background_task: { state: 'running' } },
    })
  })

  it('readUnshownChat falls back to conversationStateStore when raw.live.state is absent', async () => {
    conversationStateStore.apply('chat-bg', { reply: 'idle', input: 'closed' } as any)
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => makePayload(),
    } as any)

    const chat = await chatsStore.readUnshownChat('chat-bg')

    expect(chat.history[0][0].thoughts?.[0]).toMatchObject({
      in_progress: false,
      aborted: true,
      metadata: { background_task: { state: 'stopped' } },
    })
  })

  it('takeServerHistory passes sessionStopped from live state or conversationStateStore', async () => {
    conversationStateStore.apply('chat-bg', { reply: 'idle', input: 'continue' } as any)
    chatsStore.currentChat = { id: 'chat-bg', history: [] } as any
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => makePayload(),
    } as any)

    await chatsStore.takeServerHistory('chat-bg')

    expect(chatsStore.currentChat?.history[0][0].thoughts?.[0]).toMatchObject({
      in_progress: false,
      aborted: true,
      metadata: { background_task: { state: 'stopped' } },
    })
  })

  it('getSharedChat always hydrates with sessionStopped: true', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => ({
        conversation: makePayload(),
        shared_file_urls: {},
      }),
    } as any)

    const chat = await chatsStore.getSharedChat('share-token')

    expect(chat?.history[0][0].thoughts?.[0]).toMatchObject({
      in_progress: false,
      aborted: true,
      metadata: { background_task: { state: 'stopped' } },
    })
  })

  it('exportConversationAIMessage sends server historyIndex rather than shifted local array slot (Decision 4)', () => {
    const downloadSpy = vi.spyOn(api, 'downloadFileStream').mockResolvedValue(true as any)
    chatsStore.openedChatsHistory = [
      {
        id: 'chat-sparse',
        history: [[{ historyIndex: 0 }], [{ historyIndex: 5 }]],
      } as any,
    ]

    chatsStore.exportConversationAIMessage('chat-sparse', 1, 0, 'pdf')

    expect(downloadSpy).toHaveBeenCalledWith(
      'v1/conversations/chat-sparse/history/5/0/export?export_format=pdf',
      undefined,
      'message_export.pdf'
    )
  })

  it('refreshTurnFiles matches refreshed turn by entryKey even when a follow-up shifts array slots (Decision 4)', async () => {
    const target = {
      historyIndex: 2,
      entryKey: { kind: 'assistant', ref: 'turn-2' },
      generatedFileNames: undefined as string[] | undefined,
    }
    chatsStore.openedChatsHistory = [
      {
        id: 'chat-files',
        history: [[{ historyIndex: 0 }], [target]],
      } as any,
    ]
    vi.spyOn(api, 'get').mockResolvedValue({
      json: async () => ({
        id: 'chat-files',
        conversation_name: 'Files',
        history: [
          {
            historyIndex: 0,
            role: 'user',
            message: 'hi',
            date: '2026-01-01T10:00:00Z',
            executionId: null,
          },
          {
            historyIndex: 0,
            role: 'assistant',
            message: 'ok',
            date: '2026-01-01T10:00:01Z',
            executionId: null,
          },
          {
            historyIndex: 1,
            role: 'assistant',
            message: 'fu',
            date: '2026-01-01T10:00:02Z',
            executionId: null,
          },
          {
            historyIndex: 2,
            role: 'user',
            message: 'gen',
            date: '2026-01-01T10:00:03Z',
            executionId: null,
          },
          {
            historyIndex: 2,
            role: 'assistant',
            message: 'done',
            date: '2026-01-01T10:00:04Z',
            executionId: null,
            entryKey: { kind: 'assistant', ref: 'turn-2' },
            fileNames: ['report.pdf'],
          },
        ],
      }),
    } as any)

    await chatsStore.refreshTurnFiles('chat-files', 1, 0)

    expect(target.generatedFileNames).toEqual(['report.pdf'])
  })
})
