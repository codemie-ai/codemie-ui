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

import { mcpMarketplaceStore, mcpStore } from '@/store/mcp'

const mockApiGet = vi.fn()
const mockApiPost = vi.fn()
const mockApiDelete = vi.fn()

const baseConfig = (id: string, name: string) => ({
  id,
  name,
  categories: [],
  config: { command: 'npx', args: [] },
  required_env_vars: [],
  user_id: 'u',
  project: 'p',
  is_public: true,
  is_system: false,
  usage_count: 0,
  is_active: true,
  linked_assistants_count: null,
  linked_skills_count: null,
  linked_workflows_count: null,
})

const respond = (body: unknown) => ({ json: async () => body })

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    put: vi.fn(),
    delete: (...args: unknown[]) => mockApiDelete(...args),
  },
}))

const deferredResponse = () => {
  let resolve!: (value: unknown) => void
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('mcpStore.indexConfigs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset store state
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.clearCache()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should cache configs while showing only search results', async () => {
    // Step 1: Simulate existing catalog entry fetched via getConfig()
    mockApiGet.mockResolvedValueOnce({
      json: async () => ({
        id: 'existing-1',
        name: 'Existing Server',
        description: 'Already added to assistant',
        categories: ['Development'],
        config: { command: 'npx', args: ['existing-server'] },
        required_env_vars: [],
        user_id: 'user-1',
        project: 'project-1',
        is_public: true,
        is_system: false,
        is_active: true,
      }),
    })
    await mcpStore.getConfig('existing-1')

    // Step 2: Mock search API response with different configs
    const searchResults = [
      {
        id: 'search-1',
        name: 'Search Result 1',
        description: 'Found via search',
        categories: ['AI'],
        config: { command: 'npx', args: ['search-server-1'] },
        required_env_vars: [],
        user_id: 'user-2',
        project: 'project-1',
        is_public: true,
        is_system: false,
        is_active: true,
      },
      {
        id: 'search-2',
        name: 'Search Result 2',
        description: 'Also found via search',
        categories: ['API'],
        config: { command: 'npx', args: ['search-server-2'] },
        required_env_vars: [],
        user_id: 'user-3',
        project: 'project-1',
        is_public: true,
        is_system: false,
        is_active: true,
      },
    ]

    mockApiGet.mockResolvedValueOnce({
      json: async () => ({
        configs: searchResults,
        page: 0,
        per_page: 20,
        total: 2,
      }),
    })

    // Step 3: Call the marketplace list fetch (simulating marketplace search)
    await mcpMarketplaceStore.indexConfigs({ search: 'test' })

    // Step 4: Assert the marketplace list shows only search results (not existing-1)
    expect(mcpMarketplaceStore.configs).toHaveLength(2)
    expect(mcpMarketplaceStore.configs.find((c) => c.id === 'search-1')).toBeDefined()
    expect(mcpMarketplaceStore.configs.find((c) => c.id === 'search-2')).toBeDefined()
    expect(mcpMarketplaceStore.configs.find((c) => c.id === 'existing-1')).toBeUndefined()

    // Step 5: Assert existing config is still in cache
    expect(mcpStore.getCachedConfig('existing-1')).toBeDefined()
    expect(mcpStore.getCachedConfig('existing-1')?.name).toBe('Existing Server')
  })

  it('should update existing config when re-fetched with same ID', async () => {
    // Step 1: Set up existing config
    const oldVersion = {
      id: 'config-1',
      name: 'Old Name',
      description: 'Old description',
      categories: ['Development'],
      config: { command: 'npx', args: ['old-args'] },
      required_env_vars: [],
      user_id: 'user-1',
      project: 'project-1',
      is_public: true,
      is_system: false,
      is_active: true,
      linked_assistants_count: null,
      linked_skills_count: null,
      linked_workflows_count: null,
    }
    mcpStore.configs = [oldVersion]

    // Step 2: Mock API with updated version
    const updatedVersion = {
      id: 'config-1',
      name: 'New Name',
      description: 'Updated description',
      categories: ['AI'],
      config: { command: 'npx', args: ['new-args'] },
      required_env_vars: [],
      user_id: 'user-1',
      project: 'project-1',
      is_public: true,
      is_system: false,
      is_active: true,
      linked_assistants_count: null,
      linked_skills_count: null,
      linked_workflows_count: null,
    }

    mockApiGet.mockResolvedValueOnce({
      json: async () => ({
        configs: [updatedVersion],
        page: 0,
        per_page: 20,
        total: 1,
      }),
    })

    // Step 3: Fetch again
    await mcpStore.indexConfigs()

    // Step 4: Assert updated version replaced old one
    expect(mcpStore.configs).toHaveLength(1)
    expect(mcpStore.configs[0].name).toBe('New Name')
    expect(mcpStore.configs[0].description).toBe('Updated description')
  })
})

