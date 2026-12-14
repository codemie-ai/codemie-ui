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
import api from '@/utils/api'

// Monotonic id of the latest indexConfigs call; older responses are ignored.
let latestIndexRequestId = 0
// The last list request, replayed by retryConfigs after a failed load.
let lastIndexRequest: { filters: MCPFilters; page: number; perPage: number } | null = null

// Last valid page when the requested one is past the end or empty (but not the first page).
const clampToLastPage = (page: number, totalPages: number, rowCount: number) =>
  page > MCP_DEFAULT_PAGE && (rowCount === 0 || page >= totalPages)
    ? Math.max(MCP_DEFAULT_PAGE, totalPages - 1)
    : page

interface MCPStore {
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
  /** Current filter settings */
  filters: MCPFilters
  /** Fetch list of MCP configurations */
  indexConfigs: (filters?: MCPFilters, page?: number, perPage?: number) => Promise<MCPConfig[]>
  /** Reload the current page and page size with the given filters (search, sort) */
  refreshConfigs: (filters?: MCPFilters) => Promise<MCPConfig[]>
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

export const mcpStore = proxy<MCPStore>({
  configs: [],
  pagination: {
    page: MCP_DEFAULT_PAGE,
    perPage: MCP_DEFAULT_PER_PAGE,
    totalPages: 0,
    totalCount: 0,
  },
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
   * ```
   */
  async indexConfigs(filters = {}, page = MCP_DEFAULT_PAGE, perPage = MCP_DEFAULT_PER_PAGE) {
    latestIndexRequestId += 1
    const requestId = latestIndexRequestId
    const isSuperseded = () => requestId !== latestIndexRequestId
    lastIndexRequest = { filters, page, perPage }
    this.loading = true
    this.error = null
    this.listError = null

    try {
      const fetchPage = async (pageToFetch: number) => {
        const params = {
          page: pageToFetch,
          per_page: perPage,
          ...this.filters,
          ...filters,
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
        const body = await response.json()

        console.log('[MCP Store] Received response:', body)
        return body
      }

      let data = await fetchPage(page)

      // A change can leave the requested page past the last one that still has rows (e.g. the last
      // row of the last page was deleted). Step back using this response's own pagination, but only
      // while this request is still the newest: a newer request (e.g. clearing the search) must not
      // be followed by a fallback that reuses this request's filters.
      const servedPage = data.page ?? page
      const totalPages = Math.ceil((data.total ?? 0) / (data.per_page ?? perPage))
      const correctedPage = clampToLastPage(servedPage, totalPages, (data.configs ?? []).length)
      if (correctedPage !== servedPage && !isSuperseded()) {
        // Keep the latest requested page in step, so a refresh started now targets the page we moved to.
        if (lastIndexRequest) lastIndexRequest = { ...lastIndexRequest, page: correctedPage }
        data = await fetchPage(correctedPage)
      }

      const incomingConfigs = data.configs ?? []
      incomingConfigs.forEach((config) => catalogCache.set(config.id, config))

      // A newer request was started while this one was in flight: ignore this response.
      if (!isSuperseded()) {
        this.configs = incomingConfigs
        this.listError = null

        this.pagination = {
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
        this.error = `Failed to fetch MCP configurations: ${contextualError}`
        this.listError = contextualError
      }
      console.error('MCP Store Error (indexConfigs):', error)
      throw error
    } finally {
      if (!isSuperseded()) {
        this.loading = false
      }
    }
  },

  /**
   * Reloads the page of the latest list request, with the given filters. That page is recorded when
   * the request starts, so a search that reset to page 0 while a refresh was pending is respected.
   * The store corrects a page left past the end.
   */
  refreshConfigs(filters: MCPFilters = {}) {
    const page = lastIndexRequest?.page ?? this.pagination.page
    const perPage = lastIndexRequest?.perPage ?? this.pagination.perPage
    return this.indexConfigs(filters, page, perPage)
  },

  /** Repeats the last list request, so a retry keeps the search, sort and page of the failed load. */
  retryConfigs() {
    if (!lastIndexRequest) return this.indexConfigs()
    const { filters, page, perPage } = lastIndexRequest
    return this.indexConfigs(filters, page, perPage)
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
