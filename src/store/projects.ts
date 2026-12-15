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

import { MAX_DEFAULT_PROJECT_USERS } from '@/constants'
import { PaginatedResponse, Pagination } from '@/types/common'
import { BudgetCategory } from '@/types/entity/budget'
import { Project, ProjectRequest } from '@/types/entity/project'
import { ProjectDetail } from '@/types/entity/projectManagement'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

const projectDefaultAssignmentPath = (projectName: string) =>
  `v1/projects/${encodeURIComponent(projectName)}/assignments/default`

interface ImportUserRow {
  email: string
  role: string
  error: string | null
}

interface ImportValidationResult {
  users: ImportUserRow[]
}

interface ImportUsersResult {
  total: number
}

export interface ProjectListFilters {
  includeBudgets?: boolean
  hasAssignedBudgets?: boolean
  budgetCategory?: BudgetCategory | null
  costCenterIds?: string[]
  cliAnalyticsEnabled?: boolean
}

interface ProjectsStore {
  projects: Project[]
  selectedProject: Project | null
  pagination: Pagination
  loading: boolean
  error: string | null
  indexProjects: (
    page?: number,
    perPage?: number,
    search?: string | undefined,
    sortBy?: string | undefined,
    sortOrder?: string | undefined,
    includeSpending?: boolean,
    filters?: ProjectListFilters
  ) => Promise<Project[]>
  searchProjects: (
    search: string,
    page?: number,
    perPage?: number
  ) => Promise<PaginatedResponse<Project>>
  getProject: (
    projectName: string,
    includeSpending?: boolean,
    silent?: boolean
  ) => Promise<ProjectDetail>
  createProject: (data: ProjectRequest) => Promise<Project>
  updateProject: (id: string, data: ProjectRequest) => Promise<Project>
  transferOwnership: (projectName: string, userId: string) => Promise<Project>
  deleteProject: (id: string) => Promise<void>
  assignUserToProject: (projectName: string, userId: string, isAdmin: boolean) => Promise<void>
  updateUserProjectAssignment: (
    projectName: string,
    userId: string,
    isAdmin: boolean
  ) => Promise<void>
  removeUserFromProject: (projectName: string, userId: string) => Promise<void>
  bulkAssignUsersToProject: (
    projectName: string,
    assignments: Array<{ userId: string; isAdmin: boolean }>
  ) => Promise<void>
  bulkSetDefaultProject: (
    projectName: string,
    userIds: string[]
  ) => Promise<{ project: string; updated: number }>
  bulkRemoveUsersFromProject: (projectName: string, userIds: string[]) => Promise<void>
  validateImportUsers: (projectId: string, formData: FormData) => Promise<ImportValidationResult>
  importUsers: (projectId: string, formData: FormData) => Promise<ImportUsersResult>
  updateAllowedModels: (
    projectName: string,
    allowedModels: string[] | null,
    defaultModel?: string | null
  ) => Promise<ProjectDetail>
}

const DEFAULT_PAGE = 0
const DEFAULT_PER_PAGE = 10

interface ProjectsPageResult {
  projects: Project[]
  page: number
  perPage: number
  totalPages: number
  totalCount: number
}

const buildProjectsUrl = (
  page: number,
  perPage: number,
  search: string | undefined,
  sortBy: string | undefined,
  sortOrder: string | undefined,
  includeSpending: boolean,
  filters: ProjectListFilters
) => {
  const params: Record<string, string | number | boolean> = { page, per_page: perPage }
  if (search) params.search = search
  if (sortBy) {
    params.sort_by = sortBy
    if (sortOrder) params.sort_order = sortOrder
  }
  if (includeSpending) params.include_spending = true
  if (filters.includeBudgets) params.include_budgets = true
  if (filters.hasAssignedBudgets) params.has_assigned_budgets = true
  if (filters.budgetCategory) params.budget_category = filters.budgetCategory
  if (filters.cliAnalyticsEnabled) params.cli_analytics_enabled = true

  const queryParams = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined) {
      queryParams.append(key, String(value))
    }
  })
  filters.costCenterIds?.forEach((id) => queryParams.append('cost_center_ids', id))
  const queryString = queryParams.toString()
  return queryString ? `v1/projects?${queryString}` : 'v1/projects'
}

