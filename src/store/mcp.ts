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

/**
 * MCP Store
 * State management for MCP (Model Context Protocol) server configurations
 */

import { proxy } from 'valtio'

import { MCP_DEFAULT_PAGE, MCP_DEFAULT_PER_PAGE, MCP_DEFAULT_FILTERS } from '@/constants/mcp'
import { Pagination } from '@/types/common'
import { MCPConfig, MCPConfigRequest, MCPFilters, MCPTestResult } from '@/types/entity/mcp'
import { SortState } from '@/types/table'
import api from '@/utils/api'

/** State of one fetched config list. The management list and the marketplace list each own one. */
interface MCPConfigList {
  /** List of MCP server configurations */
  configs: MCPConfig[]
  /** Pagination information */
  pagination: Pagination
  /** Loading state for async operations */
  loading: boolean
  /** Error message if any operation fails */
  error: string | null
  /** Error from the last list request only (not from mutations); drives the list's error state */
  listError: string | null
}

interface MCPMarketplaceStore extends MCPConfigList {
  /**
   * Fetch marketplace configs (public, active) into the marketplace list.
   * Never writes the management list in mcpStore.
   */
  indexConfigs: (filters?: MCPFilters, page?: number, perPage?: number) => Promise<MCPConfig[]>
}

interface MCPStore extends MCPConfigList {
  /** Current filter settings */
  filters: MCPFilters
  /** Fetch list of MCP configurations */
  indexConfigs: (
    filters?: MCPFilters,
    page?: number,
    perPage?: number,
    sort?: SortState
  ) => Promise<MCPConfig[]>
  /** Reload the current page and page size with the given filters (search, usage sort) and name sort */
  refreshConfigs: (filters?: MCPFilters, sort?: SortState) => Promise<MCPConfig[]>
  /** Repeat the last list request (same search, sort, page) after it failed */
  retryConfigs: () => Promise<MCPConfig[]>
  /** Search MCP configurations by name without touching the shared list/pagination state */
  searchConfigs: (search?: string, perPage?: number) => Promise<MCPConfig[]>
  /** Fetch single MCP configuration by ID */
  getConfig: (id: string) => Promise<MCPConfig>
  /** Get config from catalog cache by ID */
  getCachedConfig: (id: string) => MCPConfig | undefined
  /** Clear catalog cache (for testing) */
  clearCache: () => void
  /** Create new MCP configuration */
  createConfig: (data: MCPConfigRequest) => Promise<MCPConfig>
  /** Clone an existing MCP configuration from form-submitted data */
  cloneConfigFromForm: (id: string, data: Partial<MCPConfigRequest>) => Promise<MCPConfig>
  /** Update existing MCP configuration */
  updateConfig: (id: string, data: Partial<MCPConfigRequest>) => Promise<MCPConfig>
  /** IDs of configs with a test request currently in flight */
  testingConfigIds: string[]
  /** Run connectivity test for a saved MCP configuration (admin only) */
  testConfig: (id: string, settingsId?: string) => Promise<MCPTestResult>
  /** Delete MCP configuration */
  deleteConfig: (id: string) => Promise<void>
  /** Update current filters */
  setFilters: (filters: MCPFilters) => void
  /** Reset filters to default values */
  resetFilters: () => void
}

const inflightRequests = new Map<string, Promise<MCPConfig>>()
const catalogCache = new Map<string, MCPConfig>()
const inflightTests = new Map<string, Promise<MCPTestResult>>()

// The last management list request, replayed by retryConfigs after a failed load.
let lastIndexRequest: {
  filters: MCPFilters
  page: number
  perPage: number
  sort: SortState | undefined
} | null = null

// Last valid page when the requested one is past the end or empty (but not the first page).
const clampToLastPage = (page: number, totalPages: number, rowCount: number) =>
  page > MCP_DEFAULT_PAGE && (rowCount === 0 || page >= totalPages)
    ? Math.max(MCP_DEFAULT_PAGE, totalPages - 1)
    : page

