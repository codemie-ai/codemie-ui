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

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSnapshot } from 'valtio'

import { MCP_DEFAULT_PAGE, MCP_DEFAULT_SORT } from '@/constants/mcp'
import { useTableFilters } from '@/hooks/useTableFilters'
import { mcpStore } from '@/store/mcp'
import { userStore } from '@/store/user'
import { MCPConfig, MCPConfigRequest, MCPFilters } from '@/types/entity/mcp'
import { SortState } from '@/types/table'
import toaster from '@/utils/toaster'

import { useMCPManagementSearch } from './useMCPManagementSearch'
import { formatDeleteError } from '../utils/formatDeleteError'

// Only admins and maintainers may sort by usage; everyone else never sends the param.
const canSortByUsage = () => !!(userStore.user?.isAdmin || userStore.user?.isMaintainer)

// Assignments is sent as the sort_by_usage filter; any other key goes to the store as sort_by/sort_order.
const buildRequest = (sort: SortState, search: string | undefined) => {
  const byUsage = sort.sortKey === 'assignments'
  const filters: MCPFilters = {
    ...(byUsage && sort.sortOrder && canSortByUsage() ? { sort_by_usage: sort.sortOrder } : {}),
    search,
  }
  return { filters, nameSort: byUsage ? undefined : sort }
}

const loadSafely = async (load: () => Promise<unknown>) => {
  try {
    await load()
  } catch (error) {
    console.error('Failed to load MCP configurations:', error)
  }
}

/**
 * Custom hook for MCP Management Page
 * Manages state and handlers for MCP server configuration management
 */