describe('mcpStore.indexConfigs sort', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mockApiGet.mockResolvedValue({
      json: async () => ({ configs: [], total: 0, page: 0, per_page: 20 }),
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  const requestedParams = (): URLSearchParams => {
    const url = mockApiGet.mock.calls[0][0] as string
    return new URLSearchParams(url.split('?')[1])
  }

  it('sends sort_by and sort_order alongside store filters and search when sort is set', async () => {
    await mcpStore.indexConfigs({ search: 'git' }, 0, 20, { sortKey: 'name', sortOrder: 'desc' })

    const params = requestedParams()
    expect(params.get('sort_by')).toBe('name')
    expect(params.get('sort_order')).toBe('desc')
    expect(params.get('is_public')).toBe('true')
    expect(params.get('active_only')).toBe('true')
    expect(params.get('search')).toBe('git')
  })

  it('omits sort_by and sort_order when sort is undefined', async () => {
    await mcpStore.indexConfigs({}, 0, 20, undefined)

    const params = requestedParams()
    expect(params.has('sort_by')).toBe(false)
    expect(params.has('sort_order')).toBe(false)
  })

  it('omits sort_by and sort_order when sort carries no sortKey', async () => {
    await mcpStore.indexConfigs({}, 0, 20, {})

    const params = requestedParams()
    expect(params.has('sort_by')).toBe(false)
    expect(params.has('sort_order')).toBe(false)
  })

  it('never writes sort into the shared store filters', async () => {
    await mcpStore.indexConfigs({}, 0, 20, { sortKey: 'name', sortOrder: 'asc' })

    expect('sort_by' in mcpStore.filters).toBe(false)
    expect('sort_order' in mcpStore.filters).toBe(false)
  })
})

describe('mcpStore.indexConfigs overlapping requests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.pagination = { page: 0, perPage: 20, totalPages: 0, totalCount: 0 }
    mcpStore.clearCache()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('keeps configs and pagination from the newer call when the older response resolves last', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpStore.indexConfigs({ search: 'new' }, 1, 20)

    newer.resolve(
      respond({ configs: [baseConfig('new-1', 'New')], page: 1, per_page: 20, total: 41 })
    )
    await newerCall
    older.resolve(
      respond({ configs: [baseConfig('old-1', 'Old')], page: 0, per_page: 20, total: 3 })
    )
    await olderCall

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['new-1'])
    expect(mcpStore.pagination).toEqual({ page: 1, perPage: 20, totalPages: 3, totalCount: 41 })
  })

  it('still returns the superseded call its own data', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpStore.indexConfigs({ search: 'new' }, 1, 20)

    newer.resolve(
      respond({ configs: [baseConfig('new-1', 'New')], page: 1, per_page: 20, total: 41 })
    )
    await newerCall
    older.resolve(
      respond({ configs: [baseConfig('old-1', 'Old')], page: 0, per_page: 20, total: 3 })
    )

    await expect(olderCall).resolves.toEqual([baseConfig('old-1', 'Old')])
  })

  it('does not set error when a superseded call fails after the newer call succeeded', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpStore.indexConfigs({ search: 'new' }, 1, 20)

    newer.resolve(
      respond({ configs: [baseConfig('new-1', 'New')], page: 1, per_page: 20, total: 41 })
    )
    await newerCall
    older.reject(new Error('stale failure'))

    await expect(olderCall).rejects.toThrow('stale failure')
    expect(mcpStore.error).toBeNull()
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['new-1'])
  })

  it('sets error when the latest call fails', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpStore.indexConfigs({ search: 'new' }, 1, 20)

    older.resolve(
      respond({ configs: [baseConfig('old-1', 'Old')], page: 0, per_page: 20, total: 1 })
    )
    await olderCall
    newer.reject(new Error('latest failure'))

    await expect(newerCall).rejects.toThrow('latest failure')
    expect(mcpStore.error).toContain('latest failure')
  })

  it('keeps loading set while the latest call is still in flight', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpStore.indexConfigs({ search: 'new' }, 1, 20)

    older.resolve(
      respond({ configs: [baseConfig('old-1', 'Old')], page: 0, per_page: 20, total: 1 })
    )
    await olderCall
    expect(mcpStore.loading).toBe(true)

    newer.resolve(
      respond({ configs: [baseConfig('new-1', 'New')], page: 1, per_page: 20, total: 1 })
    )
    await newerCall
    expect(mcpStore.loading).toBe(false)
  })
})