const emptyPagination = (): Pagination => ({
  page: MCP_DEFAULT_PAGE,
  perPage: MCP_DEFAULT_PER_PAGE,
  totalPages: 0,
  totalCount: 0,
})

// Per-list request sequences: a response only updates its list when it is the latest call on that list
const managementRequestSeq = { current: 0 }
const marketplaceRequestSeq = { current: 0 }

/** Requests one page of configs and caches each one. Writes no list state. */
const requestConfigPage = async (
  baseFilters: MCPFilters,
  filters: MCPFilters,
  page: number,
  perPage: number,
  sort: SortState | undefined
) => {
  const params: Record<string, unknown> = {
    page,
    per_page: perPage,
    ...baseFilters,
    ...filters,
  }
  if (sort?.sortKey) {
    params.sort_by = sort.sortKey
    params.sort_order = sort.sortOrder ?? 'asc'
  }

  console.log('[MCP Store] Fetching configs with params:', params)

  // Build query string using URLSearchParams
  const queryParams = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined) {
      queryParams.append(key, String(value))
    }
  })
  const queryString = queryParams.toString()
  const url = queryString ? `v1/mcp-configs?${queryString}` : 'v1/mcp-configs'

  const response = await api.get(url)
  const data = await response.json()

  console.log('[MCP Store] Received response:', data)
  ;(data.configs ?? []).forEach((config: MCPConfig) => catalogCache.set(config.id, config))
  return data
}

/**
 * Runs one list fetch into `list`. Only the newest call on `seq` writes configs, pagination,
 * loading and error; a superseded call still resolves with its own data.
 * When `onPageCorrected` is given, a page left past the last one that has rows (e.g. the last row
 * of the last page was deleted) is stepped back to the last valid page and fetched again.
 */
const fetchConfigList = async (
  list: MCPConfigList,
  seq: { current: number },
  baseFilters: MCPFilters,
  filters: MCPFilters,
  { page, perPage, sort }: { page: number; perPage: number; sort: SortState | undefined },
  onPageCorrected?: (page: number) => void
): Promise<MCPConfig[]> => {
  seq.current += 1
  const requestId = seq.current
  const isSuperseded = () => requestId !== seq.current
  list.loading = true
  list.error = null
  list.listError = null

  try {
    let data = await requestConfigPage(baseFilters, filters, page, perPage, sort)

    if (onPageCorrected) {
      // Uses this response's own pagination, and only while this request is still the newest: a newer
      // request (e.g. clearing the search) must not be followed by a fallback reusing these filters.
      const servedPage = data.page ?? page
      const totalPages = Math.ceil((data.total ?? 0) / (data.per_page ?? perPage))
      const correctedPage = clampToLastPage(servedPage, totalPages, (data.configs ?? []).length)
      if (correctedPage !== servedPage && !isSuperseded()) {
        onPageCorrected(correctedPage)
        data = await requestConfigPage(baseFilters, filters, correctedPage, perPage, sort)
      }
    }

    const incomingConfigs: MCPConfig[] = data.configs ?? []
    if (!isSuperseded()) {
      list.configs = incomingConfigs
      list.pagination = {
        page: data.page ?? 0,
        perPage: data.per_page ?? 20,
        totalPages: Math.ceil((data.total ?? 0) / (data.per_page ?? 20)),
        totalCount: data.total ?? 0,
      }
    }

    return incomingConfigs
  } catch (error: any) {
    if (!isSuperseded()) {
      const contextualError = error.response?.data?.message ?? error.message
      list.error = `Failed to fetch MCP configurations: ${contextualError}`
      list.listError = contextualError
    }
    console.error('MCP Store Error (indexConfigs):', error)
    throw error
  } finally {
    if (!isSuperseded()) {
      list.loading = false
    }
  }
}