export const useMCPManagement = () => {
  const { pagination, configs } = useSnapshot(mcpStore)
  const [showModal, setShowModal] = useState(false)
  const [modalMode, setModalMode] = useState<'add' | 'edit' | 'clone'>('add')
  const [editingServer, setEditingServer] = useState<MCPConfig | null>(null)
  const [cloneSource, setCloneSource] = useState<MCPConfig | null>(null)
  // The row whose Clone modal is currently open, so its menu item stays disabled for the
  // whole lifetime of the open draft, preventing a second click from discarding in-progress edits.
  const activeCloneId = useMemo(
    () => (showModal && modalMode === 'clone' ? cloneSource?.id ?? null : null),
    [showModal, modalMode, cloneSource]
  )
  // Synchronous guard against double-dispatch: React state updates from setCloningId
  // are not visible until the next render, so a rapid double-click/double-select on
  // Clone before that render can otherwise fire two concurrent clone requests.
  const [detailsServerId, setDetailsServerId] = useState<string | null>(null)
  // Last-known snapshot of the server shown in the details panel. Falls back to this when
  // the live lookup below misses (pagination/filter/list refresh dropped the config), so the
  // panel keeps showing the server instead of silently vanishing.
  const lastKnownDetailsServerRef = useRef<MCPConfig | null>(null)
  // Derived live from the configs snapshot so list refreshes/updates show up here.
  const liveDetailsServer = detailsServerId
    ? configs.find((config) => config.id === detailsServerId) ?? null
    : null
  if (liveDetailsServer) {
    lastKnownDetailsServerRef.current = liveDetailsServer
  }
  const detailsServer = detailsServerId
    ? liveDetailsServer ?? lastKnownDetailsServerRef.current
    : null

  // Server-side sort owned here so every fetch the page makes carries it. Kept out of
  // mcpStore.filters, which the marketplace modal shares.
  const [sort, setSort] = useState<SortState>(MCP_DEFAULT_SORT)
  // Latest sort and search, read by callbacks that can run after a newer change (e.g. a delete that
  // resolves after the search was cleared). Set where they change, and kept in step on each render.
  const latestRef = useRef<{ sort: SortState; activeSearch: string | undefined }>({
    sort,
    activeSearch: undefined,
  })
  latestRef.current.sort = sort

  // Single loader used by mount, sorting, pagination, search and any refresh, so the sort and search
  // are never dropped.
  const fetchConfigs = useCallback(
    (page: number, perPage: number, nextSort: SortState, search: string | undefined) => {
      const { filters, nameSort } = buildRequest(nextSort, search)
      return loadSafely(() => mcpStore.indexConfigs(filters, page, perPage, nameSort))
    },
    []
  )

  // A search change returns to the first page, keeping the current sort.
  const onSearchApplied = useCallback(
    (search: string | undefined) => {
      latestRef.current.activeSearch = search
      // noinspection JSIgnoredPromiseFromCall
      fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, latestRef.current.sort, search)
    },
    [fetchConfigs, pagination.perPage]
  )
  const { searchText, activeSearch, setSearchText, clearSearch } =
    useMCPManagementSearch(onSearchApplied)
  latestRef.current.activeSearch = activeSearch

  const handleSortChange = useCallback(
    (nextSort: SortState) => {
      setSort(nextSort)
      latestRef.current.sort = nextSort
      // noinspection JSIgnoredPromiseFromCall
      fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, nextSort, latestRef.current.activeSearch)
    },
    [fetchConfigs, pagination.perPage]
  )
  // Controlled mode: the uncontrolled variant invokes the callback inside a state updater.
  // The hook's own pagination is ignored; page state lives in mcpStore.pagination.
  const { onSort } = useTableFilters({ sort, onSortCallback: handleSortChange })

  // Load configs on mount
  useEffect(() => {
    // Page resets to the default because sort is local state and restarts on every mount
    // noinspection JSIgnoredPromiseFromCall
    fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, sort, activeSearch)
  }, [])

  const handlePageChange = useCallback(
    (page: number, newPerPage?: number) => {
      // noinspection JSIgnoredPromiseFromCall
      fetchConfigs(page, newPerPage ?? pagination.perPage, sort, activeSearch)
    },
    [fetchConfigs, pagination.perPage, sort, activeSearch]
  )

  // A save or delete can finish after the admin leaves the page; the refresh is skipped then, so it
  // does not overwrite the list for another consumer of the shared store.
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Reloads the list after a create, clone, update or delete, with the search and sort on screen when
  // it runs (not when the save or delete started). A saved item may now belong at a different position
  // under the active sort, so create and clone land on the first page; edit and delete stay on the
  // current page, and the store steps a page past the end back.
  const reloadAfterMutation = useCallback(
    (toFirstPage = false) => {
      if (!isMountedRef.current) return Promise.resolve()
      const { sort: latestSort, activeSearch: latestSearch } = latestRef.current
      if (toFirstPage) {
        return fetchConfigs(MCP_DEFAULT_PAGE, mcpStore.pagination.perPage, latestSort, latestSearch)
      }
      const { filters, nameSort } = buildRequest(latestSort, latestSearch)
      return loadSafely(() => mcpStore.refreshConfigs(filters, nameSort))
    },
    [fetchConfigs]
  )

  // Repeats the failed list request with its own search, sort and page.
  const retryLoad = useCallback(() => loadSafely(() => mcpStore.retryConfigs()), [])

  // Modal handlers
  const handleAddMCPServer = useCallback(() => {
    setEditingServer(null)
    setModalMode('add')
    setShowModal(true)
  }, [])

  const handleEditServer = useCallback((server: MCPConfig) => {
    setEditingServer(server)
    setModalMode('edit')
    setShowModal(true)
  }, [])

  const handleModalClose = useCallback(() => {
    setShowModal(false)
    setEditingServer(null)
    setCloneSource(null)
    setModalMode('add')
  }, [])

  const handleModalSubmit = useCallback(
    async (data: Partial<MCPConfigRequest>) => {
      let response: MCPConfig
      let isEdit = false
      if (modalMode === 'clone' && cloneSource) {
        response = await mcpStore.cloneConfigFromForm(cloneSource.id, data)
      } else if (editingServer) {
        isEdit = true
        response = await mcpStore.updateConfig(editingServer.id, data)
      } else {
        // Type assertion: form validation ensures required fields are present for creation
        response = await mcpStore.createConfig(data as MCPConfigRequest)
      }

      const placeholderWarning = response.warnings?.find(
        (warning) => warning.code === 'placeholder_value_present'
      )
      if (placeholderWarning) {
        toaster.info(placeholderWarning.message)
      }

      handleModalClose()
      await reloadAfterMutation(!isEdit)
    },
    [editingServer, modalMode, cloneSource, handleModalClose, reloadAfterMutation]
  )

  // Delete handlers
  const handleDeleteServer = useCallback(
    async (server: MCPConfig): Promise<boolean> => {
      try {
        await mcpStore.deleteConfig(server.id)
      } catch (error) {
        toaster.error(formatDeleteError(error))
        return false
      }
      await reloadAfterMutation()
      return true
    },
    [reloadAfterMutation]
  )

  // Clone handlers
  const handleCloneMenuClick = useCallback((server: MCPConfig) => {
    setCloneSource(server)
    setModalMode('clone')
    setShowModal(true)
  }, [])

  // Details sidebar handlers
  const handleViewDetails = useCallback((server: MCPConfig) => {
    lastKnownDetailsServerRef.current = server
    setDetailsServerId(server.id)
  }, [])

  const handleCloseDetails = useCallback(() => {
    setDetailsServerId(null)
    lastKnownDetailsServerRef.current = null
  }, [])

  const handleEditFromDetails = useCallback(
    (server: MCPConfig) => {
      setDetailsServerId(null)
      lastKnownDetailsServerRef.current = null
      handleEditServer(server)
    },
    [handleEditServer]
  )

  const handleDeleteFromDetails = useCallback(
    async (server: MCPConfig) => {
      const deleted = await handleDeleteServer(server)
      if (deleted) {
        setDetailsServerId(null)
        lastKnownDetailsServerRef.current = null
      }
      return deleted
    },
    [handleDeleteServer]
  )

  return {
    // State
    showModal,
    modalMode,
    editingServer,
    cloneSource,
    activeCloneId,
    detailsServer,
    searchText,
    setSearchText,
    clearSearch,
    activeSearch,
    // Sort / pagination
    sort,
    onSort,
    handlePageChange,
    retryLoad,
    // Modal handlers
    handleAddMCPServer,
    handleEditServer,
    handleModalClose,
    handleModalSubmit,
    // Delete handlers
    handleDeleteServer,
    // Clone handlers
    handleCloneMenuClick,
    // Details handlers
    handleViewDetails,
    handleCloseDetails,
    handleEditFromDetails,
    handleDeleteFromDetails,
  }
}
