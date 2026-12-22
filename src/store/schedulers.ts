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

import { proxy } from 'valtio'

import { userSettingsStore } from '@/store/userSettings'
import { Pagination, PaginationBE } from '@/types/common'
import api, { DEFAULT_ERROR_MESSAGE } from '@/utils/api'
import { IntegrationScope, SCOPE_ALL } from '@/utils/integrationScope'
import toaster from '@/utils/toaster'

export type SchedulerResourceType = 'Assistant' | 'Workflow' | 'Datasource'
export type SchedulerStatus = 'enabled' | 'disabled'
export type SchedulerLastRunStatus = 'completed' | 'failed' | 'running' | 'never'

export interface SchedulerResource {
  id: string
  name: string
  type: SchedulerResourceType
}

export interface SchedulerProject {
  id: string
  name: string
}

export interface SchedulerSchedule {
  cron: string
  description: string
  timezone: string
  nextRunAt: string | null
}

export interface SchedulerLastRun {
  id: string
  status: SchedulerLastRunStatus
  startedAt: string
}

export interface Scheduler {
  id: string
  name: string
  resource: SchedulerResource
  project: SchedulerProject
  schedule: SchedulerSchedule
  isEnabled: boolean
  lastRun: SchedulerLastRun | null
  scope: IntegrationScope
}

export interface SchedulersQuery {
  page?: number
  pageSize?: number
  search?: string
  resourceType?: SchedulerResourceType
  projectId?: string[]
  resourceId?: string[]
  status?: SchedulerStatus
  lastRunStatus?: SchedulerLastRunStatus
  scope?: IntegrationScope
}

interface SchedulersResponse {
  items: Scheduler[]
  pagination: PaginationBE
}

export interface SchedulerFilterOptions {
  resources: SchedulerResource[]
  projects: SchedulerProject[]
}

interface SchedulerFilterOptionsResponse {
  resources: SchedulerResource[]
  projects: SchedulerProject[]
}

const DEFAULT_PAGE_SIZE = 10

const defaultPagination: Pagination = {
  page: 0,
  perPage: DEFAULT_PAGE_SIZE,
  totalPages: 0,
  totalCount: 0,
}

let fetchRequestId = 0
let filterOptionsRequestId = 0

interface SchedulersStoreType {
  schedulers: Scheduler[]
  pagination: Pagination
  loading: boolean
  filterOptions: SchedulerFilterOptions

  fetchSchedulers: (query?: SchedulersQuery) => Promise<void>
  fetchFilterOptions: (scope?: IntegrationScope) => Promise<SchedulerFilterOptions | null>
  toggleScheduler: (id: string, enabled: boolean) => Promise<void>
  deleteScheduler: (scope: IntegrationScope, id: string) => Promise<void>
  runNow: (id: string) => Promise<string>
}

export const schedulersStore = proxy<SchedulersStoreType>({
  schedulers: [],
  pagination: { ...defaultPagination },
  loading: false,
  filterOptions: { resources: [], projects: [] },

  async fetchSchedulers(query: SchedulersQuery = {}) {
    fetchRequestId += 1
    const requestId = fetchRequestId
    schedulersStore.loading = true
    try {
      const params: Record<string, string | number | string[]> = {
        page: query.page ?? 0,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
      }
      if (query.search) params.search = query.search
      if (query.resourceType) params.resourceType = query.resourceType
      if (query.projectId?.length) params.projectId = query.projectId
      if (query.resourceId?.length) params.resourceId = query.resourceId
      if (query.status) params.status = query.status
      if (query.lastRunStatus) params.lastRunStatus = query.lastRunStatus
      params.ownerType = query.scope ?? SCOPE_ALL

      const response = await api.get('v1/schedulers', { params })
      const data = (await response.json()) as SchedulersResponse
      if (requestId !== fetchRequestId) return

      schedulersStore.schedulers = data.items
      schedulersStore.pagination = {
        page: data.pagination.page,
        perPage: data.pagination.per_page,
        totalPages: data.pagination.pages,
        totalCount: data.pagination.total,
      }
    } catch {
      if (requestId === fetchRequestId) toaster.error(DEFAULT_ERROR_MESSAGE)
    } finally {
      if (requestId === fetchRequestId) schedulersStore.loading = false
    }
  },

  async fetchFilterOptions(scope?: IntegrationScope) {
    filterOptionsRequestId += 1
    const requestId = filterOptionsRequestId
    schedulersStore.filterOptions = { resources: [], projects: [] }
    try {
      const response = await api.get('v1/schedulers/filter-options', {
        params: { ownerType: scope ?? SCOPE_ALL },
      })
      const data = (await response.json()) as SchedulerFilterOptionsResponse
      if (requestId !== filterOptionsRequestId) return null
      const options = { resources: data.resources ?? [], projects: data.projects ?? [] }
      schedulersStore.filterOptions = options
      return options
    } catch {
      toaster.error(DEFAULT_ERROR_MESSAGE)
      return null
    }
  },

  async toggleScheduler(id: string, enabled: boolean) {
    try {
      const response = await api.patch(`v1/schedulers/${id}`, { isEnabled: enabled })
      const updated = (await response.json()) as Scheduler
      const idx = schedulersStore.schedulers.findIndex((s) => s.id === id)
      if (idx !== -1) {
        const existing = schedulersStore.schedulers[idx]
        schedulersStore.schedulers[idx] = {
          ...existing,
          ...updated,
          scope: updated.scope ?? existing.scope,
        }
      }
    } catch {
      toaster.error(DEFAULT_ERROR_MESSAGE)
    }
  },

  async deleteScheduler(scope: IntegrationScope, id: string) {
    try {
      await api.delete(
        `v1/settings/${scope === IntegrationScope.PROJECT ? 'project' : 'user'}/${id}`
      )
      if (scope !== IntegrationScope.PROJECT) userSettingsStore.resetIsSettingsIndexed()
      schedulersStore.schedulers = schedulersStore.schedulers.filter((s) => s.id !== id)
    } catch (err) {
      toaster.error(DEFAULT_ERROR_MESSAGE)
      throw err
    }
  },

  // No catch: api already toasts the server error; callers handle the rejection.
  async runNow(id: string) {
    const response = await api.post(`v1/schedulers/${id}/run`)
    return ((await response.json()) as { id: string }).id
  },
})