export const mcpStore = proxy<MCPStore>({
  configs: [],
  pagination: emptyPagination(),
  loading: false,
  error: null,
  listError: null,
  filters: MCP_DEFAULT_FILTERS,
  testingConfigIds: [],

  /**
   * Fetches MCP server configurations with optional filtering and pagination
   *
   * @param filters - Optional filters (category, search, is_public, active_only)
   * @param page - Page number (0-indexed), defaults to MCP_DEFAULT_PAGE
   * @param perPage - Number of items per page (max 100), defaults to MCP_DEFAULT_PER_PAGE
   * @param sort - Optional server-side sort; sent as sort_by/sort_order only when sortKey is set.
   *   Never stored in `filters`, so other callers of the store are unaffected.
   * @returns Promise resolving to array of MCP configurations
   * @throws Error if API request fails
   *
   * @example
   * ```typescript
   * // Fetch first page with default settings
   * await mcpStore.indexConfigs()
   *
   * // Fetch with filters
   * await mcpStore.indexConfigs({ category: 'AI', search: 'github', is_public: true }, 0, 20)
   *
   * // Fetch sorted by name, descending
   * await mcpStore.indexConfigs({}, 0, 20, { sortKey: 'name', sortOrder: 'desc' })
   * ```
   */
  indexConfigs(
    filters = {},
    page = MCP_DEFAULT_PAGE,
    perPage = MCP_DEFAULT_PER_PAGE,
    sort: SortState | undefined = undefined
  ) {
    lastIndexRequest = { filters, page, perPage, sort }
    return fetchConfigList(
      this,
      managementRequestSeq,
      this.filters,
      filters,
      { page, perPage, sort },
      (correctedPage) => {
        // Keep the latest requested page in step, so a refresh started now targets the page we moved to.
        if (lastIndexRequest) lastIndexRequest = { ...lastIndexRequest, page: correctedPage }
      }
    )
  },

  /**
   * Reloads the page of the latest list request, with the given filters. That page is recorded when
   * the request starts, so a search that reset to page 0 while a refresh was pending is respected.
   * The store corrects a page left past the end.
   */
  refreshConfigs(filters?: MCPFilters, sort?: SortState) {
    const page = lastIndexRequest?.page ?? this.pagination.page
    const perPage = lastIndexRequest?.perPage ?? this.pagination.perPage
    return this.indexConfigs(filters, page, perPage, sort)
  },

  /** Repeats the last list request, so a retry keeps the search, sort and page of the failed load. */
  retryConfigs() {
    if (!lastIndexRequest) return this.indexConfigs()
    const { filters, page, perPage, sort } = lastIndexRequest
    return this.indexConfigs(filters, page, perPage, sort)
  },

  /**
   * Looks up MCP configurations by name for option pickers (e.g. the Skills filter).
   * Unlike `indexConfigs` it does not overwrite `configs`, `pagination`, `loading` or `error`,
   * so a picker on another page cannot clobber the MCP list state.
   */
  async searchConfigs(search = '', perPage = MCP_DEFAULT_PER_PAGE) {
    const queryParams = new URLSearchParams({
      page: String(MCP_DEFAULT_PAGE),
      per_page: String(perPage),
    })
    if (search) queryParams.append('search', search)

    const response = await api.get(`v1/mcp-configs?${queryParams.toString()}`)
    const data = await response.json()
    const configs: MCPConfig[] = data.configs ?? []
    configs.forEach((config) => catalogCache.set(config.id, config))
    return configs
  },

  /**
   * Fetches a single MCP configuration by ID
   * Note: Reserved for future use when individual config details are needed
   *
   * @param id - The unique identifier of the MCP configuration
   * @returns Promise resolving to the MCP configuration
   * @throws Error if configuration not found or API request fails
   */
  async getConfig(id: string) {
    const existing = this.configs.find((c) => c.id === id)
    if (existing) return existing

    const inflight = inflightRequests.get(id)
    if (inflight) return inflight

    // Loading/error for this single-id lookup are intentionally NOT written to the shared
    // `this.loading`/`this.error` fields: callers (e.g. useMcpFilterValidation) may invoke
    // getConfig concurrently for several ids, and a shared field would race with other
    // in-flight mcpStore calls (indexConfigs, another getConfig) — see EPMCDME-15653 CR-004.
    const promise = (async () => {
      try {
        // Silent: callers treat a failed lookup themselves (empty state, raw id, unmarked card).
        const response = await api.get(`v1/mcp-configs/${id}`, { skipErrorHandling: true })
        const result = await response.json()
        catalogCache.set(result.id, result)
        if (!this.configs.some((c) => c.id === result.id)) {
          this.configs.push(result)
        }
        return result
      } catch (error: any) {
        console.error('MCP Store Error (getConfig):', error)
        throw error
      } finally {
        inflightRequests.delete(id)
      }
    })()

    inflightRequests.set(id, promise)
    return promise
  },

  /**
   * Creates a new MCP server configuration
   *
   * @param data - Configuration data for the new MCP server
   * @returns Promise resolving to the created MCP configuration
   * @throws Error if validation fails or API request fails
   *
   * @example
   * ```typescript
   * const newConfig = await mcpStore.createConfig({
   *   name: 'GitHub MCP',
   *   description: 'Access GitHub repositories',
   *   config: { command: 'npx', args: ['@modelcontextprotocol/server-github'] },
   *   is_public: true
   * })
   * ```
   */
  async createConfig(data: MCPConfigRequest) {
    this.loading = true
    this.error = null

    try {
      const response = await api.post('v1/mcp-configs', data)
      const result = await response.json()

      // Add to the beginning of the list
      this.configs.unshift(result)
      this.pagination.totalCount += 1

      return result
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to create MCP configuration: ${contextualError}`
      console.error('MCP Store Error (createConfig):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  /**
   * Clones an existing MCP server configuration from modal form data
   *
   * @param id - The unique identifier of the source configuration to clone
   * @param data - Form-submitted configuration data for the new (cloned) server
   * @returns Promise resolving to the cloned MCP configuration
   * @throws Error if validation fails or API request fails
   *
   * @example
   * ```typescript
   * const cloned = await mcpStore.cloneConfigFromForm('config-123', data)
   * ```
   */
  async cloneConfigFromForm(id: string, data: Partial<MCPConfigRequest>) {
    this.loading = true
    this.error = null

    try {
      const response = await api.post(`v1/mcp-configs/${id}/clone`, data)
      const result = await response.json()

      // Add to the beginning of the list
      this.configs.unshift(result)
      this.pagination.totalCount += 1

      return result
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to clone MCP configuration: ${contextualError}`
      console.error('MCP Store Error (cloneConfigFromForm):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  /**
   * Updates an existing MCP configuration
   *
   * @param id - The unique identifier of the configuration to update
   * @param data - Partial configuration data to update
   * @returns Promise resolving to the updated MCP configuration
   * @throws Error if configuration not found or API request fails
   *
   * @example
   * ```typescript
   * const updated = await mcpStore.updateConfig('config-123', {
   *   name: 'Updated Name',
   *   is_active: false
   * })
   * ```
   */
  async updateConfig(id: string, data: Partial<MCPConfigRequest>) {
    this.loading = true
    this.error = null

    try {
      const response = await api.put(`v1/mcp-configs/${id}`, data)
      const result = await response.json()

      catalogCache.set(result.id, result)

      // Update in the list
      const index = this.configs.findIndex((config) => config.id === id)
      if (index !== -1) {
        this.configs[index] = result
      }

      return result
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to update MCP configuration: ${contextualError}`
      console.error('MCP Store Error (updateConfig):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  /**
   * Runs the connectivity test for a saved MCP configuration and returns the
   * transient result (not persisted, no list/cache updates).
   * A second call for an id already in flight returns the same promise.
   * Errors (including auth-required Response objects) are rethrown untouched.
   */
  testConfig(id: string, settingsId?: string) {
    const existing = inflightTests.get(id)
    if (existing) return existing

    this.testingConfigIds = [...this.testingConfigIds, id]

    const request = (async () => {
      try {
        const response = await api.post(
          `v1/mcp-configs/${id}/test`,
          settingsId ? { settings_id: settingsId } : undefined,
          { skipErrorHandling: true }
        )
        const result: MCPTestResult = await response.json()

        return result
      } finally {
        inflightTests.delete(id)
        this.testingConfigIds = this.testingConfigIds.filter((item) => item !== id)
      }
    })()

    inflightTests.set(id, request)
    return request
  },

  /**
   * Deletes an MCP configuration
   *
   * @param id - The unique identifier of the configuration to delete
   * @returns Promise that resolves when deletion is complete
   * @throws Error if configuration not found or API request fails
   *
   * @example
   * ```typescript
   * await mcpStore.deleteConfig('config-123')
   * ```
   */
  async deleteConfig(id: string) {
    this.loading = true
    this.error = null

    try {
      await api.delete(`v1/mcp-configs/${id}`, undefined, { skipErrorHandling: true })

      catalogCache.delete(id)

      // Remove from the list
      this.configs = this.configs.filter((config) => config.id !== id)
      this.pagination.totalCount -= 1
    } catch (error: any) {
      const contextualError = error.parsedError?.message ?? error.message
      this.error = `Failed to delete MCP configuration: ${contextualError}`
      console.error('MCP Store Error (deleteConfig):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  /**
   * Get config from catalog cache by ID
   * Used by MCPToolkit to check availability of servers already added to assistant
   *
   * @param id - The unique identifier of the MCP configuration
   * @returns The cached configuration or undefined if not found
   */
  getCachedConfig(id: string) {
    return catalogCache.get(id)
  },

  /**
   * Clear catalog cache
   * Used by tests to reset cache state between test runs
   */
  clearCache() {
    catalogCache.clear()
  },

  /**
   * Updates the current filter settings
   * Merges new filters with existing ones
   *
   * @param filters - Filter settings to apply
   *
   * @example
   * ```typescript
   * mcpStore.setFilters({ category: 'AI', active_only: true })
   * ```
   */
  setFilters(filters: MCPFilters) {
    this.filters = { ...this.filters, ...filters }
  },

  /**
   * Resets all filters to their default values
   * Note: Reserved for future filter reset functionality
   */
  resetFilters() {
    this.filters = MCP_DEFAULT_FILTERS
  },
})

/**
 * Marketplace config list, separate from the management list in `mcpStore`.
 * The marketplace modal reads and writes only this state, so its requests can never overwrite
 * the management page's sorted list. Base filters are still read from `mcpStore.filters`, so the
 * marketplace request params are the same as before.
 */
export const mcpMarketplaceStore = proxy<MCPMarketplaceStore>({
  configs: [],
  pagination: emptyPagination(),
  loading: false,
  error: null,
  listError: null,

  /**
   * Fetches marketplace configs into the marketplace list.
   *
   * @param filters - Optional filters (category, search, is_public, active_only)
   * @param page - Page number (0-indexed), defaults to MCP_DEFAULT_PAGE
   * @param perPage - Number of items per page, defaults to MCP_DEFAULT_PER_PAGE
   * @returns Promise resolving to array of MCP configurations
   * @throws Error if API request fails
   */
  indexConfigs(filters = {}, page = MCP_DEFAULT_PAGE, perPage = MCP_DEFAULT_PER_PAGE) {
    return fetchConfigList(this, marketplaceRequestSeq, mcpStore.filters, filters, {
      page,
      perPage,
      sort: undefined,
    })
  },
})