describe('marketplace list state is separate from the management list', () => {
  const resetStores = () => {
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.pagination = { page: 0, perPage: 20, totalPages: 0, totalCount: 0 }
    mcpMarketplaceStore.configs = []
    mcpMarketplaceStore.loading = false
    mcpMarketplaceStore.error = null
    mcpMarketplaceStore.pagination = { page: 0, perPage: 20, totalPages: 0, totalCount: 0 }
    mcpStore.clearCache()
  }

  beforeEach(() => {
    vi.clearAllMocks()
    resetStores()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('a marketplace fetch leaves management configs, pagination and loading untouched', async () => {
    mcpStore.configs = [baseConfig('mgmt-1', 'Alpha')]
    mcpStore.pagination = { page: 2, perPage: 10, totalPages: 5, totalCount: 42 }
    const pending = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(pending.promise)

    const call = mcpMarketplaceStore.indexConfigs({ search: 'market' }, 0, 20)

    expect(mcpMarketplaceStore.loading).toBe(true)
    expect(mcpStore.loading).toBe(false)

    pending.resolve(
      respond({ configs: [baseConfig('market-1', 'Zeta')], page: 0, per_page: 20, total: 1 })
    )
    await call

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['mgmt-1'])
    expect(mcpStore.pagination).toEqual({ page: 2, perPage: 10, totalPages: 5, totalCount: 42 })
    expect(mcpStore.loading).toBe(false)
    expect(mcpMarketplaceStore.configs.map((c) => c.id)).toEqual(['market-1'])
  })

  it('a management fetch leaves the marketplace list, pagination and loading untouched', async () => {
    mcpMarketplaceStore.configs = [baseConfig('market-1', 'Zeta')]
    mcpMarketplaceStore.pagination = { page: 0, perPage: 20, totalPages: 1, totalCount: 1 }
    const pending = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(pending.promise)

    const call = mcpStore.indexConfigs({}, 0, 20, { sortKey: 'name', sortOrder: 'asc' })

    expect(mcpStore.loading).toBe(true)
    expect(mcpMarketplaceStore.loading).toBe(false)

    pending.resolve(
      respond({ configs: [baseConfig('mgmt-1', 'Alpha')], page: 0, per_page: 20, total: 1 })
    )
    await call

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['mgmt-1'])
    expect(mcpMarketplaceStore.configs.map((c) => c.id)).toEqual(['market-1'])
    expect(mcpMarketplaceStore.pagination).toEqual({
      page: 0,
      perPage: 20,
      totalPages: 1,
      totalCount: 1,
    })
    expect(mcpMarketplaceStore.loading).toBe(false)
  })

  it('marketplace requests keep the marketplace filters and send no sort params', async () => {
    mockApiGet.mockResolvedValueOnce(respond({ configs: [], page: 0, per_page: 20, total: 0 }))

    await mcpMarketplaceStore.indexConfigs({ search: 'git', category: 'AI' }, 1, 20)

    const url = mockApiGet.mock.calls[0][0] as string
    const params = new URLSearchParams(url.split('?')[1])
    expect(params.get('page')).toBe('1')
    expect(params.get('per_page')).toBe('20')
    expect(params.get('is_public')).toBe('true')
    expect(params.get('active_only')).toBe('true')
    expect(params.get('search')).toBe('git')
    expect(params.get('category')).toBe('AI')
    expect(params.has('sort_by')).toBe(false)
    expect(params.has('sort_order')).toBe(false)
  })

  it('keeps only the newest marketplace response when marketplace calls overlap', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockApiGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    const olderCall = mcpMarketplaceStore.indexConfigs({ search: 'old' }, 0, 20)
    const newerCall = mcpMarketplaceStore.indexConfigs({ search: 'new' }, 1, 20)

    newer.resolve(
      respond({ configs: [baseConfig('new-1', 'New')], page: 1, per_page: 20, total: 41 })
    )
    await newerCall
    older.resolve(
      respond({ configs: [baseConfig('old-1', 'Old')], page: 0, per_page: 20, total: 3 })
    )
    await olderCall

    expect(mcpMarketplaceStore.configs.map((c) => c.id)).toEqual(['new-1'])
    expect(mcpMarketplaceStore.pagination).toEqual({
      page: 1,
      perPage: 20,
      totalPages: 3,
      totalCount: 41,
    })
    expect(mcpMarketplaceStore.loading).toBe(false)
  })
})

