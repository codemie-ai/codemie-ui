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
import { proxySet } from 'valtio/utils'

import { mapLlmModel, mapLlmRouter } from '@/store/appInfo'
import { CohortAttribute, CohortFilters } from '@/types/entity/cohort'
import { ModelOption } from '@/types/entity/configuration'
import api from '@/utils/api'
import { cohortErrorMessage } from '@/utils/cohortErrorMessage'
import { routerToModelOption } from '@/utils/routerToModelOption'
import toaster from '@/utils/toaster'

export type CohortStatus = 'Creating' | 'Ready' | 'Failed'

export interface EnrichmentUser {
  email: string
  /** Platform display name; the members endpoint does not send it. */
  name?: string | null
  first_name: string | null
  last_name: string | null
  country: string | null
  job_title: string | null
  primary_skill: string | null
  job_title_group: string | null
  /** Sent for the user list of an edited cohort: the user is a member of it. */
  in_cohort?: boolean
}

export interface Cohort {
  id: string
  name: string
  type: 'custom' | 'predefined'
  attributes: Partial<Record<CohortAttribute, string | null>>
  member_count: number | null
  models: string[] | null
  /** Stored like `models`; null when no models are assigned. */
  default_model?: string | null
  /** Custom cohorts only; null for a predefined cohort. */
  status: CohortStatus | null
  failure_reason: string | null
  /** The members' distinct values of each attribute that reads "Mixed". */
  mixed_values?: Partial<Record<CohortAttribute, string[]>>
}

export interface OrphanedAssignment {
  id: string
  attribute: CohortAttribute
  value: string
  models: string[]
  default_model?: string | null
}

export interface CohortModelOption extends ModelOption {
  /** The backend's forbidden_for_web; unlike `cliOnly`, also set for image models. */
  forbiddenForWeb?: boolean
}

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  per_page: number
}

export interface CohortCreateResponse {
  id: string
  name: string
  status: CohortStatus
  failure_reason: string | null
  member_count: number | null
}

export type CohortCreateBody = {
  name: string
  filters: CohortFilters
  exceptions: string[]
  chosen_ids: string[]
}

/** Changes to a custom cohort; `name` only when it changed. */
export type CohortUpdateBody = Omit<CohortCreateBody, 'name'> & { name?: string }

type QueryParams = Record<string, string | number | string[] | undefined>

const BASE_URL = 'v1/admin'
const COHORT_ENDPOINTS = {
  cohorts: `${BASE_URL}/cohorts`,
  cohort: (id: string) => `${BASE_URL}/cohorts/${encodeURIComponent(id)}`,
  members: (id: string) => `${BASE_URL}/cohorts/${encodeURIComponent(id)}/members`,
  models: (id: string) => `${BASE_URL}/cohorts/${encodeURIComponent(id)}/models`,
  enrichmentUsers: `${BASE_URL}/enrichment-users`,
  enrichmentValues: `${BASE_URL}/enrichment-values`,
  catalog: 'v1/llm_models',
}
const LOAD_OPTIONS = { skipErrorHandling: true }

const errorMessage = (error: unknown): string => cohortErrorMessage(error, 'Request failed')

// Only the newest load of each kind may write state; filters can fire overlapping requests.
const sequences = { list: 0, users: 0, members: 0, catalog: 0, detail: 0 }

/** The cohort the details tabs show; `id` keys it so one cohort's state never shows on another. */
export interface CohortDetail {
  id: string | null
  cohort: Cohort | null
  loading: boolean
  error: string | null
}

// Shows a newer state of the open cohort and drops a load still in flight, which may be older.
const setDetailCohort = (cohort: Cohort) => {
  sequences.detail += 1
  cohortsStore.detail = { id: cohort.id, cohort, loading: false, error: null }
}

// A saved or cleared assignment shows on the open details tabs without a reload.
const setDetailModels = (id: string, models: string[] | null, defaultModel: string | null) => {
  const { cohort } = cohortsStore.detail
  if (cohort?.id === id) setDetailCohort({ ...cohort, models, default_model: defaultModel })
}

// Every screen that shows the cohort leaves "Creating", whichever screen's poll saw the change.
const publishSettled = (cohort: Cohort) => {
  cohortsStore.list = cohortsStore.list.map((row) => (row.id === cohort.id ? cohort : row))
  if (cohortsStore.detail.id === cohort.id) setDetailCohort(cohort)
  if (cohortsStore.membersLoaded?.cohortId === cohort.id) cohortsStore.membersLoaded = null
}

// The next page that shows an edited cohort loads it again instead of showing the old state first.
const forgetCohort = (id: string) => {
  if (cohortsStore.detail.id === id) {
    sequences.detail += 1
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
  }
  if (cohortsStore.membersLoaded?.cohortId === id) cohortsStore.membersLoaded = null
}

