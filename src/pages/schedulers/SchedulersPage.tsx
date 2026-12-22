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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import PlusIcon from '@/assets/icons/plus.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import PageLayout from '@/components/Layouts/Layout'
import { renderScopeCell } from '@/components/ScopeBadge'
import Sidebar from '@/components/Sidebar'
import Table from '@/components/Table'
import { DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { useTableFilters } from '@/hooks/useTableFilters'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Scheduler, SchedulersQuery, schedulersStore } from '@/store/schedulers'
import { userStore } from '@/store/user'
import { User } from '@/types/entity/user'
import { ColumnDefinition } from '@/types/table'
import { FILTER_ENTITY } from '@/utils/filters'
import { IntegrationScope, parseScopeFilter, scopeFilterParam } from '@/utils/integrationScope'
import { canManageSchedulerRow } from '@/utils/schedulerPermissions'
import toaster from '@/utils/toaster'
import { canUseProjectScope } from '@/utils/user'
import SchedulerFilters, { SchedulerFilterValues } from './SchedulerFilters'
import SchedulerRowActions from './SchedulerRowActions'
import SchedulerRunNowModal from './SchedulerRunNowModal'
import {
  renderLastRun,
  renderLastRunStatus,
  renderNextRun,
  renderResource,
  renderSchedulerProject,
  renderSchedulerSchedule,
  renderStatus,
} from './schedulerCellRenderers'