describe('mcpStore.cloneConfigFromForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.pagination = {
      page: 0,
      perPage: 20,
      totalPages: 0,
      totalCount: 0,
    }
    mcpStore.clearCache()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  const cloneResponseFixture = {
    id: 'cloned-1',
    name: 'Cloned Server (Copy)',
    description: 'Cloned description',
    categories: ['Development'],
    config: { command: 'npx', args: ['cloned-server'] },
    required_env_vars: [],
    user_id: 'user-1',
    project: 'project-1',
    is_public: true,
    is_system: false,
    is_active: true,
  }

  const formData = {
    name: 'Copy 1 of Server',
    description: 'Cloned description',
    config: { command: 'npx', args: ['cloned-server'] },
  }

  it('should POST data to the clone endpoint and unshift the result into configs', async () => {
    mockApiPost.mockResolvedValueOnce({ json: async () => cloneResponseFixture })
    const result = await mcpStore.cloneConfigFromForm('source-1', formData)
    expect(result).toEqual(cloneResponseFixture)
    expect(mcpStore.configs[0]).toEqual(cloneResponseFixture)
    expect(mcpStore.pagination.totalCount).toBe(1)
    expect(mockApiPost).toHaveBeenCalledWith('v1/mcp-configs/source-1/clone', formData)
  })

  it('should set error and rethrow when clone request rejects', async () => {
    mockApiPost.mockRejectedValueOnce({
      response: { data: { message: 'some message' } },
    })

    await expect(mcpStore.cloneConfigFromForm('source-3', formData)).rejects.toBeTruthy()
    expect(mcpStore.error).toContain('some message')
  })
})

