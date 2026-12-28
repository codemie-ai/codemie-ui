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

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'

const mockGet = vi.fn()

vi.mock('@/utils/api', () => ({
  default: { get: (...args: unknown[]) => mockGet(...args) },
}))

const respond = (body: unknown) => ({ json: () => Promise.resolve(body) })

const TIERS = {
  simple: { model: 'model-a' },
  medium: { model: 'model-a' },
  complex: { model: 'model-b' },
  reasoning: { model: 'model-b' },
}

describe('appInfoStore project-scoped LLM models', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.projectLlmModels = {}
    appInfoStore.projectLlmRouters = {}
  })

  it('requests the list with the project filter and maps it', async () => {
    mockGet.mockResolvedValue(
      respond([{ base_name: 'model-b', label: 'Model B', default: true, is_premium: true }])
    )

    const models = await appInfoStore.getProjectLLMModels('p')

    expect(mockGet).toHaveBeenCalledWith('v1/llm_models', { params: { project_id: 'p' } })
    expect(models).toMatchObject([
      { value: 'model-b', label: 'Model B', isDefault: true, isPremium: true },
    ])
    expect(appInfoStore.projectLlmModels.p).toEqual(models)
  })

  it('keeps the routers of the project with their tiers', async () => {
    mockGet.mockResolvedValue(
      respond([
        { base_name: 'model-b', label: 'Model B' },
        { base_name: 'router', label: 'Router', is_router: true, tiers: TIERS },
      ])
    )

    await appInfoStore.fetchProjectLLMModels('p')

    expect(appInfoStore.projectLlmRouters.p).toMatchObject([
      { value: 'router', label: 'Router', tiers: TIERS },
    ])
  })

  it('shares one request between concurrent callers', async () => {
    mockGet.mockResolvedValue(respond([]))

    await Promise.all([
      appInfoStore.getProjectLLMModels('p'),
      appInfoStore.getProjectLLMModels('p'),
    ])

    expect(mockGet).toHaveBeenCalledTimes(1)
  })

  it('returns an empty list when the request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockRejectedValue(new Error('boom'))

    await expect(appInfoStore.getProjectLLMModels('p')).resolves.toEqual([])
  })

  it('fetchProjectLLMModels rejects when the request fails and getProjectLLMModels still resolves empty', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockRejectedValue(new Error('boom'))

    await expect(appInfoStore.fetchProjectLLMModels('p')).rejects.toThrow('boom')
    await expect(appInfoStore.getProjectLLMModels('p')).resolves.toEqual([])
  })

  it('fetchProjectLLMModels resolves an empty list for a legitimately empty response', async () => {
    mockGet.mockResolvedValue(respond([]))

    await expect(appInfoStore.fetchProjectLLMModels('p')).resolves.toEqual([])
  })

  it('invalidates one project or all of them', () => {
    appInfoStore.projectLlmModels = { a: [], b: [] }
    appInfoStore.projectLlmRouters = { a: [], b: [] }

    appInfoStore.invalidateProjectLLMModels('a')
    expect(Object.keys(appInfoStore.projectLlmModels)).toEqual(['b'])
    expect(Object.keys(appInfoStore.projectLlmRouters)).toEqual(['b'])

    appInfoStore.invalidateProjectLLMModels()
    expect(appInfoStore.projectLlmModels).toEqual({})
    expect(appInfoStore.projectLlmRouters).toEqual({})
  })
})

describe('appInfoStore.findLLMLabel', () => {
  beforeEach(() => {
    appInfoStore.llmModels = [
      { value: 'shared', label: 'General Shared', isDefault: false },
      { value: 'general-only', label: 'General Only', isDefault: false },
    ]
    appInfoStore.llmRouters = [{ value: 'general-router', label: 'General Router', tiers: TIERS }]
    appInfoStore.projectLlmModels = {
      p: [
        { value: 'shared', label: 'Project Shared', isDefault: false },
        { value: 'project-router', label: 'Project Router', isDefault: false, isRouter: true },
      ],
    }
  })

  it.each([
    ['shared', 'p', 'Project Shared'],
    ['project-router', 'p', 'Project Router'],
    ['general-only', 'p', 'General Only'],
    ['general-router', 'p', 'General Router'],
    ['unknown', 'p', 'unknown'],
    ['shared', 'not-loaded', 'General Shared'],
    ['shared', undefined, 'General Shared'],
    ['project-router', undefined, 'project-router'],
  ])('labels %s in project %s as %s', (value, projectName, label) => {
    expect(appInfoStore.findLLMLabel(value, projectName)).toBe(label)
  })
})