/** The CLI-only badge would mislabel image models: web chat offers them in its own picker. */
const toCatalogOption = (entry: any): CohortModelOption => {
  const option = { ...mapLlmModel(entry), forbiddenForWeb: entry.forbidden_for_web === true }
  return entry.supports_image_generation ? { ...option, cliOnly: false } : option
}

const toRouterOption = (entry: any): CohortModelOption => ({
  ...routerToModelOption(mapLlmRouter(entry)),
  forbiddenForWeb: entry.forbidden_for_web === true,
})

type CohortsStore = {
  list: Cohort[]
  listTotal: number
  orphaned: OrphanedAssignment[]
  listLoading: boolean
  listError: string | null
  users: EnrichmentUser[]
  usersTotal: number
  /** Members of the edited cohort among `usersTotal`; 0 when no cohort is edited. */
  usersInCohortTotal: number
  usersLoading: boolean
  usersError: string | null
  members: EnrichmentUser[]
  membersTotal: number
  membersError: string | null
  /** The cohort and query that `members` answers; null until a load succeeds. */
  membersLoaded: { cohortId: string; query: string } | null
  /** Models, then routers. */
  catalog: CohortModelOption[]
  /** True until a catalog is loaded, as stored models cannot be matched to its names; not during a refresh. */
  catalogLoading: boolean
  catalogError: string | null
  detail: CohortDetail
  creatingIds: Set<string>
  loadCohorts: (params: QueryParams) => Promise<void>
  loadEnrichmentUsers: (params: QueryParams) => Promise<void>
  loadMembers: (id: string, params: QueryParams) => Promise<void>
  getEnrichmentValues: (attribute: CohortAttribute, q: string) => Promise<string[]>
  getCohort: (id: string) => Promise<Cohort>
  loadCohortDetail: (id: string) => Promise<void>
  settleCohort: (cohort: Cohort) => boolean
  createCohort: (body: CohortCreateBody) => Promise<CohortCreateResponse>
  updateCohort: (id: string, body: CohortUpdateBody) => Promise<void>
  deleteCohort: (cohort: Pick<Cohort, 'id' | 'name'>) => Promise<void>
  clearOrphanedAssignment: (id: string) => Promise<void>
  setCohortModels: (id: string, models: string[], defaultModel: string) => Promise<void>
  clearCohortModels: (id: string) => Promise<void>
  loadModelCatalog: () => Promise<void>
}