describe('mcpStore.testConfig', () => {
  const baseConfig = {
    id: 'cfg-1',
    name: 'Server',
    categories: [],
    required_env_vars: [],
    user_id: 'u',
    project: 'p',
    is_public: true,
    is_system: false,
    is_active: true,
  }
  const tested = {
    status: 'success',
    message: 'ok',
    error_category: null,
    tools_count: 3,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = [{ ...baseConfig } as any]
    mcpStore.clearCache()
    mcpStore.testingConfigIds = []
  })

  it('posts settings_id when an integration is chosen', async () => {
    mockApiPost.mockResolvedValueOnce({ json: async () => tested })

    await mcpStore.testConfig('cfg-1', 'settings-9')

    expect(mockApiPost).toHaveBeenCalledWith(
      'v1/mcp-configs/cfg-1/test',
      { settings_id: 'settings-9' },
      { skipErrorHandling: true }
    )
  })

  it('posts to the test endpoint and returns the parsed result without mutating configs or cache', async () => {
    mockApiPost.mockResolvedValueOnce({ json: async () => tested })

    const result = await mcpStore.testConfig('cfg-1')

    expect(mockApiPost).toHaveBeenCalledWith('v1/mcp-configs/cfg-1/test', undefined, {
      skipErrorHandling: true,
    })
    expect(result).toEqual(tested)
    expect(mcpStore.configs[0]).toEqual(baseConfig)
    expect(mcpStore.getCachedConfig('cfg-1')).toBeUndefined()
    expect(mcpStore.testingConfigIds).not.toContain('cfg-1')
  })

  it('issues only one request for concurrent calls with the same id', async () => {
    let resolve!: (v: unknown) => void
    mockApiPost.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r
      })
    )

    const first = mcpStore.testConfig('cfg-1')
    expect(mcpStore.testingConfigIds).toContain('cfg-1')
    const second = mcpStore.testConfig('cfg-1')
    resolve({ json: async () => tested })
    await Promise.all([first, second])

    expect(mockApiPost).toHaveBeenCalledTimes(1)
    expect(mcpStore.testingConfigIds).not.toContain('cfg-1')
  })

  it('rethrows the untouched error and leaves stored data unchanged on failure', async () => {
    const error = new Response(null, { status: 401, headers: { 'x-user-mcp-auth-location': 'u' } })
    mockApiPost.mockRejectedValueOnce(error)

    await expect(mcpStore.testConfig('cfg-1')).rejects.toBe(error)

    expect(mcpStore.configs[0]).toEqual(baseConfig)
    expect(mcpStore.testingConfigIds).not.toContain('cfg-1')
  })

  it('returns the result even when the config is not in the list', async () => {
    mcpStore.configs = []
    mockApiPost.mockResolvedValueOnce({ json: async () => tested })

    const result = await mcpStore.testConfig('cfg-gone')

    expect(result.status).toBe('success')
    expect(mcpStore.configs).toEqual([])
  })
})

describe('mcpStore.getConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.clearCache()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('does not clear an unrelated in-flight loading flag set by another caller', async () => {
    mcpStore.loading = true // simulates an unrelated indexConfigs call still in flight

    mockApiGet.mockResolvedValueOnce({ json: async () => ({ id: 'mcp-1', name: 'MCP 1' }) })
    await mcpStore.getConfig('mcp-1')

    expect(mcpStore.loading).toBe(true)
  })

  it('does not stomp an unrelated error with its own rejection', async () => {
    mcpStore.error = null

    mockApiGet.mockRejectedValueOnce(new Error('not found'))
    await expect(mcpStore.getConfig('missing-id')).rejects.toThrow()

    expect(mcpStore.error).toBeNull()
  })
})

