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

import omit from 'lodash/omit'
import { classNames as cn } from 'primereact/utils'
import React, { useCallback, useEffect, useState, useRef } from 'react'
import { useSnapshot } from 'valtio'

import PlusIcon from '@/assets/icons/plus.svg?react'
import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout'
import Pagination from '@/components/Pagination'
import Sidebar from '@/components/Sidebar'
import { AssistantTab, ButtonSize } from '@/constants'
import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { NEW_ASSISTANT, NEW_CODEMINION, NEW_REMOTE_ASSISTANT } from '@/constants/routes'
import { useMcpFilterValidation } from '@/hooks/useMcpFilterValidation'
import { useSidebarOffsetClass } from '@/hooks/useSidebarOffsetClass'
import { useVueRouter, useVueRoute } from '@/hooks/useVueRouter'
import AssistantsList from '@/pages/assistants/components/AssistantList'
import AssistantFilters from '@/pages/assistants/components/AssistantList/AssistantFilters'
import AssistantsNavigation from '@/pages/assistants/components/AssistantsNavigation'
import ExportAssistantPopup from '@/pages/assistants/components/ExportAssistantPopup'
import { useAssistantFilters } from '@/pages/assistants/hooks/useAssistantFilters'
import { useAssistantsList } from '@/pages/assistants/hooks/useAssistantsList'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'
import { Assistant } from '@/types/entity/assistant'
import { checkEmptyFilters } from '@/utils/filters'
import { isConfigItemEnabled } from '@/utils/settings'
import toaster from '@/utils/toaster'

interface AssistantsListPageProps {
  tab: AssistantTab
}

const DEFAULT_TEMPLATES_PER_PAGE = 12