export const cohortsStore = proxy<CohortsStore>({
  list: [],
  listTotal: 0,
  orphaned: [],
  listLoading: true,
  listError: null,
  users: [],
  usersTotal: 0,
  usersInCohortTotal: 0,
  usersLoading: true,
  usersError: null,
  members: [],
  membersTotal: 0,
  membersError: null,
  membersLoaded: null,
  catalog: [],
  catalogLoading: true,
  catalogError: null,
  detail: { id: null, cohort: null, loading: false, error: null },
  creatingIds: proxySet<string>(),

  async loadCohorts(params) {
    sequences.list += 1
    const seq = sequences.list
    cohortsStore.listLoading = true
    cohortsStore.listError = null
    try {
      const response = await api.get(COHORT_ENDPOINTS.cohorts, { params, ...LOAD_OPTIONS })
      const data = await response.json()
      if (seq !== sequences.list) return
      cohortsStore.list = data.items
      cohortsStore.listTotal = data.total
      cohortsStore.orphaned = data.orphaned ?? []
      data.items.forEach((cohort: Cohort) => {
        if (cohort.status === 'Creating') cohortsStore.creatingIds.add(cohort.id)
      })
    } catch (error) {
      if (seq !== sequences.list) return
      cohortsStore.listError = errorMessage(error)
    } finally {
      if (seq === sequences.list) cohortsStore.listLoading = false
    }
  },

  async loadEnrichmentUsers(params) {
    sequences.users += 1
    const seq = sequences.users
    cohortsStore.usersLoading = true
    cohortsStore.usersError = null
    try {
      const response = await api.get(COHORT_ENDPOINTS.enrichmentUsers, { params, ...LOAD_OPTIONS })
      const data: Paged<EnrichmentUser> & { in_cohort_total?: number } = await response.json()
      if (seq !== sequences.users) return
      cohortsStore.users = data.items
      cohortsStore.usersTotal = data.total
      cohortsStore.usersInCohortTotal = data.in_cohort_total ?? 0
    } catch (error) {
      if (seq !== sequences.users) return
      cohortsStore.usersError = errorMessage(error)
    } finally {
      if (seq === sequences.users) cohortsStore.usersLoading = false
    }
  },

  async loadMembers(id, params) {
    sequences.members += 1
    const seq = sequences.members
    cohortsStore.membersError = null
    try {
      const response = await api.get(COHORT_ENDPOINTS.members(id), {
        params,
        ...LOAD_OPTIONS,
      })
      const data: Paged<EnrichmentUser> = await response.json()
      if (seq !== sequences.members) return
      cohortsStore.members = data.items
      cohortsStore.membersTotal = data.total
      cohortsStore.membersLoaded = { cohortId: id, query: JSON.stringify(params) }
    } catch (error) {
      if (seq !== sequences.members) return
      cohortsStore.membersError = errorMessage(error)
    }
  },

  async getEnrichmentValues(attribute, q) {
    const response = await api.get(COHORT_ENDPOINTS.enrichmentValues, {
      params: { attribute, q },
      ...LOAD_OPTIONS,
    })
    const data = await response.json()
    return Array.isArray(data?.values) ? data.values : []
  },

  async getCohort(id) {
    const response = await api.get(COHORT_ENDPOINTS.cohort(id), LOAD_OPTIONS)
    return response.json()
  },

  async loadCohortDetail(id) {
    sequences.detail += 1
    const seq = sequences.detail
    if (cohortsStore.detail.id === id) {
      cohortsStore.detail.loading = true
      cohortsStore.detail.error = null
    } else {
      cohortsStore.detail = { id, cohort: null, loading: true, error: null }
    }
    try {
      const cohort = await cohortsStore.getCohort(id)
      if (seq !== sequences.detail) return
      cohortsStore.detail.cohort = cohort
      // A Creating cohort reached directly (deep link, back navigation) is watched like a listed one.
      if (cohort.status === 'Creating') cohortsStore.creatingIds.add(cohort.id)
    } catch (error) {
      if (seq === sequences.detail) {
        cohortsStore.detail.error = cohortErrorMessage(error, 'Please try again.')
      }
    } finally {
      if (seq === sequences.detail) cohortsStore.detail.loading = false
    }
  },

  // The shared creatingIds set is the single source of truth: the id is removed before the toast,
  // so two watchers or a remount announce a transition once. False when it was already announced.
  settleCohort(cohort) {
    if (!cohortsStore.creatingIds.delete(cohort.id)) return false
    publishSettled(cohort)
    if (cohort.status === 'Ready') {
      toaster.success(`Cohort "${cohort.name}" is ready`)
    } else {
      toaster.error(
        `Cohort "${cohort.name}" could not be created${
          cohort.failure_reason ? `: ${cohort.failure_reason}` : ''
        }`
      )
    }
    return true
  },

  async createCohort(body) {
    const response = await api.post(COHORT_ENDPOINTS.cohorts, body, { skipErrorHandling: true })
    const created: CohortCreateResponse = await response.json()
    cohortsStore.creatingIds.add(created.id)
    toaster.info(`Cohort ${created.name} is being created`)
    return created
  },

  async updateCohort(id, body) {
    const response = await api.patch(COHORT_ENDPOINTS.cohort(id), body, { skipErrorHandling: true })
    const updated: CohortCreateResponse = await response.json()
    forgetCohort(id)
    toaster.success(`Cohort "${updated.name}" was updated`)
  },

  async deleteCohort({ id, name }) {
    try {
      await api.delete(COHORT_ENDPOINTS.cohort(id), { skipErrorHandling: true })
    } catch (error) {
      toaster.error(cohortErrorMessage(error, 'Failed to delete'))
      throw error
    }
    toaster.info(`Cohort ${name} deleted successfully`)
  },

  async clearOrphanedAssignment(id) {
    try {
      await cohortsStore.clearCohortModels(id)
    } catch (error) {
      toaster.error(cohortErrorMessage(error, 'Failed to clear'))
      throw error
    }
  },

  async setCohortModels(id, models, defaultModel) {
    const response = await api.put(
      COHORT_ENDPOINTS.models(id),
      { models, default_model: defaultModel },
      { skipErrorHandling: true }
    )
    // The backend drops saved models that have left the catalog, so its list is the one to show.
    const saved: { models: string[]; default_model: string } = await response.json()
    setDetailModels(id, saved.models, saved.default_model)
  },

  async clearCohortModels(id) {
    await api.delete(COHORT_ENDPOINTS.models(id), {
      skipErrorHandling: true,
    })
    setDetailModels(id, null, null)
  },

  async loadModelCatalog() {
    sequences.catalog += 1
    const seq = sequences.catalog
    cohortsStore.catalogLoading = !cohortsStore.catalog.length
    cohortsStore.catalogError = null
    try {
      const response = await api.get(COHORT_ENDPOINTS.catalog, {
        // The allowlist also applies to LLM proxy clients, so CLI-only models are offered too.
        // The admin's own cohorts must not narrow what they can assign to others.
        params: { include_all: true, apply_cohort_limit: false },
        ...LOAD_OPTIONS,
      })
      const data = await response.json()
      if (seq !== sequences.catalog) return
      cohortsStore.catalog = [
        ...data.filter((model: any) => !model.is_router).map(toCatalogOption),
        ...data.filter((model: any) => model.is_router).map(toRouterOption),
      ]
    } catch (error) {
      if (seq === sequences.catalog) cohortsStore.catalogError = errorMessage(error)
    } finally {
      if (seq === sequences.catalog) cohortsStore.catalogLoading = false
    }
  },
})