describe('mcpStore.searchConfigs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = []
    mcpStore.loading = false
    mcpStore.error = null
    mcpStore.clearCache()
  })

  it('requests the first page with the search term and page size', async () => {
    mockApiGet.mockResolvedValueOnce({ json: async () => ({ configs: [] }) })

    await mcpStore.searchConfigs('git', 25)

    expect(mockApiGet).toHaveBeenCalledWith('v1/mcp-configs?page=0&per_page=25&search=git')
  })

  it('omits the search param when the term is empty', async () => {
    mockApiGet.mockResolvedValueOnce({ json: async () => ({ configs: [] }) })

    await mcpStore.searchConfigs('')

    expect(mockApiGet.mock.calls[0][0]).not.toContain('search=')
  })

  it('returns the configs and caches them for id lookups', async () => {
    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'mcp-1', name: 'GitHub MCP' }] }),
    })

    const result = await mcpStore.searchConfigs('git')

    expect(result).toEqual([{ id: 'mcp-1', name: 'GitHub MCP' }])
    expect(mcpStore.getCachedConfig('mcp-1')).toEqual({ id: 'mcp-1', name: 'GitHub MCP' })
  })

  it('returns an empty array when the response has no configs', async () => {
    mockApiGet.mockResolvedValueOnce({ json: async () => ({}) })

    expect(await mcpStore.searchConfigs('x')).toEqual([])
  })

  it('does not touch the shared list, pagination, loading or error state', async () => {
    mcpStore.configs = [{ id: 'keep', name: 'Keep' }] as typeof mcpStore.configs
    const paginationBefore = { ...mcpStore.pagination }
    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'mcp-1', name: 'GitHub MCP' }], total: 99 }),
    })

    await mcpStore.searchConfigs('git')

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['keep'])
    expect(mcpStore.pagination).toEqual(paginationBefore)
    expect(mcpStore.loading).toBe(false)
    expect(mcpStore.error).toBeNull()
  })

  it('propagates request failures without setting the shared error', async () => {
    mockApiGet.mockRejectedValueOnce(new Error('boom'))

    await expect(mcpStore.searchConfigs('x')).rejects.toThrow('boom')
    expect(mcpStore.error).toBeNull()
  })
})

describe('mcpStore.deleteConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mcpStore.configs = [{ id: 'x' } as any, { id: 'y' } as any]
    mcpStore.error = null
  })

  it('passes skipErrorHandling and removes the config on success', async () => {
    mockApiDelete.mockResolvedValueOnce({})
    await mcpStore.deleteConfig('x')
    expect(mockApiDelete).toHaveBeenCalledWith('v1/mcp-configs/x', undefined, {
      skipErrorHandling: true,
    })
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['y'])
  })

  it('rethrows and keeps the list when refused', async () => {
    const refusal = { parsedError: { message: 'in use' } }
    mockApiDelete.mockRejectedValueOnce(refusal)
    await expect(mcpStore.deleteConfig('x')).rejects.toBe(refusal)
    expect(mcpStore.configs).toHaveLength(2)
    expect(mcpStore.error).toContain('in use')
  })
})

describe('mcpStore.indexConfigs stale responses', () => {
  it('ignores a slow earlier response that arrives after a later one', async () => {
    mcpStore.configs = []
    let resolveSlow!: (value: unknown) => void
    const slow = new Promise((resolve) => {
      resolveSlow = resolve
    })
    mockApiGet.mockReturnValueOnce(slow)
    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'fast' }], page: 0, per_page: 20, total: 1 }),
    })

    const first = mcpStore.indexConfigs({ sort_by_usage: 'asc' }, 0, 20)
    await mcpStore.indexConfigs({ sort_by_usage: 'desc' }, 0, 20)
    resolveSlow({
      json: async () => ({ configs: [{ id: 'slow' }], page: 0, per_page: 20, total: 1 }),
    })
    await first

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['fast'])
    expect(mcpStore.loading).toBe(false)
    expect(mockApiGet.mock.calls[0][0]).toContain('sort_by_usage=asc')
    expect(mockApiGet.mock.calls[1][0]).toContain('sort_by_usage=desc')
  })
})

