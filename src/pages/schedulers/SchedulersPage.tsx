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

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import PlusIcon from '@/assets/icons/plus.svg?react'
import ConfirmationModal from '@/components/ConfirmationModal'
import DropdownButton from '@/components/DropdownButton/DropdownButton'
import PageLayout from '@/components/Layouts/Layout'
import SelectButton from '@/components/SelectButton/SelectButton'
import Sidebar from '@/components/Sidebar'
import Table from '@/components/Table'
import { DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { IntegrationOption } from '@/constants/integration'
import { useSearchParams } from '@/hooks/useSearchParams'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Scheduler, SchedulersQuery, schedulersStore } from '@/store/schedulers'
import { userStore } from '@/store/user'
import { ColumnDefinition } from '@/types/table'
import toaster from '@/utils/toaster'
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

  const [searchParams, setSearchParams, clearParams] = useSearchParams()
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(10)
  const [schedulerToDelete, setSchedulerToDelete] = useState<Scheduler | null>(null)
  const [schedulerToRun, setSchedulerToRun] = useState<Scheduler | null>(null)

  const schedulerOptions = useMemo(() => {
    const hasProjectPermission = currentUser?.applicationsAdmin?.length || currentUser?.isAdmin
    return [IntegrationOption.USER, IntegrationOption.PROJECT].filter(
      (opt) => opt !== IntegrationOption.PROJECT || hasProjectPermission
    )
  }, [currentUser])
  const [schedulerType, setSchedulerType] = useState(IntegrationOption.USER)

  const filters = useMemo<SchedulerFilterValues>(
    () => ({
      search: searchParams.get('search') || undefined,
      resourceType:
        (searchParams.get('resourceType') as SchedulerFilterValues['resourceType']) || undefined,
      projectId: searchParams.getAll('projectId').filter(Boolean),
      resourceId: searchParams.getAll('resourceId').filter(Boolean),
      status: (searchParams.get('status') as SchedulerFilterValues['status']) || undefined,
      lastRunStatus:
        (searchParams.get('lastRunStatus') as SchedulerFilterValues['lastRunStatus']) || undefined,
    }),
    [searchParams]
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
      ownerType: schedulerType,
    }),
    [page, perPage, filters, schedulerType]
  )

  useEffect(() => {
    schedulersStore.fetchFilterOptions()
  }, [])

  useEffect(() => {
    schedulersStore.fetchSchedulers(query)
  }, [query])

  const handleApplyFilters = useCallback(
    (values: SchedulerFilterValues) => {
      setPage(0)
      const next = new URLSearchParams()
      if (values.search) next.set('search', values.search)
      if (values.resourceType) next.set('resourceType', values.resourceType)
      values.projectId?.forEach((v) => next.append('projectId', v))
      values.resourceId?.forEach((v) => next.append('resourceId', v))
      if (values.status) next.set('status', values.status)
      if (values.lastRunStatus) next.set('lastRunStatus', values.lastRunStatus)
      setSearchParams(next)
    },
    [setSearchParams]
  )

  const handlePaginationChange = useCallback((p: number, pp?: number) => {
    setPage(p)
    if (pp !== undefined) setPerPage(pp)
  }, [])

  const handleChangeSchedulerType = (type: IntegrationOption) => {
    clearParams()
    setPage(0)
    setSchedulerType(type)
  }

  const createActionOptions = useMemo(() => {
    const hasProjectPermission = currentUser?.applicationsAdmin?.length || currentUser?.isAdmin
    return [
      {
        label: 'Create User Scheduler',
        onClick: () => router.push({ path: '/schedulers/user/new' }),
      },
      ...(hasProjectPermission
        ? [
            {
              label: 'Create Project Scheduler',
              onClick: () => router.push({ path: '/schedulers/project/new' }),
            },
          ]
        : []),
    ]
  }, [currentUser, router])

  const closeRunNow = useCallback(() => setSchedulerToRun(null), [])

  const handleDeleteConfirm = useCallback(async () => {
    if (!schedulerToDelete) return
    const { id } = schedulerToDelete
    setSchedulerToDelete(null)
    try {
      await schedulersStore.deleteScheduler(id)
      toaster.info('Scheduler deleted successfully')
    } catch {
      toaster.error('Failed to delete scheduler')
    }
  }, [schedulerToDelete])

  const renderActions = useCallback(
    (item: Scheduler) => (
      <SchedulerRowActions
        item={item}
        schedulerType={schedulerType}
        onRun={setSchedulerToRun}
        onDelete={setSchedulerToDelete}
      />
    ),
    [schedulerType]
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

  const columnDefinitions: ColumnDefinition[] = useMemo(
    () => [
      { label: 'Name', key: 'name', type: 'custom', shrink: true, semiBold: true },
      { label: 'Resource', key: 'resource', type: 'custom', shrink: true },
      { label: 'Project', key: 'project', type: 'custom' },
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
      schedule: renderSchedulerSchedule,
      lastRun: renderLastRun,
      lastRunStatus: renderLastRunStatus,
      nextRun: renderNextRun,
      status: renderStatus,
      actions: renderActions,
    }),
    [renderName, renderActions]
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
        />
      </Sidebar>
      <PageLayout
        rightContent={
          <div className="flex items-center text-white">
            {schedulerOptions.length > 0 && (
              <>
                <SelectButton
                  caption="Scheduler Type:"
                  value={schedulerType}
                  options={schedulerOptions}
                  onChange={handleChangeSchedulerType}
                />
                <div className="border-l border-border-primary h-[21px] mx-5" />
              </>
            )}
            <DropdownButton
              label="Create"
              size="medium"
              iconLeft={<PlusIcon />}
              items={createActionOptions}
            />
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
