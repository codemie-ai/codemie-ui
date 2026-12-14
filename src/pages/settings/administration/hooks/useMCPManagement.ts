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

import { MCP_DEFAULT_PAGE } from '@/constants/mcp'
import { mcpStore } from '@/store/mcp'
import { userStore } from '@/store/user'
import { MCPConfig, MCPConfigRequest, MCPFilters } from '@/types/entity/mcp'
import toaster from '@/utils/toaster'

import { useMCPManagementSearch } from './useMCPManagementSearch'
import { formatDeleteError } from '../utils/formatDeleteError'

const USAGE_SORT_CYCLE: Record<string, MCPFilters['sort_by_usage']> = {
  none: 'asc',
  asc: 'desc',
  desc: undefined,
}

// Only admins and maintainers may sort by usage; everyone else never sends the param.
const canSortByUsage = () => !!(userStore.user?.isAdmin || userStore.user?.isMaintainer)

const buildFilters = (
  sort: MCPFilters['sort_by_usage'],
  search: string | undefined
): MCPFilters => ({
  ...(sort && canSortByUsage() ? { sort_by_usage: sort } : {}),
  search,
})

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

  const [usageSort, setUsageSort] = useState<MCPFilters['sort_by_usage']>(undefined)
  // Latest sort and search, read by callbacks that can run after a newer change (e.g. a delete that
  // resolves after the search was cleared). Set where they change, and kept in step on each render.
  const latestRef = useRef<{
    usageSort: MCPFilters['sort_by_usage']
    activeSearch: string | undefined
  }>({ usageSort, activeSearch: undefined })
  latestRef.current.usageSort = usageSort

  // Single loader used by mount, pagination, search and any refresh, so the sort and search are never dropped.
  const fetchConfigs = useCallback(
    (
      page: number,
      perPage: number,
      sort: MCPFilters['sort_by_usage'],
      search: string | undefined
    ) => loadSafely(() => mcpStore.indexConfigs(buildFilters(sort, search), page, perPage)),
    []
  )

  // A search change returns to the first page, keeping the current sort.
  const onSearchApplied = useCallback(
    (search: string | undefined) => {
      latestRef.current.activeSearch = search
      // noinspection JSIgnoredPromiseFromCall
      fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, latestRef.current.usageSort, search)
    },
    [fetchConfigs, pagination.perPage]
  )
  const { searchText, activeSearch, setSearchText, clearSearch } =
    useMCPManagementSearch(onSearchApplied)
  latestRef.current.activeSearch = activeSearch

  const loadConfigs = useCallback(
    (page: number, perPage: number) => fetchConfigs(page, perPage, usageSort, activeSearch),
    [fetchConfigs, usageSort, activeSearch]
  )

  // Load configs on mount
  useEffect(() => {
    // noinspection JSIgnoredPromiseFromCall
    loadConfigs(pagination.page, pagination.perPage)
  }, [])

  // A save or delete can finish after the admin leaves the page; the refresh is skipped then, so it
  // does not overwrite the list for another consumer of the shared store.
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Assignments cycles asc -> desc -> none; Name returns to the backend's default (name) order.
  // Either way, reload from the first page.
  const handleSort = useCallback(
    (key: string) => {
      if ((key !== 'assignments' && key !== 'name') || !canSortByUsage()) return
      // Name is already the active order when no usage sort is set, so there is nothing to reload.
      if (key === 'name' && !usageSort) return
      const next = key === 'name' ? undefined : USAGE_SORT_CYCLE[usageSort ?? 'none']
      setUsageSort(next)
      latestRef.current.usageSort = next
      // noinspection JSIgnoredPromiseFromCall
      fetchConfigs(MCP_DEFAULT_PAGE, pagination.perPage, next, latestRef.current.activeSearch)
    },
    [usageSort, fetchConfigs, pagination.perPage]
  )

  // Reloads the list after a create, clone, update or delete, with the search and sort on screen when
  // it runs (not when the save or delete started). The store steps a page past the end back.
  const reloadAfterMutation = useCallback(
    () =>
      isMountedRef.current
        ? loadSafely(() =>
            mcpStore.refreshConfigs(
              buildFilters(latestRef.current.usageSort, latestRef.current.activeSearch)
            )
          )
        : Promise.resolve(),
    []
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
      if (modalMode === 'clone' && cloneSource) {
        response = await mcpStore.cloneConfigFromForm(cloneSource.id, data)
      } else if (editingServer) {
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
      await reloadAfterMutation()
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
    usageSort,
    searchText,
    setSearchText,
    clearSearch,
    activeSearch,
    // Sort / pagination
    loadConfigs,
    retryLoad,
    handleSort,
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