describe('mcpStore.indexConfigs page correction', () => {
  const pageBody = (configs: { id: string }[], page: number, total: number) => ({
    json: async () => ({ configs, page, per_page: 10, total }),
  })

  beforeEach(() => {
    mockApiGet.mockReset()
    mcpStore.configs = []
    mcpStore.clearCache()
  })

  it('steps back to the last valid page using the response pagination', async () => {
    mockApiGet.mockResolvedValueOnce(pageBody([], 2, 20))
    mockApiGet.mockResolvedValueOnce(pageBody([{ id: 'p1-a' }], 1, 20))

    await mcpStore.indexConfigs({ search: 'git' }, 2, 10)

    expect(mockApiGet).toHaveBeenCalledTimes(2)
    expect(mockApiGet.mock.calls[1][0]).toContain('page=1')
    expect(mockApiGet.mock.calls[1][0]).toContain('search=git')
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['p1-a'])
    expect(mcpStore.pagination.page).toBe(1)
  })

  it('does not let a post-delete refresh fall back over a clear-search result', async () => {
    // Post-delete refresh for search "git" on page 1 is in flight.
    const refresh = deferredResponse()
    mockApiGet.mockReturnValueOnce(refresh.promise)
    // Clearing the search starts a newer request for the full catalog.
    mockApiGet.mockResolvedValueOnce(pageBody([{ id: 'a' }, { id: 'b' }], 0, 12))

    const stale = mcpStore.indexConfigs({ search: 'git' }, 1, 10)
    await mcpStore.indexConfigs({ search: undefined }, 0, 10)
    refresh.resolve(pageBody([], 1, 0))
    await stale

    // No fallback with the old search was issued after the clear.
    expect(mockApiGet).toHaveBeenCalledTimes(2)
    expect(mockApiGet.mock.calls[1][0]).not.toContain('search=git')
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['a', 'b'])
    expect(mcpStore.pagination.totalCount).toBe(12)
  })

  it('drops a fallback response that arrives after clearing the search', async () => {
    mockApiGet.mockResolvedValueOnce(pageBody([], 2, 20))
    const fallback = deferredResponse()
    mockApiGet.mockReturnValueOnce(fallback.promise)
    mockApiGet.mockResolvedValueOnce(pageBody([{ id: 'a' }, { id: 'b' }], 0, 12))

    const stale = mcpStore.indexConfigs({ search: 'git' }, 2, 10)
    await vi.waitFor(() => expect(mockApiGet).toHaveBeenCalledTimes(2))
    await mcpStore.indexConfigs({ search: undefined }, 0, 10)
    fallback.resolve(pageBody([{ id: 'stale-git' }], 1, 11))
    await stale

    expect(mcpStore.configs.map((c) => c.id)).toEqual(['a', 'b'])
    expect(mcpStore.pagination.page).toBe(0)
    expect(mcpStore.pagination.totalCount).toBe(12)
    expect(mcpStore.loading).toBe(false)
  })

  it('does not step back from the first page when the search matches nothing', async () => {
    mockApiGet.mockResolvedValueOnce(pageBody([], 0, 0))

    await mcpStore.indexConfigs({ search: 'none' }, 0, 10)

    expect(mockApiGet).toHaveBeenCalledTimes(1)
    expect(mcpStore.configs).toEqual([])
    expect(mcpStore.pagination.page).toBe(0)
  })
})

describe('mcpStore.refreshConfigs', () => {
  beforeEach(() => {
    mockApiGet.mockReset()
    mcpStore.configs = []
    mcpStore.pagination = { page: 2, perPage: 10, totalPages: 3, totalCount: 25 }
    mcpStore.clearCache()
  })

  it('reloads the page of the latest list request with the given filters and page size', async () => {
    // The page the admin is on was requested before the refresh.
    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'g' }], page: 2, per_page: 10, total: 21 }),
    })
    await mcpStore.indexConfigs({ search: 'git', sort_by_usage: 'asc' }, 2, 10)

    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'g' }], page: 2, per_page: 10, total: 21 }),
    })
    await mcpStore.refreshConfigs({ search: 'git', sort_by_usage: 'asc' })

    const url = String(mockApiGet.mock.calls[1][0])
    expect(url).toContain('page=2')
    expect(url).toContain('per_page=10')
    expect(url).toContain('search=git')
    expect(url).toContain('sort_by_usage=asc')
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['g'])
  })
})