const fetchProjectsPage = async (...args: Parameters<typeof buildProjectsUrl>) => {
  const [page, perPage] = args
  const response = await api.get(buildProjectsUrl(...args))
  const responseData = await response.json()

  const projects: Project[] = (responseData.data || []).map((project: any) => ({
    ...project,
    id: project.name, // Use name as ID since backend doesn't provide id field
  }))
  const pagination = responseData.pagination || {}
  const responsePerPage = pagination.per_page ?? perPage
  return {
    projects,
    page: pagination.page ?? page,
    perPage: responsePerPage,
    totalPages: Math.ceil((pagination.total ?? 0) / responsePerPage),
    totalCount: pagination.total ?? 0,
  } as ProjectsPageResult
}

// A change can leave the requested page past the last one that still has results.
const clampToLastPage = (page: number, totalPages: number) =>
  page > 0 && page >= totalPages ? Math.max(0, totalPages - 1) : page

// Only the newest indexProjects call may write list state; filters can fire overlapping requests.
let latestIndexRequestId = 0

export const projectsStore = proxy<ProjectsStore>({
  projects: [],
  selectedProject: null,
  pagination: {
    page: DEFAULT_PAGE,
    perPage: DEFAULT_PER_PAGE,
    totalPages: 0,
    totalCount: 0,
  },
  loading: false,
  error: null,

  async indexProjects(
    page = DEFAULT_PAGE,
    perPage = DEFAULT_PER_PAGE,
    search: string | undefined = undefined,
    sortBy: string | undefined = undefined,
    sortOrder: string | undefined = undefined,
    includeSpending = false,
    filters: ProjectListFilters = {}
  ) {
    latestIndexRequestId += 1
    const requestId = latestIndexRequestId
    this.loading = true
    this.error = null

    try {
      const fetchPage = (pageToFetch: number) =>
        fetchProjectsPage(pageToFetch, perPage, search, sortBy, sortOrder, includeSpending, filters)

      let result = await fetchPage(page)
      // A change can leave the requested page past the last one that still has results (e.g. the
      // last match of a filter was edited). Fetch the last valid page before publishing anything, so
      // rows and pagination always describe the same page and a failed fetch keeps the old list.
      const correctedPage = clampToLastPage(result.page, result.totalPages)
      if (correctedPage !== result.page && requestId === latestIndexRequestId) {
        result = await fetchPage(correctedPage)
      }

      if (requestId !== latestIndexRequestId) return result.projects
      this.projects = result.projects
      this.pagination = {
        page: result.page,
        perPage: result.perPage,
        totalPages: result.totalPages,
        totalCount: result.totalCount,
      }

      return result.projects
    } catch (error: any) {
      if (requestId !== latestIndexRequestId) throw error
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to load projects: ${contextualError}`
      console.error('Projects Store Error (indexProjects):', error)
      throw error
    } finally {
      if (requestId === latestIndexRequestId) this.loading = false
    }
  },

  // `silent` suppresses the error toast for best-effort lookups; the backend answers 404 to non-members.
  async getProject(projectName: string, includeSpending = false, silent = false) {
    this.loading = true
    this.error = null

    try {
      const url = includeSpending
        ? `v1/projects/${encodeURIComponent(projectName)}?include_spending=true`
        : `v1/projects/${encodeURIComponent(projectName)}`
      const response = await api.get(url, { skipErrorHandling: silent })
      const data = await response.json()

      const project = {
        ...data,
        id: data.name, // Use name as ID since backend doesn't provide id field
      }

      this.selectedProject = project
      return project
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to load project: ${contextualError}`
      console.error('Projects Store Error (getProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async searchProjects(search: string, page = DEFAULT_PAGE, perPage = DEFAULT_PER_PAGE) {
    try {
      const response = await api.get('v1/projects', {
        params: {
          search,
          page,
          per_page: perPage,
        },
        skipErrorHandling: true,
      })
      const responseData = await response.json()

      return {
        data: (responseData.data || []).map((project: any) => ({
          ...project,
          id: project.name,
        })),
        pagination: responseData.pagination,
      }
    } catch (error: any) {
      console.error('Projects Store Error (searchProjects):', error)
      throw error
    }
  },

  async createProject(data: ProjectRequest) {
    this.loading = true
    this.error = null

    try {
      const response = await api.post(
        'v1/projects',
        {
          ...data,
          cost_center_id: data.cost_center_id ?? undefined,
          // Edit-only setting: create must never send it.
          cli_analytics_enabled: undefined,
        },
        { skipErrorHandling: true }
      )
      const result = await response.json()

      const project = {
        ...result,
        id: result.name,
      }

      this.projects.unshift(project)
      this.pagination.totalCount += 1

      return project
    } catch (error: any) {
      console.error('Projects Store Error (createProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async updateProject(id: string, data: ProjectRequest) {
    this.loading = true
    this.error = null

    try {
      const response = await api.patch(
        `v1/projects/${encodeURIComponent(id)}`,
        {
          name: data.name,
          display_name: data.clear_display_name ? undefined : data.display_name,
          clear_display_name: data.clear_display_name || undefined,
          description: data.clear_description ? undefined : data.description,
          clear_description: data.clear_description || undefined,
          cost_center_id: data.clear_cost_center ? undefined : data.cost_center_id,
          clear_cost_center: data.clear_cost_center || undefined,
          enforce_member_spend_limits: data.enforce_member_spend_limits,
          cli_analytics_enabled: data.cli_analytics_enabled,
          chargeback_enabled: data.chargeback_enabled,
          chargeback_attribution: data.chargeback_attribution,
        },
        {
          skipErrorHandling: true,
        }
      )
      const result = await response.json()

      const project = {
        ...result,
        id: result.name,
      }

      const index = this.projects.findIndex((p) => p.id === id)
      if (index !== -1) {
        this.projects[index] = project
      }

      return project
    } catch (error: any) {
      console.error('Projects Store Error (updateProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async transferOwnership(projectName: string, userId: string) {
    this.loading = true
    this.error = null

    try {
      const response = await api.put(`v1/projects/${encodeURIComponent(projectName)}/ownership`, {
        user_id: userId,
      })
      const result = await response.json()

      if (!result?.name) {
        throw new Error('Ownership transfer response is missing the project name')
      }

      const project = {
        ...result,
        id: result.name,
      }

      const index = this.projects.findIndex((p) => p.id === projectName)
      if (index !== -1) {
        this.projects[index] = { ...this.projects[index], created_by: result.created_by }
      }

      return project
    } catch (error: any) {
      console.error('Projects Store Error (transferOwnership):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async deleteProject(id: string) {
    this.loading = true
    this.error = null

    try {
      await api.delete(`v1/projects/${id}`)

      this.projects = this.projects.filter((p) => p.id !== id)
      this.pagination.totalCount -= 1
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to delete project: ${contextualError}`
      console.error('Projects Store Error (deleteProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async assignUserToProject(projectName: string, userId: string, isAdmin: boolean) {
    this.loading = true
    this.error = null

    try {
      const response = await api.post(`v1/projects/${encodeURIComponent(projectName)}/assignment`, {
        user_id: userId,
        is_admin: isAdmin,
      })
      await response.json()
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to assign user to project: ${contextualError}`
      console.error('Projects Store Error (assignUserToProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async updateUserProjectAssignment(projectName: string, userId: string, isAdmin: boolean) {
    this.loading = true
    this.error = null

    try {
      const response = await api.put(
        `v1/projects/${encodeURIComponent(projectName)}/assignment/${encodeURIComponent(userId)}`,
        {
          is_admin: isAdmin,
        }
      )
      await response.json()
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to update user assignment: ${contextualError}`
      console.error('Projects Store Error (updateUserProjectAssignment):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async removeUserFromProject(projectName: string, userId: string) {
    this.loading = true
    this.error = null

    try {
      await api.delete(
        `v1/projects/${encodeURIComponent(projectName)}/assignment/${encodeURIComponent(userId)}`
      )
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to remove user from project: ${contextualError}`
      console.error('Projects Store Error (removeUserFromProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async bulkAssignUsersToProject(
    projectName: string,
    assignments: Array<{ userId: string; isAdmin: boolean }>
  ) {
    this.loading = true
    this.error = null

    try {
      const response = await api.post(
        `v1/projects/${encodeURIComponent(projectName)}/assignments`,
        {
          assignments: assignments.map((a) => ({
            user_id: a.userId,
            is_admin: a.isAdmin,
          })),
        }
      )
      await response.json()
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to bulk assign users: ${contextualError}`
      console.error('Projects Store Error (bulkAssignUsersToProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  // Toasts the outcome here and rethrows, so callers only react to the rejection.
  async bulkSetDefaultProject(projectName: string, userIds: string[]) {
    this.loading = true
    this.error = null

    try {
      if (userIds.length > MAX_DEFAULT_PROJECT_USERS) {
        throw new Error(
          `You can set the default project for at most ${MAX_DEFAULT_PROJECT_USERS} users at a time`
        )
      }
      const response = await api.post(
        projectDefaultAssignmentPath(projectName),
        { user_ids: userIds },
        { skipErrorHandling: true }
      )
      const result = (await response.json()) as { project: string; updated: number }
      toaster.success(`Default project set for ${result.updated} user(s)`)
      return result
    } catch (error: any) {
      const message =
        error?.parsedError?.message ?? error?.message ?? 'Failed to set default project'
      this.error = message
      console.error('Projects Store Error (bulkSetDefaultProject):', error)
      toaster.error(message)
      throw error
    } finally {
      this.loading = false
    }
  },

  async validateImportUsers(projectId: string, formData: FormData) {
    try {
      const response = await api.postMultipart(
        `v1/projects/${projectId}/import-users/validate`,
        formData
      )
      return await response.json()
    } catch (error: any) {
      console.error('Projects Store Error (validateImportUsers):', error)
      throw error
    }
  },

  async importUsers(projectId: string, formData: FormData) {
    try {
      const response = await api.postMultipart(`v1/projects/${projectId}/import-users`, formData)
      return await response.json()
    } catch (error: any) {
      console.error('Projects Store Error (importUsers):', error)
      throw error
    }
  },

  async bulkRemoveUsersFromProject(projectName: string, userIds: string[]) {
    this.loading = true
    this.error = null

    try {
      await api.delete(`v1/projects/${encodeURIComponent(projectName)}/assignments`, {
        user_ids: userIds,
      })
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to bulk remove users: ${contextualError}`
      console.error('Projects Store Error (bulkRemoveUsersFromProject):', error)
      throw error
    } finally {
      this.loading = false
    }
  },

  async updateAllowedModels(
    projectName: string,
    allowedModels: string[] | null,
    defaultModel?: string | null
  ) {
    this.loading = true
    this.error = null

    try {
      const payload: any = { allowed_models: allowedModels }
      if (defaultModel) {
        payload.default_model = defaultModel
      }

      const response = await api.patch(
        `v1/projects/${encodeURIComponent(projectName)}/allowed-models`,
        payload,
        {
          // Prevent api.handleError() from showing its own toaster.error(...)
          // (otherwise UI catch() also shows toast -> duplicates)
          skipErrorHandling: true,
        }
      )
      const result = await response.json()

      const project = {
        ...result,
        id: result.name,
      }

      const index = this.projects.findIndex((p) => p.id === project.id)
      if (index !== -1) {
        this.projects[index] = project
      }

      if (this.selectedProject?.id === project.id) {
        this.selectedProject = project
      }

      return project
    } catch (error: any) {
      const contextualError = error.response?.data?.message ?? error.message
      this.error = `Failed to update allowed models: ${contextualError}`
      console.error('Projects Store Error (updateAllowedModels):', error)
      throw error
    } finally {
      this.loading = false
    }
  },
})
