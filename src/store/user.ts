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

import { FEATURE_FLAGS } from '@/constants'
import type { AnalyticsQueryParams } from '@/types/analytics'
import { BudgetAssignment } from '@/types/entity/budget'
import type { HostedScope } from '@/types/entity/hostedApplication'
import { ProjectRole, ProjectRoleBE } from '@/types/entity/project'
import {
  GetUsersResponse,
  User,
  UserCreatePayload,
  UserData,
  UserExportField,
  UserListItem,
  UserType,
  UserUpdatePayload,
} from '@/types/entity/user'
import api from '@/utils/api'
import { isFeatureEnabled } from '@/utils/featureFlags'
import { matchesProjectSearch } from '@/utils/projectDisplayName'
import toaster from '@/utils/toaster'
import { formatUserOptions } from '@/utils/user'

api.redirectHandler = () => {
  userStore.isSessionExpired = true
}

export interface ProjectOption {
  name: string
  display_name?: string | null
}

interface UserStoreType {
  isSessionExpired: boolean
  isLoadingUser: boolean
  user: User | null
  userData: UserData | null

  isSSOUser: () => boolean
  loadUser: () => Promise<void>
  getUserData: () => Promise<void>
  loadIndexUsers: () => Promise<User[]>
  loadAssistantsUsers: (params?: { scope?: string }) => Promise<User[]>
  loadSkillsUsers: () => Promise<User[]>
  loadHostedApplicationsUsers: (scope: HostedScope) => Promise<User[]>
  getAnalyticsUsers: (
    filters?: AnalyticsQueryParams,
    signal?: AbortSignal
  ) => Promise<Array<{ label: string; value: string }>>
  loadWorkflowsUsers: (params?: { scope?: string }) => Promise<User[]>
  loadProjectSettingsUsers: () => Promise<User[]>
  searchUsers: (query: string, perPage?: number) => Promise<UserListItem[]>
  assignUserToProject: (projectName: string, userId: string, role: string) => Promise<void>
  updateUserProjectRole: (projectName: string, userId: string, role: string) => Promise<void>
  unassignUserFromProject: (projectName: string, userId: string) => Promise<void>
  getCurrentUser: () => Promise<User>
  getProjects: (query?: string, adminOnly?: boolean) => Promise<ProjectOption[]>
  getDefaultProject: () => Promise<string | null>
  getAdminProjects: (search?: string) => Promise<ProjectOption[]>
  getUserProjects: (adminOnly?: boolean, query?: string) => ProjectOption[]
  addProject: (projectName: string) => any
  isUserVisibleProject: (projectName?: string) => boolean
  getUsers: (params?: {
    page?: number
    perPage?: number
    filters?: {
      projects?: string[]
      budgets?: string[]
      search?: string
      user_type?: UserType | null
      platform_role?: ProjectRoleBE | 'auditor' | null
      is_auditor?: boolean | null
      is_active?: boolean | null
    }
  }) => Promise<GetUsersResponse>
  /** `silent` skips the failure toast; the error is rethrown either way */
  getUserById: (userId: string, options?: { silent?: boolean }) => Promise<UserListItem>
  createUser: (payload: UserCreatePayload) => Promise<UserListItem>
  deactivateUser: (userId: string) => Promise<{ message: string }>
  reactivateUser: (userId: string) => Promise<UserListItem>
  updateUser: (userId: string, data: UserUpdatePayload) => Promise<void>
  getUserBudgets: (userId: string) => Promise<BudgetAssignment[]>
  updateUserBudgets: (userId: string, assignments: BudgetAssignment[]) => Promise<void>
  addUserProjectAccess: (
    userId: string,
    projectName: string,
    isProjectAdmin: boolean
  ) => Promise<void>
  updateUserProjectAccess: (
    userId: string,
    projectName: string,
    isProjectAdmin: boolean
  ) => Promise<void>
  removeUserProjectAccess: (userId: string, projectName: string) => Promise<void>
  setDefaultProject: (userId: string, projectName: string) => Promise<void>
  bulkUpdateUsers: (userIds: string[], updates: { role: 'user' | 'admin' }) => Promise<void>
  bulkUpdateUsersProjectRole: (
    userIds: string[],
    projectName: string,
    role: string
  ) => Promise<void>
  bulkAssignToProject: (
    userIds: string[],
    projectName: string,
    role: string,
    setAsDefault?: boolean
  ) => Promise<void>
  bulkUnassignFromProject: (userIds: string[], projectName: string) => Promise<void>
  bulkSetBudgets: (userIds: string[], assignments: BudgetAssignment[]) => Promise<void>
  resetUserBudget: (userId: string, categories?: string[], silent?: boolean) => Promise<void>
  bulkResetBudgets: (userIds: string[], categories?: string[]) => Promise<void>
  exportUsersCsv: (userIds: string[], fields: UserExportField[], fileName: string) => Promise<void>
}