describe('mcpStore list error state', () => {
  beforeEach(() => {
    mockApiGet.mockReset()
    mcpStore.configs = []
    mcpStore.listError = null
    mcpStore.pagination = { page: 0, perPage: 10, totalPages: 0, totalCount: 0 }
    mcpStore.clearCache()
  })

  it('sets listError when a list request fails and clears it on the next success', async () => {
    mockApiGet.mockRejectedValueOnce(new Error('Server returned 500'))
    await expect(mcpStore.indexConfigs({ search: 'git' }, 0, 10)).rejects.toThrow()
    expect(mcpStore.listError).toBe('Server returned 500')
    expect(mcpStore.loading).toBe(false)

    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'g' }], page: 0, per_page: 10, total: 1 }),
    })
    await mcpStore.indexConfigs({ search: 'git' }, 0, 10)
    expect(mcpStore.listError).toBeNull()
  })

  it('does not set listError for a failed mutation, which has its own error', async () => {
    mockApiPost.mockRejectedValueOnce(new Error('conflict'))
    await expect(mcpStore.createConfig({ name: 'x' } as never)).rejects.toThrow()
    expect(mcpStore.listError).toBeNull()
    expect(mcpStore.error).toContain('Failed to create MCP configuration')
  })

  it('retryConfigs repeats the failed request with its own search, sort and page', async () => {
    mockApiGet.mockRejectedValueOnce(new Error('boom'))
    await expect(
      mcpStore.indexConfigs({ search: 'git', sort_by_usage: 'asc' }, 2, 10)
    ).rejects.toThrow()

    mockApiGet.mockResolvedValueOnce({
      json: async () => ({ configs: [{ id: 'g' }], page: 2, per_page: 10, total: 21 }),
    })
    await mcpStore.retryConfigs()

    const url = String(mockApiGet.mock.calls[1][0])
    expect(url).toContain('page=2')
    expect(url).toContain('search=git')
    expect(url).toContain('sort_by_usage=asc')
    expect(mcpStore.listError).toBeNull()
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['g'])
  })
})

describe('mcpStore.refreshConfigs latest requested page', () => {
  const pageResponse = (configs: { id: string }[], page: number, total: number) => ({
    json: async () => ({ configs, page, per_page: 10, total }),
  })

  beforeEach(() => {
    mockApiGet.mockReset()
    mcpStore.configs = []
    mcpStore.listError = null
    mcpStore.pagination = { page: 2, perPage: 10, totalPages: 3, totalCount: 25 }
    mcpStore.clearCache()
  })

  it('keeps page 0 when a new search resets to page 0 while a refresh is pending', async () => {
    // The admin is on page 2 of a "git" search.
    mockApiGet.mockResolvedValueOnce(pageResponse([{ id: 'a' }], 2, 25))
    await mcpStore.indexConfigs({ search: 'git' }, 2, 10)

    // A new search resets to page 0; its response has not arrived yet, so the stored page is still 2.
    const newSearch = deferredResponse()
    mockApiGet.mockReturnValueOnce(newSearch.promise)
    const pendingSearch = mcpStore.indexConfigs({ search: 'new' }, 0, 10)

    // The post-delete refresh runs now, with the search on screen.
    mockApiGet.mockResolvedValueOnce(pageResponse([{ id: 'n' }], 0, 1))
    await mcpStore.refreshConfigs({ search: 'new' })

    const refreshUrl = String(mockApiGet.mock.calls[2][0])
    expect(refreshUrl).toContain('page=0')
    expect(refreshUrl).toContain('search=new')
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['n'])

    newSearch.resolve(pageResponse([{ id: 'stale' }], 0, 1))
    await pendingSearch
    expect(mcpStore.configs.map((c) => c.id)).toEqual(['n'])
  })

  it('uses the page the store stepped back to when it corrected an out-of-range page', async () => {
    mockApiGet.mockResolvedValueOnce(pageResponse([], 2, 20))
    mockApiGet.mockResolvedValueOnce(pageResponse([{ id: 'p1' }], 1, 20))
    await mcpStore.indexConfigs({ search: 'git' }, 2, 10)

    mockApiGet.mockResolvedValueOnce(pageResponse([{ id: 'p1' }], 1, 20))
    await mcpStore.refreshConfigs({ search: 'git' })

    expect(String(mockApiGet.mock.calls[2][0])).toContain('page=1')
  })
})