const SchedulersPage = () => {
  const router = useVueRouter()
  const { schedulers, pagination, loading, filterOptions } = useSnapshot(schedulersStore)
  const { user: currentUser } = useSnapshot(userStore)

  const [schedulerToDelete, setSchedulerToDelete] = useState<Scheduler | null>(null)
  const [schedulerToRun, setSchedulerToRun] = useState<Scheduler | null>(null)

  const {
    pagination: tablePage,
    filters: storedFilters,
    applyFilters,
    onPaginationUpdate,
  } = useTableFilters({
    filterKey: FILTER_ENTITY.SCHEDULERS,
    initialPagination: { page: 0, perPage: 10 },
  })
  const { page, perPage } = tablePage

  // Only project-capable people see the Scope control; a member's value is always User.
  const scopeVisible = canUseProjectScope(currentUser)
  const scope = parseScopeFilter(storedFilters.scope, scopeVisible)

  const filters = useMemo<SchedulerFilterValues>(
    () => ({
      search: (storedFilters.search as string) || undefined,
      resourceType:
        (storedFilters.resourceType as SchedulerFilterValues['resourceType']) || undefined,
      projectId: (storedFilters.projectId as string[] | undefined) ?? [],
      resourceId: (storedFilters.resourceId as string[] | undefined) ?? [],
      status: (storedFilters.status as SchedulerFilterValues['status']) || undefined,
      lastRunStatus:
        (storedFilters.lastRunStatus as SchedulerFilterValues['lastRunStatus']) || undefined,
      scope,
    }),
    [storedFilters, scope]
  )

  const query = useMemo<SchedulersQuery>(
    () => ({
      page,
      pageSize: perPage,
      search: filters.search,
      resourceType: filters.resourceType || undefined,
      projectId: filters.projectId,
      resourceId: filters.resourceId,
      status: filters.status || undefined,
      lastRunStatus: filters.lastRunStatus || undefined,
      scope: scopeFilterParam(scope),
    }),
    [page, perPage, filters, scope]
  )

  const storedFiltersRef = useRef(storedFilters)
  storedFiltersRef.current = storedFilters

  const prevScopeRef = useRef(scope)

  useEffect(() => {
    const scopeChanged = prevScopeRef.current !== scope
    prevScopeRef.current = scope

    schedulersStore.fetchFilterOptions(scopeFilterParam(scope)).then((options) => {
      // Filters restored on mount (e.g. after editing a scheduler) are kept as the user left them.
      if (!options || !scopeChanged) return
      const { current } = storedFiltersRef
      const { projects, resources } = options
      const projectNames = new Set(projects.map((p) => p.name))
      const resourceIds = new Set(resources.map((r) => r.id))
      const projectId = ((current.projectId as string[] | undefined) ?? []).filter((v) =>
        projectNames.has(v)
      )
      const resourceId = ((current.resourceId as string[] | undefined) ?? []).filter((v) =>
        resourceIds.has(v)
      )
      if (
        projectId.length !== ((current.projectId as string[] | undefined) ?? []).length ||
        resourceId.length !== ((current.resourceId as string[] | undefined) ?? []).length
      ) {
        applyFilters({ ...current, projectId, resourceId })
      }
    })
  }, [scope])

  useEffect(() => {
    schedulersStore.fetchSchedulers(query)
  }, [query])

  const handleApplyFilters = useCallback(
    (values: SchedulerFilterValues) => {
      const { scope: nextScope, ...rest } = values
      applyFilters({
        ...rest,
        scope: nextScope ? scopeFilterParam(nextScope) : undefined,
      })
    },
    [applyFilters]
  )

  const handlePaginationChange = onPaginationUpdate

  const createScheduler = useCallback(
    () =>
      router.push({
        path: '/schedulers/new',
        query: {
          scope:
            scope === IntegrationScope.PROJECT ? IntegrationScope.PROJECT : IntegrationScope.USER,
        },
      }),
    [router, scope]
  )

  const closeRunNow = useCallback(() => setSchedulerToRun(null), [])

  const handleDeleteConfirm = useCallback(async () => {
    if (!schedulerToDelete) return
    const { id, scope } = schedulerToDelete
    setSchedulerToDelete(null)
    try {
      await schedulersStore.deleteScheduler(scope, id)
      toaster.info('Scheduler deleted successfully')
    } catch {
      toaster.error('Failed to delete scheduler')
    }
  }, [schedulerToDelete])

  const renderActions = useCallback(
    (item: Scheduler) => (
      <SchedulerRowActions
        item={item}
        canManage={canManageSchedulerRow(item, currentUser as User | null)}
        onRun={setSchedulerToRun}
        onDelete={setSchedulerToDelete}
      />
    ),
    [currentUser]
  )

  const renderName = useCallback(
    (item: Scheduler) => (
      <button
        className="text-left text-link hover:underline font-medium"
        onClick={() => router.push(`/schedulers/${item.id}/runs`)}
      >
        {item.name}
      </button>
    ),
    [router]
  )

  const renderScope = useCallback((item: Scheduler) => renderScopeCell(item.scope), [])

  const columnDefinitions: ColumnDefinition[] = useMemo(
    () => [
      { label: 'Name', key: 'name', type: 'custom', shrink: true, semiBold: true },
      { label: 'Resource', key: 'resource', type: 'custom', shrink: true },
      { label: 'Project', key: 'project', type: 'custom' },
      { label: 'Scope', key: 'scope', type: 'custom' },
      { label: 'Schedule', key: 'schedule', type: 'custom' },
      { label: 'Last run', key: 'lastRun', type: 'custom' },
      { label: 'Last Run Status', key: 'lastRunStatus', type: 'custom' },
      { label: 'Next run', key: 'nextRun', type: 'custom' },
      { label: 'Status', key: 'status', type: 'custom' },
      { label: 'Actions', key: 'actions', type: 'custom' },
    ],
    []
  )

  const customRenderColumns = useMemo(
    () => ({
      name: renderName,
      resource: renderResource,
      project: renderSchedulerProject,
      scope: renderScope,
      schedule: renderSchedulerSchedule,
      lastRun: renderLastRun,
      lastRunStatus: renderLastRunStatus,
      nextRun: renderNextRun,
      status: renderStatus,
      actions: renderActions,
    }),
    [renderName, renderScope, renderActions]
  )

  const tablePagination = useMemo(
    () => ({
      page,
      perPage,
      totalPages: pagination.totalPages,
      totalCount: pagination.totalCount,
    }),
    [page, perPage, pagination]
  )

  return (
    <div className="flex h-full">
      <Sidebar title="Schedulers" description="View and manage your scheduled automation runs">
        <SchedulerFilters
          filterOptions={filterOptions}
          values={filters}
          onApply={handleApplyFilters}
          scopeVisible={scopeVisible}
        />
      </Sidebar>
      <PageLayout
        rightContent={
          <div className="flex items-center text-white">
            <Button size="medium" onClick={createScheduler}>
              <PlusIcon /> Create
            </Button>
          </div>
        }
      >
        <Table<Scheduler>
          items={schedulers}
          loading={loading}
          columnDefinitions={columnDefinitions}
          customRenderColumns={customRenderColumns}
          pagination={tablePagination}
          onPaginationChange={handlePaginationChange}
          perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        />
      </PageLayout>
      <ConfirmationModal
        header="Confirm Delete"
        message="Are you sure you want to delete this scheduler?"
        visible={schedulerToDelete !== null}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setSchedulerToDelete(null)}
      />
      <SchedulerRunNowModal scheduler={schedulerToRun} onClose={closeRunNow} />
    </div>
  )
}

export default SchedulersPage