// In-flight GET v1/user; getProjects() awaits it so early callers see the real user record
let userLoadPromise: Promise<void> | null = null

export const userStore = proxy<UserStoreType>({
  isSessionExpired: false,
  isLoadingUser: false,
  user: null,
  userData: null,

  isSSOUser() {
    return !!this.user?.applications?.some((app) => {
      return app === this.user?.username || app === this.user?.name || app === this.user?.userId
    })
  },

  loadUser() {
    userStore.isLoadingUser = true
    userLoadPromise = api
      .get('v1/user')
      .then((response) => response.json())
      .then((apiUser: any) => {
        userStore.user = {
          userId: apiUser.user_id,
          email: apiUser.email,
          name: apiUser.name,
          username: apiUser.username,
          isAdmin: apiUser.is_admin,
          isMaintainer: apiUser.is_maintainer ?? false,
          isAuditor: apiUser.is_auditor ?? false,
          isAuthenticated: true,
          user_type: apiUser.user_type,
          applications: apiUser.applications || [],
          applicationsAdmin: apiUser.applications_admin || [],
          projects: apiUser.projects || [],
          picture: apiUser.picture,
        }
      })
      .then(userStore.getUserData)
      .finally(() => {
        userStore.isLoadingUser = false
      })
    return userLoadPromise
  },

  getUserData() {
    return api
      .get('v1/user/data')
      .then((res) => res.json())
      .then((data) => {
        userStore.userData = data
      })
  },

  getCurrentUser() {
    return api
      .get('v1/user')
      .then((response) => response.json())
      .then((apiUser: any) => {
        userStore.user = {
          userId: apiUser.user_id,
          email: apiUser.email,
          name: apiUser.name,
          username: apiUser.username,
          isAdmin: apiUser.is_admin,
          isMaintainer: apiUser.is_maintainer ?? false,
          isAuditor: apiUser.is_auditor ?? false,
          isAuthenticated: true,
          user_type: apiUser.user_type,
          applications: apiUser.applications || [],
          applicationsAdmin: apiUser.applications_admin || [],
          projects: apiUser.projects || [],
          picture: apiUser.picture,
        }
        return userStore.user
      })
      .catch(() => {
        toaster.error('Failed to fetch current user')
        return { name: '' }
      })
  },

  loadAssistantsUsers(params = {}) {
    const scope = params.scope || ''
    const queryParams = scope ? `?scope=${scope}` : ''

    return api
      .get(`v1/assistants/users${queryParams}`)
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => {
        toaster.error('Failed to fetch Assistant users')
        return []
      })
  },

  loadSkillsUsers() {
    return api
      .get('v1/skills/users')
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => {
        toaster.error('Failed to fetch Skill users')
        return []
      })
  },

  loadHostedApplicationsUsers(scope) {
    return api
      .get('v1/hosted-applications/users', { params: { scope } })
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')))
      .catch(() => {
        toaster.error('Failed to fetch Application users')
        return []
      })
  },

  getAnalyticsUsers(filters?: AnalyticsQueryParams, signal?: AbortSignal) {
    return api
      .get('v1/analytics/users', {
        params: filters,
        queryParamArrayHandling: 'compact',
        skipErrorHandling: true,
        signal,
      })
      .then((response) => response.json())
      .then((data) => {
        const users = data.data.users.sort((a, b) => a.name.localeCompare(b.name))
        return formatUserOptions(users)
      })
  },

  loadWorkflowsUsers(params = {}) {
    const scope = (params as { scope?: string }).scope || ''
    const queryParams = scope ? `?scope=${scope}` : ''

    return api
      .get(`v1/workflows/users${queryParams}`)
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => {
        toaster.error('Failed to fetch Workflow users')
        return []
      })
  },

  loadProjectSettingsUsers() {
    return api
      .get('v1/settings/project/users')
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => {
        toaster.error('Failed to fetch Project Settings users')
        return []
      })
  },

  async searchUsers(query: string, perPage = 10) {
    const params = new URLSearchParams()
    params.append('search', query)
    params.append('per_page', String(perPage))
    params.append('filters', JSON.stringify({ is_active: true }))

    return api
      .get(`v1/admin/users?${params.toString()}`, { skipErrorHandling: true })
      .then((response) => response.json())
      .then((data: GetUsersResponse) => {
        const users = data?.data ?? []
        return users.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
      })
      .catch((error) => {
        console.error('Failed to search users:', error)
        throw error
      })
  },

  async assignUserToProject(projectName: string, userId: string, role: string) {
    const isProjectAdmin = role === ProjectRole.ADMINISTRATOR

    return api
      .post(
        `v1/projects/${encodeURIComponent(projectName)}/assignment`,
        {
          user_id: userId,
          is_project_admin: isProjectAdmin,
        },
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .catch((error) => {
        console.error('Failed to assign user to project:', error)
        throw error
      })
  },

  async updateUserProjectRole(projectName: string, userId: string, role: string) {
    const isProjectAdmin = role === ProjectRole.ADMINISTRATOR

    return api
      .put(
        `v1/projects/${encodeURIComponent(projectName)}/assignment/${encodeURIComponent(userId)}`,
        {
          is_project_admin: isProjectAdmin,
        },
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .catch((error) => {
        console.error('Failed to update user project role:', error)
        throw error
      })
  },

  async unassignUserFromProject(projectName: string, userId: string) {
    return api
      .delete(
        `v1/projects/${encodeURIComponent(projectName)}/assignment/${encodeURIComponent(userId)}`,
        undefined,
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .catch((error) => {
        console.error('Failed to unassign user from project:', error)
        throw error
      })
  },

  loadIndexUsers() {
    return api
      .get('v1/index/users')
      .then((response) => response.json())
      .then((data) => data.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => {
        toaster.error('Failed to fetch Data Source users')
      })
  },

  async getProjects(query = '', adminOnly = false) {
    if (!userStore.user && userLoadPromise) {
      await userLoadPromise.catch(() => {})
    }

    if (userStore.user?.isAdmin || (userStore.user?.isAuditor && !adminOnly)) {
      return userStore.getAdminProjects(query)
    }

    return userStore.getUserProjects(adminOnly, query)
  },

  getAdminProjects(search = '') {
    const showAllProjects = isFeatureEnabled(FEATURE_FLAGS.SHOW_ALL_PROJECTS)
    const limit = 5
    const limitQuery = showAllProjects ? '' : `limit=${limit}`
    const searchQuery = search ? `search=${search}` : ''
    const queryParams = [searchQuery, limitQuery].filter(Boolean).join('&')
    const userProjects = userStore.getUserProjects()

    if (!showAllProjects && search.length < 3) {
      return Promise.resolve(userProjects)
    }

    return api
      .get(`v1/admin/applications${queryParams ? `?${queryParams}` : ''}`)
      .then((response) => response.json())
      .then((data: { applications: { name: string; displayName?: string | null }[] }) => {
        const userProjectNames = new Set(userProjects.map((p) => p.name))
        const adminProjects = data.applications
          .filter((app) => !userProjectNames.has(app.name))
          .map((app) => ({ name: app.name, display_name: app.displayName }))
        return [...userProjects, ...adminProjects]
      })
      .catch((_err) => {
        console.error('Failed to retrieve admin projects')
        return userProjects
      })
  },

  getUserProjects(adminOnly = false, query = '') {
    const projects = userStore.user?.projects ?? []
    const filtered = adminOnly
      ? projects.filter((p) => userStore.user?.applicationsAdmin?.includes(p.name))
      : projects
    const searched = query ? filtered.filter((p) => matchesProjectSearch(p, query)) : filtered
    return searched
      .map((p) => ({ name: p.name, display_name: p.display_name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  },

  async getDefaultProject() {
    const projects = await userStore.getProjects()
    if (projects.length) {
      return projects[0].name
    }
    return null
  },

  addProject(projectName) {
    return api
      .post('v1/admin/application', { name: projectName })
      .then((response) => response.json())
      .then((data) => {
        toaster.info('Project ' + projectName + ' created successfully!')
        return data
      })
      .catch((_err) => {
        toaster.error('Failed to create project ' + projectName)
      })
  },

  isUserVisibleProject(projectName?: string) {
    return !!userStore.user?.isAdmin || userStore.user?.applications?.includes(projectName)
  },

  getUsers(params = {}) {
    const { page, perPage, filters = {} } = params

    const queryParams = new URLSearchParams()
    // Only add page and perPage if explicitly provided
    if (page !== undefined) {
      queryParams.append('page', String(page))
    }
    if (perPage !== undefined) {
      queryParams.append('per_page', String(perPage))
    }
    if (filters.search) {
      queryParams.append('search', filters.search)
    }

    const filtersJson: Record<string, unknown> = {}
    if (filters.projects?.length) filtersJson.projects = filters.projects
    if (filters.budgets?.length) filtersJson.budgets = filters.budgets
    if (filters.user_type != null) filtersJson.user_type = filters.user_type
    if (filters.is_auditor != null) {
      filtersJson.is_auditor = filters.is_auditor
    } else if (filters.platform_role === 'auditor') {
      filtersJson.is_auditor = true
    } else if (filters.platform_role != null) {
      filtersJson.platform_role = filters.platform_role
    }
    if (filters.is_active != null) filtersJson.is_active = filters.is_active
    if (Object.keys(filtersJson).length > 0) {
      queryParams.append('filters', JSON.stringify(filtersJson))
    }

    return api
      .get(`v1/admin/users?${queryParams.toString()}`, { skipErrorHandling: true })
      .then((response) => response.json())
      .then((data: GetUsersResponse) => data)
      .catch((error) => {
        console.error('Failed to fetch users:', error)
        toaster.error('Failed to fetch users')
        throw error
      })
  },

  getUserById(userId, { silent = false } = {}) {
    return api
      .get(`v1/admin/users/${userId}`, { skipErrorHandling: true })
      .then((response) => response.json())
      .then((data) => data)
      .catch((error) => {
        console.error('Failed to fetch user:', error)
        if (!silent) toaster.error('Failed to fetch user')
        throw error
      })
  },

  createUser(payload) {
    return api
      .post('v1/admin/users', payload, { skipErrorHandling: true })
      .then((response) => response.json())
      .then((data) => {
        toaster.info('User created successfully')
        return data
      })
      .catch((error) => {
        toaster.error(error?.parsedError?.message || 'Failed to create user')
        throw error
      })
  },

  deactivateUser(userId) {
    return api
      .delete(`v1/admin/users/${userId}`, undefined, { skipErrorHandling: true })
      .then((response) => response.json())
  },

  reactivateUser(userId) {
    return api
      .post(`v1/admin/users/${userId}/reactivate`, undefined, { skipErrorHandling: true })
      .then((response) => response.json())
  },

  updateUser(userId, data) {
    return api
      .put(`v1/admin/users/${userId}`, data, { skipErrorHandling: true })
      .then((response) => response.json())
      .then(() => {
        toaster.info('User updated successfully')
      })
      .catch((error) => {
        console.error('Failed to update user:', error)
        toaster.error('Failed to update user')
        throw error
      })
  },

  getUserBudgets(userId) {
    return api
      .get(`v1/admin/users/${userId}/budgets`, { skipErrorHandling: true })
      .then((r) => r.json())
      .then((data) => data ?? [])
      .catch((error) => {
        console.error('Failed to fetch user budgets:', error)
        throw error
      })
  },

  updateUserBudgets(userId, assignments) {
    const assignmentsMap = Object.fromEntries(assignments.map((a) => [a.category, a.budget_id]))
    return api
      .put(
        `v1/admin/users/${userId}/budgets`,
        { assignments: assignmentsMap },
        { skipErrorHandling: true }
      )
      .then((r) => (r.status === 204 ? undefined : r.json()))
      .then(() => {
        toaster.info('User budgets updated successfully')
      })
      .catch((error) => {
        console.error('Failed to update user budgets:', error)
        toaster.error('Failed to update user budgets')
        throw error
      })
  },

  addUserProjectAccess(userId, projectName, isProjectAdmin) {
    return api
      .post(
        `v1/admin/users/${userId}/projects`,
        { project_name: projectName, is_project_admin: isProjectAdmin },
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .then(() => {
        toaster.info('Project access added successfully')
      })
      .catch((error) => {
        toaster.error('Failed to add project access')
        throw error
      })
  },

  updateUserProjectAccess(userId, projectName, isProjectAdmin) {
    return api
      .put(
        `v1/admin/users/${userId}/projects/${encodeURIComponent(projectName)}`,
        { is_project_admin: isProjectAdmin },
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .then(() => {
        toaster.info('Project access updated successfully')
      })
      .catch((error) => {
        toaster.error('Failed to update project access')
        throw error
      })
  },

  removeUserProjectAccess(userId, projectName) {
    return api
      .delete(`v1/admin/users/${userId}/projects/${encodeURIComponent(projectName)}`, undefined, {
        skipErrorHandling: true,
      })
      .then((response) => response.json())
      .then(() => {
        toaster.info('Project access removed successfully')
      })
      .catch((error) => {
        toaster.error('Failed to remove project access')
        throw error
      })
  },

  setDefaultProject(userId, projectName) {
    return api
      .put(
        `v1/admin/users/${userId}/projects/${encodeURIComponent(projectName)}/default`,
        undefined,
        {
          skipErrorHandling: true,
        }
      )
      .then((response) => response.json())
      .then(() => {
        toaster.info('Default project set successfully')
      })
      .catch((error) => {
        toaster.error(error?.parsedError?.message || 'Failed to set default project')
        throw error
      })
  },

  async bulkUpdateUsers(userIds, updates) {
    const isAdmin = updates.role === 'admin'

    try {
      const response = await api.post(
        'v1/users/bulk/update',
        { userIds, isAdmin },
        { skipErrorHandling: true }
      )
      await response.json()
      toaster.info(`Updated ${userIds.length} user(s) successfully`)
    } catch (error) {
      toaster.error('Failed to update users')
      throw error
    }
  },

  async bulkUpdateUsersProjectRole(userIds, projectName, role) {
    const isProjectAdmin = role === ProjectRole.ADMINISTRATOR

    try {
      const users = userIds.map((userId) => ({
        user_id: userId,
        is_project_admin: isProjectAdmin,
      }))

      const response = await api.post(
        `v1/projects/${encodeURIComponent(projectName)}/assignments`,
        { users },
        { skipErrorHandling: true }
      )
      await response.json()
      toaster.info(`Updated role for ${userIds.length} user(s) successfully`)
    } catch (error: any) {
      toaster.error(error?.parsedError?.message || 'Failed to update user roles')
      throw error
    }
  },

  async bulkAssignToProject(userIds, projectName, role, setAsDefault = false) {
    const isProjectAdmin = role === ProjectRole.ADMINISTRATOR

    try {
      const users = userIds.map((userId) => ({
        user_id: userId,
        is_project_admin: isProjectAdmin,
      }))

      const response = await api.post(
        `v1/projects/${encodeURIComponent(projectName)}/assignments`,
        // Send the flag only when set; omit the key entirely otherwise
        { users, ...(setAsDefault && { set_as_default: true }) },
        { skipErrorHandling: true }
      )
      await response.json()
      toaster.info(
        setAsDefault
          ? `Assigned ${userIds.length} user(s) to project and set as default`
          : `Assigned ${userIds.length} user(s) to project successfully`
      )
    } catch (error: any) {
      const details = error?.parsedError?.details
      // A raw Error's .message is a JS/network failure reason, not a backend message
      const rawMessage = !(error instanceof Error) ? error?.message : undefined
      toaster.error(
        typeof details === 'string'
          ? details
          : error?.parsedError?.message || rawMessage || 'Failed to assign users to project'
      )
      throw error
    }
  },

  async bulkUnassignFromProject(userIds, projectName) {
    const queryParams = userIds.map((id) => `user_id=${encodeURIComponent(id)}`).join('&')
    const response = await api.delete(
      `v1/projects/${encodeURIComponent(projectName)}/assignments?${queryParams}`,
      undefined
    )
    await response.json()
    toaster.info(`Unassigned ${userIds.length} user(s) from project successfully`)
  },

  async bulkSetBudgets(userIds, assignments) {
    const assignmentsMap = Object.fromEntries(assignments.map((a) => [a.category, a.budget_id]))
    try {
      const response = await api.put(
        'v1/admin/users/budgets/bulk',
        { user_ids: userIds, assignments: assignmentsMap },
        { skipErrorHandling: true }
      )
      if (response.status !== 204) await response.json()
      toaster.info(`Updated budgets for ${userIds.length} user(s) successfully`)
    } catch (error: any) {
      toaster.error(error?.parsedError?.message || 'Failed to update budgets for users')
      throw error
    }
  },

  // No toast: the export dialog renders the error itself
  async exportUsersCsv(userIds, fields, fileName) {
    await api.downloadPost('v1/admin/users/export', { user_ids: userIds, fields }, fileName)
  },

  async resetUserBudget(userId, categories, silent = false) {
    const body = categories?.length ? { categories } : {}
    try {
      const response = await api.post(
        `v1/admin/users/${encodeURIComponent(userId)}/budgets/reset`,
        body,
        { skipErrorHandling: true }
      )
      if (response.status !== 204) await response.json()
      if (!silent) toaster.info('Budget usage reset successfully.')
    } catch (error) {
      if (!silent) toaster.error('Failed to reset budget')
      throw error
    }
  },

  async bulkResetBudgets(userIds, categories) {
    const body = categories?.length ? { categories } : {}
    try {
      const results = await Promise.allSettled(
        userIds.map((id) =>
          api.post(`v1/admin/users/${encodeURIComponent(id)}/budgets/reset`, body, {
            skipErrorHandling: true,
          })
        )
      )
      const succeeded = results.filter((result) => result.status === 'fulfilled').length
      const failed = userIds.length - succeeded
      if (!failed) {
        toaster.info(`Budget usage reset for ${userIds.length} users.`)
      } else if (succeeded) {
        toaster.info(
          `Budget usage reset for ${succeeded} of ${userIds.length} users. ${failed} failed.`
        )
      } else {
        // Nothing succeeded: throw so the caller does not treat this as a completed reset
        // (e.g. clearing selection or refreshing as if the data actually changed).
        throw new Error(`Failed to reset budget usage for ${userIds.length} users.`)
      }
    } catch (error) {
      toaster.error(`Failed to reset budget usage for ${userIds.length} users.`)
      throw error
    }
  },
})