const AssistantsListPage = ({ tab }: AssistantsListPageProps) => {
  const router = useVueRouter()
  const route = useVueRoute()
  const scopeByTab = {
    [AssistantTab.ALL]: ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER,
    [AssistantTab.MARKETPLACE]: ASSISTANT_INDEX_SCOPES.MARKETPLACE,
    [AssistantTab.TEMPLATES]: ASSISTANT_INDEX_SCOPES.TEMPLATES,
    [AssistantTab.FAVORITES]: ASSISTANT_INDEX_SCOPES.FAVORITES,
  }
  const appInfo = useSnapshot(appInfoStore)
  const currentTabId = tab || AssistantTab.ALL
  const activeScope = scopeByTab[currentTabId] || ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER
  const isTemplate = currentTabId === AssistantTab.TEMPLATES
  const isFavorites = currentTabId === AssistantTab.FAVORITES
  const { filters, handleFilterChange } = useAssistantFilters({ scope: activeScope })

  // CR-001: derive active-filter state so AssistantsList can gate announcements.
  // Sorting is left out: sort_order always holds a default, so the filters would never be empty.
  const hasActiveFilter = !checkEmptyFilters(omit(filters, ['sort_by', 'sort_order']))

  // CR-005: searchTrigger forces a reload even when the filter JSON is unchanged
  // (same term applied twice) so the search version increments and AssistantsList re-announces.
  const [searchTrigger, setSearchTrigger] = useState(0)

  const handleFilterChangeWithTrigger = useCallback(
    (newFilters: Record<string, unknown>) => {
      setSearchTrigger((t) => t + 1)
      handleFilterChange(newFilters)
    },
    [handleFilterChange]
  )
  const { invalidMcpMessage: emptyStateMessage } = useMcpFilterValidation(
    filters.mcp_config_ids,
    isFavorites
  )

  const [showExportPopup, setShowExportPopup] = useState(false)
  const [selectedAssistant, setSelectedAssistant] = useState<Assistant | null>(null)

  const { loadAssistantsList, currentPage, perPage, totalPages, assistants, loading, loadVersion } =
    useAssistantsList({
      scope: activeScope,
      filterValues: filters,
    })

  const { assistantTemplatesPagination: templatesPagination, assistantTemplatesLoading } =
    useSnapshot(assistantsStore)

  const isInitialMountRef = useRef(true)

  // Templates load through the store rather than useAssistantsList, so they need their own
  // counter for AssistantsList to announce on. Only the latest request bumps it: an aborted
  // one resolves too.
  const [templatesVersion, setTemplatesVersion] = useState(0)
  const templatesRequestRef = useRef(0)

  const handleCreateAssistant = React.useCallback(async () => {
    router.push({ name: NEW_ASSISTANT })
  }, [router])

  const handleCreateRemoteAssistant = React.useCallback(async () => {
    router.push({ name: NEW_REMOTE_ASSISTANT })
  }, [router])

  const handleCreateCodeMinion = React.useCallback(async () => {
    router.push({ name: NEW_CODEMINION })
  }, [router])

  const isRemoteAssistantEnabled = isConfigItemEnabled(appInfo.configs, 'remoteAssistant')
  const isCodeMinionEnabled = isConfigItemEnabled(appInfo.configs, FEATURE_FLAGS.CODEMINIONS)

  const headerActions = React.useMemo(
    () => (
      <div
        className={cn('flex gap-3', {
          // On phones both actions share one row in equal columns, with the shorter labels below.
          'max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:gap-2': isRemoteAssistantEnabled,
        })}
      >
        <Button
          type="primary"
          onClick={handleCreateAssistant}
          size={ButtonSize.MEDIUM}
          aria-label="Create Assistant"
        >
          <PlusIcon />
          <span>
            <span className={cn({ 'max-sm:hidden': isRemoteAssistantEnabled })}>Create </span>
            {'Assistant'}
          </span>
        </Button>
        {isRemoteAssistantEnabled && (
          <Button
            type="primary"
            size={ButtonSize.MEDIUM}
            onClick={handleCreateRemoteAssistant}
            aria-label="Create Remote Assistant"
          >
            <PlusIcon />
            <span>
              <span className="max-sm:hidden">Create </span>
              {'Remote'}
              <span className="max-sm:hidden"> Assistant</span>
            </span>
          </Button>
        )}
        {isCodeMinionEnabled && (
          <Button
            type="secondary"
            size={ButtonSize.MEDIUM}
            onClick={handleCreateCodeMinion}
            aria-label="Create CodeMinion"
          >
            <PlusIcon />
            <span>
              <span className="max-sm:hidden">Create </span>
              {'CodeMinion'}
            </span>
          </Button>
        )}
      </div>
    ),
    [
      handleCreateAssistant,
      handleCreateRemoteAssistant,
      handleCreateCodeMinion,
      isRemoteAssistantEnabled,
      isCodeMinionEnabled,
    ]
  )

  const reloadAssistants = () => {
    loadAssistantsList({ page: currentPage }, false)
  }

  const handlePageChange = (page: number, perPage?: number) => {
    loadAssistantsList({ page, perPage }, false)
  }

  const getTemplatesPageFromURL = useCallback(() => {
    const pageFromQuery = route.query.page
    const perPageFromQuery = route.query.per_page

    let pageToLoad = 0
    if (pageFromQuery && typeof pageFromQuery === 'string') {
      const parsed = parseInt(pageFromQuery, 10)
      pageToLoad = !Number.isNaN(parsed) && parsed >= 1 ? parsed - 1 : 0
    }

    let perPageToLoad = DEFAULT_TEMPLATES_PER_PAGE
    if (perPageFromQuery && typeof perPageFromQuery === 'string') {
      const parsed = parseInt(perPageFromQuery, 10)
      perPageToLoad = !Number.isNaN(parsed) && parsed > 0 ? parsed : DEFAULT_TEMPLATES_PER_PAGE
    }

    return { page: pageToLoad, perPage: perPageToLoad }
  }, [route.query.page, route.query.per_page])

  const updateTemplatesURL = useCallback(
    (backendPage: number, currentPerPage: number) => {
      const { page: _, per_page: __, ...restQuery } = router.currentRoute.value.query
      const newQuery = { ...restQuery } as Record<string, string>
      if (backendPage > 0) newQuery.page = (backendPage + 1).toString()
      if (currentPerPage !== DEFAULT_TEMPLATES_PER_PAGE)
        newQuery.per_page = currentPerPage.toString()
      router.replace({ query: newQuery })
    },
    [router]
  )

  const handleTemplatesPageChange = async (page: number, perPage?: number) => {
    const currentPerPage = perPage ?? templatesPagination.perPage
    // This request aborts any pending search, so that search must not bump templatesVersion.
    templatesRequestRef.current += 1
    try {
      await assistantsStore.loadAssistantTemplates(page, currentPerPage, filters)
      updateTemplatesURL(page, currentPerPage)
    } catch {
      toaster.error('Failed to load assistant templates')
    }
  }

  const handleExportAssistant = (assistant: Assistant) => {
    setSelectedAssistant(assistant)
    setShowExportPopup(true)
  }

  const handleHideExportPopup = () => {
    setShowExportPopup(false)
    setSelectedAssistant(null)
  }

  useEffect(() => {
    appInfoStore.fetchCustomerConfig()
  }, [])

  useEffect(() => {
    if (isTemplate) {
      const { page, perPage } = getTemplatesPageFromURL()
      templatesRequestRef.current += 1
      const requestId = templatesRequestRef.current
      assistantsStore
        .loadAssistantTemplates(page, perPage, filters)
        .then(() => {
          if (requestId === templatesRequestRef.current) setTemplatesVersion((v) => v + 1)
        })
        .catch(() => {
          toaster.error('Failed to load assistant templates')
        })
    } else {
      const isInitialLoad = isInitialMountRef.current

      if (isInitialLoad) {
        isInitialMountRef.current = false
      }

      loadAssistantsList({ page: 0 }, isInitialLoad)
    }
  }, [JSON.stringify(filters), isTemplate, searchTrigger])

  const getLoading = () => {
    if (isTemplate) return assistantTemplatesLoading
    return loading
  }
  const isLoading = getLoading()
  const paginationOffset = useSidebarOffsetClass()

  return (
    <div className="flex h-full">
      <Sidebar title="Assistants" description="Browse and chat with available AI assistants">
        <AssistantsNavigation activeTabID={currentTabId} />
        {activeScope !== ASSISTANT_INDEX_SCOPES.NONE && (
          <AssistantFilters
            key={activeScope}
            activeScope={activeScope}
            onFilterChange={handleFilterChangeWithTrigger}
            filters={filters}
          />
        )}
      </Sidebar>
      <PageLayout rightContent={headerActions}>
        <AssistantsList
          key={activeScope}
          loading={isLoading}
          isTemplate={isTemplate}
          reloadAssistants={reloadAssistants}
          exportAssistant={handleExportAssistant}
          assistants={isFavorites ? assistants : undefined}
          hasActiveFilter={hasActiveFilter}
          searchVersion={isTemplate ? templatesVersion : loadVersion}
          emptyStateMessage={emptyStateMessage}
        />
        {!!assistants.length && !isTemplate && (
          <Pagination
            className={cn(
              'z-[10] mt-6 fixed bottom-0 right-0 bg-surface-base-primary duration-150 px-6 pt-[20px] pb-[14px]',
              paginationOffset
            )}
            currentPage={currentPage}
            totalPages={totalPages}
            setPage={handlePageChange}
            perPage={perPage}
          />
        )}
        {isTemplate && (
          <Pagination
            className={cn(
              'z-[10] mt-6 fixed bottom-0 right-0 bg-surface-base-primary duration-150 px-6 pt-[20px] pb-[14px]',
              paginationOffset
            )}
            currentPage={templatesPagination.page}
            totalPages={templatesPagination.totalPages}
            setPage={handleTemplatesPageChange}
            perPage={templatesPagination.perPage}
          />
        )}
      </PageLayout>

      <ExportAssistantPopup
        visible={showExportPopup}
        onHide={handleHideExportPopup}
        assistant={selectedAssistant}
      />
    </div>
  )
}

export default AssistantsListPage
