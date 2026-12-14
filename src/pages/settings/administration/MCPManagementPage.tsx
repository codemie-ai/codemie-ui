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

import { FC, useMemo, useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'

import CrossIcon from '@/assets/icons/cross.svg?react'
import PlusFilledSvg from '@/assets/icons/plus-filled.svg?react'
import SearchIcon from '@/assets/icons/search.svg?react'
import Button from '@/components/Button'
import Input from '@/components/form/Input/Input'
import Table from '@/components/Table'
import { ButtonSize } from '@/constants'
import { MCP_PAGINATION_OPTIONS } from '@/constants/mcp'
import { useMcpEnabled } from '@/hooks/useFeatureFlags'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { mcpStore } from '@/store/mcp'
import { userStore } from '@/store/user'
import { ColumnDefinition, DefinitionTypes, SortState } from '@/types/table'

import MCPServerDetails from './components/MCPServerDetails'
import MCPServerModal from './components/MCPServerModal'
import { useMCPServerTest } from './components/useMCPServerTest'
import { useMCPManagement } from './hooks/useMCPManagement'
import TableLoadErrorBanner from './marketplaceManagement/components/TableLoadErrorBanner'
import { createColumnRenderers } from './utils/columnRenderers'

const columnDefinitions: ColumnDefinition[] = [
  {
    key: 'name',
    label: 'Name',
    type: DefinitionTypes.Custom,
    sortable: true,
    headClassNames: 'w-[20%]',
  },
  {
    key: 'categories',
    label: 'Categories',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[15%]',
  },
  {
    key: 'description',
    label: 'Description',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[16%]',
  },
  {
    key: 'assignments',
    label: 'Assignments',
    type: DefinitionTypes.Custom,
    sortable: true,
    headClassNames: 'w-[24%]',
    fullWidthInCard: true,
  },
  {
    key: 'is_public',
    label: 'Visibility',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[10%]',
  },
  { key: 'is_active', label: 'Status', type: DefinitionTypes.Custom, headClassNames: 'w-[10%]' },
  { key: 'actions', label: '', type: DefinitionTypes.Custom, headClassNames: 'w-[5%]' },
]

const MCPManagementPage: FC = () => {
  const navigate = useNavigate()
  const { configs, pagination, loading, listError, testingConfigIds } = useSnapshot(mcpStore)
  const { user: currentUser } = useSnapshot(userStore)
  const [isMcpFeatureEnabled, isConfigLoaded] = useMcpEnabled()
  const { start: startTest, modal: testModal } = useMCPServerTest()
  const isTesting = useCallback((id: string) => testingConfigIds.includes(id), [testingConfigIds])

  const isAdmin = currentUser?.isAdmin ?? false
  const isMaintainer = currentUser?.isMaintainer ?? false
  const canClone = isAdmin || isMaintainer

  const canSort = isAdmin || isMaintainer
  const tableColumns = useMemo(
    () =>
      columnDefinitions.map((col) =>
        col.key === 'assignments' || col.key === 'name' ? { ...col, sortable: canSort } : col
      ),
    [canSort]
  )

  useEffect(() => {
    if (isConfigLoaded && !isMcpFeatureEnabled) {
      navigate('/settings/administration', { replace: true })
    }
  }, [isMcpFeatureEnabled, isConfigLoaded, navigate])

  const {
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
    loadConfigs,
    retryLoad,
    handleSort,
    handleAddMCPServer,
    handleEditServer,
    handleModalClose,
    handleModalSubmit,
    handleDeleteServer,
    handleCloneMenuClick,
    handleViewDetails,
    handleCloseDetails,
    handleEditFromDetails,
    handleDeleteFromDetails,
  } = useMCPManagement()

  // Name is the backend's default order, so it is the active sort until a usage sort is chosen.
  const defaultSort: SortState = { sortKey: 'name', sortOrder: 'asc' }
  const usageSortState: SortState = { sortKey: 'assignments', sortOrder: usageSort }
  let tableSort: SortState | undefined
  if (canSort) tableSort = usageSort ? usageSortState : defaultSort

  // Keyed off the applied search, the value the list was requested with, so the message matches the list on screen.
  const isSearching = activeSearch !== undefined
  // Shown only once a load has finished with zero items; a loading table gets no empty-state text (see emptyState below).
  const emptyStateMessage = isSearching ? (
    <p>No MCP servers match this search.</p>
  ) : (
    <p>No MCP servers have been added yet.</p>
  )

  // Announced to screen readers once a search finishes with no matches. Empty while loading, after a
  // failed load, when matches exist, or when no search is applied.
  const noMatchAnnouncement =
    isSearching && !loading && !listError && configs.length === 0
      ? `No MCP servers match "${activeSearch}".`
      : ''

  const handlePageChange = useCallback(
    (page: number, newPerPage?: number) => {
      // noinspection JSIgnoredPromiseFromCall
      loadConfigs(page, newPerPage ?? pagination.perPage)
    },
    [loadConfigs, pagination.perPage]
  )

  // Wrap async handlers to ensure void return type
  const handleDeleteServerWrapper = useCallback(
    (server: (typeof configs)[0]) => handleDeleteServer(server),
    [handleDeleteServer]
  )

  const customRenderColumns = useMemo(
    () =>
      createColumnRenderers({
        handleEditServer,
        handleDeleteServer: handleDeleteServerWrapper,
        handleViewDetails,
        onCloneClick: handleCloneMenuClick,
        canClone,
        activeCloneId,
        onTest: startTest,
        isTesting,
      }),
    [
      handleEditServer,
      handleDeleteServerWrapper,
      handleViewDetails,
      handleCloneMenuClick,
      canClone,
      activeCloneId,
      startTest,
      isTesting,
    ]
  )

  const renderHeaderActions = useMemo(
    () => (
      <Button onClick={handleAddMCPServer} size={ButtonSize.MEDIUM}>
        <PlusFilledSvg />
        Add MCP Server
      </Button>
    ),
    [handleAddMCPServer]
  )

  // Wait for config to load before making decisions
  if (!isConfigLoaded) {
    return null
  }

  if (!isMcpFeatureEnabled) {
    return null
  }

  const renderContent = () => {
    const clearSearchButton = searchText ? (
      <Button
        variant="tertiary"
        aria-label="Clear search"
        onClick={clearSearch}
        className="h-6 w-6 p-0"
      >
        <CrossIcon className="w-3.5 h-3.5" />
      </Button>
    ) : undefined

    return (
      <div className="flex flex-col h-full pt-6">
        <div className="w-64 max-lg:w-full">
          <Input
            label="Search"
            placeholder="Search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
            rightIcon={clearSearchButton}
            className="w-full"
          />
          <output aria-live="polite" className="sr-only">
            {noMatchAnnouncement}
          </output>
        </div>

        {/* Error state comes first: a failed load shows the banner and no rows or empty-state text. */}
        {listError && (
          <TableLoadErrorBanner
            testId="mcp-list-error"
            title="Failed to load MCP servers."
            detail={listError}
            onRetry={retryLoad}
          />
        )}

        <Table
          items={listError ? [] : configs}
          columnDefinitions={tableColumns}
          sort={tableSort}
          onSort={handleSort}
          customRenderColumns={customRenderColumns}
          loading={loading}
          pagination={{
            page: pagination.page,
            totalPages: pagination.totalPages,
            perPage: pagination.perPage,
          }}
          onPaginationChange={handlePageChange}
          perPageOptions={MCP_PAGINATION_OPTIONS}
          emptyState={loading || listError ? undefined : emptyStateMessage}
        />

        {/* Modal */}
        <MCPServerModal
          visible={showModal}
          mode={modalMode}
          server={editingServer}
          cloneSource={cloneSource}
          onHide={handleModalClose}
          onSubmit={handleModalSubmit}
        />

        {/* Details Sidebar */}
        {detailsServer && (
          <MCPServerDetails
            server={detailsServer}
            onClose={handleCloseDetails}
            onEdit={handleEditFromDetails}
            onDelete={handleDeleteFromDetails}
            onTest={startTest}
            isTesting={isTesting(detailsServer.id)}
          />
        )}

        {testModal}
      </div>
    )
  }

  return (
    <SettingsLayout
      contentTitle="MCPs catalog management"
      content={renderContent()}
      rightContent={renderHeaderActions}
    />
  )
}

export default MCPManagementPage
