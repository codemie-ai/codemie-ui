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

import { HTTP_STATUS } from '@/constants'
import {
  HOSTED_APPS_FAVORITES_KEY,
  HOSTED_APPS_FAVORITES_PATH,
  RESOURCE_KEYS,
} from '@/constants/favorites'
import {
  FavoriteItem,
  FavoritesFilters,
  ResourceType,
  UserPreferences,
} from '@/types/entity/favorites'
import api from '@/utils/api'
import { isHostedApplicationsEnabled } from '@/utils/featureFlags'
import { isHostedFavoritesAvailable } from '@/utils/hostedFavorites'
import toaster from '@/utils/toaster'
import { escapeHtml } from '@/utils/utils'

import { assistantsStore } from './assistants'
import { hostedApplicationsStore, hostedAuthenticationGeneration } from './hostedApplications'
import { preferencesStore } from './preferences'
import { skillsStore } from './skills'
import { userStore } from './user'
import { workflowsStore } from './workflows'

const EMPTY_FAVORITES: UserPreferences['favorites'] = {
  assistants: [],
  workflows: [],
  skills: [],
  [HOSTED_APPS_FAVORITES_KEY]: [],
}

// The backend replaces the whole favorites document, so every write must be built from the
// previous write's response: writes run one at a time, and never before preferences have loaded.
let writeQueue: Promise<unknown> = Promise.resolve()
const enqueueWrite = <T>(task: () => Promise<T>): Promise<T> => {
  const run = writeQueue.then(task, task)
  writeQueue = run.catch(() => undefined)
  return run
}

// A write belongs to the person who clicked and the session they clicked in: queued behind
// another write, it must not run for whoever is signed in by then.
const initiatingSession = () => ({
  userId: userStore.user!.userId,
  generation: hostedAuthenticationGeneration(),
})
const isSessionCurrent = (session: ReturnType<typeof initiatingSession>) =>
  userStore.user?.userId === session.userId &&
  hostedAuthenticationGeneration() === session.generation

const loadedFavorites = (userId: string): UserPreferences['favorites'] | null => {
  const { preferences } = preferencesStore
  // A snapshot left over from the previous account is not this person's to build a write from.
  if (!preferences || (preferences.user_id && preferences.user_id !== userId)) {
    toaster.error('Favorites are not loaded yet. Please try again in a moment.')
    return null
  }
  return preferences.favorites ?? { ...EMPTY_FAVORITES }
}

let hostedAppsRequestSequence = 0
let hostedAppsAbortController: AbortController | null = null

const buildQuery = (filters: Partial<FavoritesFilters> = {}, page = 0, perPage = 12): string => {
  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('per_page', String(perPage))
  const searchValue = filters?.search || filters?.name
  if (searchValue) params.set('search', searchValue)
  if (filters?.created_by) params.set('created_by', filters.created_by)
  if (filters?.shared !== null && filters?.shared !== undefined)
    params.set('shared', String(filters.shared))
  if (filters?.visibility) params.set('visibility', filters.visibility)
  filters?.project?.forEach((p) => params.append('project', p))
  filters?.categories?.forEach((c) => params.append('categories', c))
  return params.toString()
}

interface FavoritesPagination {
  page: number
  perPage: number
  totalPages: number
  totalCount: number
}

interface FavoritesStoreType {
  favorites: FavoriteItem[]
  assistants: FavoriteItem[]
  skills: FavoriteItem[]
  workflows: FavoriteItem[]
  hostedApps: FavoriteItem[]
  assistantsPagination: FavoritesPagination
  skillsPagination: FavoritesPagination
  workflowsPagination: FavoritesPagination
  hostedAppsPagination: FavoritesPagination
  hostedAppsLoading: boolean
  hostedAppsError: string | null
  loading: boolean
  error: string | null
  fetchFavorites: (filters?: Partial<FavoritesFilters>) => Promise<void>
  fetchFavoriteAssistants: (
    filters?: Partial<FavoritesFilters>,
    page?: number,
    perPage?: number
  ) => Promise<void>
  fetchFavoriteSkills: (
    filters?: Partial<FavoritesFilters>,
    page?: number,
    perPage?: number
  ) => Promise<void>
  fetchFavoriteWorkflows: (
    filters?: Partial<FavoritesFilters>,
    page?: number,
    perPage?: number
  ) => Promise<void>
  fetchFavoriteHostedApps: (
    filters?: Partial<FavoritesFilters>,
    page?: number,
    perPage?: number
  ) => Promise<boolean | null>
  resetHostedApps: () => void
  patchAssistantReaction: (
    assistantId: string,
    isLiked: boolean,
    isDisliked: boolean,
    result?: { like_count?: number; dislike_count?: number }
  ) => void
  patchSkillReaction: (
    skillId: string,
    isLiked: boolean,
    isDisliked: boolean,
    result?: { like_count?: number; dislike_count?: number }
  ) => void
  addFavorite: (
    resourceType: ResourceType,
    resourceId: string,
    resourceName?: string
  ) => Promise<void>
  removeFavorite: (resourceType: ResourceType, resourceId: string) => Promise<boolean>
}

export const favoritesStore = proxy<FavoritesStoreType>({
  favorites: [],
  assistants: [],
  skills: [],
  workflows: [],
  hostedApps: [],
  assistantsPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  skillsPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  workflowsPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  hostedAppsPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  hostedAppsLoading: false,
  hostedAppsError: null,
  loading: false,
  error: null,

  resetHostedApps() {
    hostedAppsRequestSequence += 1
    hostedAppsAbortController?.abort()
    hostedAppsAbortController = null
    favoritesStore.hostedApps = []
    favoritesStore.hostedAppsPagination = { page: 0, perPage: 12, totalPages: 0, totalCount: 0 }
    favoritesStore.hostedAppsLoading = false
    favoritesStore.hostedAppsError = null
  },

  patchAssistantReaction(assistantId, isLiked, isDisliked, result) {
    favoritesStore.assistants = favoritesStore.assistants.map((a) =>
      a.id === assistantId
        ? {
            ...a,
            is_liked: isLiked,
            is_disliked: isDisliked,
            unique_likes_count: result?.like_count ?? a.unique_likes_count,
            unique_dislikes_count: result?.dislike_count ?? a.unique_dislikes_count,
          }
        : a
    )
  },

  patchSkillReaction(skillId, isLiked, isDisliked, result) {
    favoritesStore.skills = favoritesStore.skills.map((s) =>
      s.id === skillId
        ? {
            ...s,
            is_liked: isLiked,
            is_disliked: isDisliked,
            unique_likes_count: result?.like_count ?? (s as any).unique_likes_count,
            unique_dislikes_count: result?.dislike_count ?? (s as any).unique_dislikes_count,
          }
        : s
    )
  },

  async fetchFavorites(filters?: Partial<FavoritesFilters>) {
    favoritesStore.loading = true
    favoritesStore.error = null
    try {
      await Promise.all([
        favoritesStore.fetchFavoriteAssistants(filters),
        favoritesStore.fetchFavoriteSkills(filters),
        favoritesStore.fetchFavoriteWorkflows(filters),
        favoritesStore.fetchFavoriteHostedApps(filters),
      ])
      favoritesStore.favorites = [
        ...favoritesStore.assistants,
        ...favoritesStore.skills,
        ...favoritesStore.workflows,
        ...favoritesStore.hostedApps,
      ]
    } catch {
      favoritesStore.error = 'Failed to load favorites'
    } finally {
      favoritesStore.loading = false
    }
  },

  async fetchFavoriteAssistants(filters?: Partial<FavoritesFilters>, page = 0, perPage = 12) {
    favoritesStore.error = null
    favoritesStore.loading = true
    try {
      const { userId } = userStore.user!
      const query = buildQuery(filters, page, perPage)
      const res = await api.get(`v1/preferences/${userId}/favorites/assistants?${query}`)
      const data = await res.json()
      favoritesStore.assistants = data.data ?? data
      favoritesStore.assistantsPagination = {
        page: data.page ?? page,
        perPage: data.per_page ?? perPage,
        totalPages: data.pages ?? 1,
        totalCount: data.total ?? 0,
      }
    } catch {
      favoritesStore.error = 'Failed to load favorites'
    } finally {
      favoritesStore.loading = false
    }
  },

  async fetchFavoriteSkills(filters?: Partial<FavoritesFilters>, page = 0, perPage = 12) {
    favoritesStore.error = null
    favoritesStore.loading = true
    try {
      const { userId } = userStore.user!
      const query = buildQuery(filters, page, perPage)
      const res = await api.get(`v1/preferences/${userId}/favorites/skills?${query}`)
      const data = await res.json()
      const skills: FavoriteItem[] = data.data ?? data
      const reactions = await skillsStore.getUserReactions()
      const reactionMap = new Map(
        reactions.map((r) => [r.resource_id || r.resourceId || r.skill_id, r.reaction])
      )
      favoritesStore.skills = skills.map((s) => ({
        ...s,
        is_liked: reactionMap.get(s.id) === 'like',
        is_disliked: reactionMap.get(s.id) === 'dislike',
      }))
      favoritesStore.skillsPagination = {
        page: data.page ?? page,
        perPage: data.per_page ?? perPage,
        totalPages: data.pages ?? 1,
        totalCount: data.total ?? 0,
      }
    } catch {
      favoritesStore.error = 'Failed to load favorites'
    } finally {
      favoritesStore.loading = false
    }
  },

  async fetchFavoriteWorkflows(filters?: Partial<FavoritesFilters>, page = 0, perPage = 12) {
    favoritesStore.error = null
    favoritesStore.loading = true
    try {
      const { userId } = userStore.user!
      const query = buildQuery(filters, page, perPage)
      const res = await api.get(`v1/preferences/${userId}/favorites/workflows?${query}`)
      const data = await res.json()
      favoritesStore.workflows = data.data ?? data
      favoritesStore.workflowsPagination = {
        page: data.page ?? page,
        perPage: data.per_page ?? perPage,
        totalPages: data.pages ?? 1,
        totalCount: data.total ?? 0,
      }
    } catch {
      favoritesStore.error = 'Failed to load favorites'
    } finally {
      favoritesStore.loading = false
    }
  },

  async fetchFavoriteHostedApps(filters?: Partial<FavoritesFilters>, page = 0, perPage = 12) {
    // Isolated from the shared `error`/`loading`: a missing capability or a failed hosted
    // request must not blank the assistants, skills and workflows lists.
    hostedAppsRequestSequence += 1
    const sequence = hostedAppsRequestSequence
    hostedAppsAbortController?.abort()
    hostedAppsAbortController = new AbortController()
    const { signal } = hostedAppsAbortController
    const session = hostedAuthenticationGeneration()
    const isCurrent = () =>
      sequence === hostedAppsRequestSequence && session === hostedAuthenticationGeneration()
    favoritesStore.hostedAppsLoading = true
    favoritesStore.hostedAppsError = null
    try {
      const userType = userStore.user?.user_type
      if (!isHostedFavoritesAvailable(isHostedApplicationsEnabled(), userType, null)) {
        favoritesStore.hostedApps = []
        favoritesStore.hostedAppsPagination = { page: 0, perPage, totalPages: 0, totalCount: 0 }
        return true
      }
      await hostedApplicationsStore.ensureCapabilities()
      if (!isCurrent()) return null
      if (!isHostedFavoritesAvailable(true, userType, hostedApplicationsStore.capabilities)) {
        favoritesStore.hostedApps = []
        favoritesStore.hostedAppsPagination = { page: 0, perPage, totalPages: 0, totalCount: 0 }
        return true
      }
      const { userId } = userStore.user!
      const query = buildQuery(filters, page, perPage)
      const res = await api.get(
        `v1/preferences/${userId}/favorites/${HOSTED_APPS_FAVORITES_PATH}?${query}`,
        { skipErrorHandling: true, signal }
      )
      const data = await res.json()
      if (!isCurrent()) return null
      favoritesStore.hostedApps = data.data ?? data
      favoritesStore.hostedAppsPagination = {
        page: data.page ?? page,
        perPage: data.per_page ?? perPage,
        totalPages: data.pages ?? 1,
        totalCount: data.total ?? 0,
      }
      return true
    } catch (error) {
      if (!isCurrent() || (error as Error)?.name === 'AbortError') {
        return null
      }
      favoritesStore.hostedApps = []
      favoritesStore.hostedAppsPagination = { page: 0, perPage, totalPages: 0, totalCount: 0 }
      // FEATURE_DISABLED (hosting off) and ACCOUNT_NOT_SUPPORTED (external account) both answer 403.
      // Re-reading the capabilities lets the tab and star follow a server-side switch-off, while a
      // 403 that is not about availability leaves them as they were.
      if ((error as Response)?.status === HTTP_STATUS.FORBIDDEN) {
        await hostedApplicationsStore.ensureCapabilities(true)
        return true
      }
      favoritesStore.hostedAppsError = 'Failed to load applications'
      return false
    } finally {
      if (isCurrent()) {
        hostedAppsAbortController = null
        favoritesStore.hostedAppsLoading = false
      }
    }
  },

  addFavorite(resourceType: ResourceType, resourceId: string, resourceName?: string) {
    const session = initiatingSession()
    return enqueueWrite(async () => {
      if (!isSessionCurrent(session)) return
      const { userId } = session
      const current = loadedFavorites(userId)
      if (!current) return
      const { prefsKey } = RESOURCE_KEYS[resourceType]
      const ids = current[prefsKey] ?? []
      const updated = {
        ...EMPTY_FAVORITES,
        ...current,
        [prefsKey]: ids.includes(resourceId) ? ids : [...ids, resourceId],
      }
      try {
        await preferencesStore.putPreferences(userId, { favorites: updated })
      } catch {
        toaster.error('Failed to add to favorites')
        return
      }
      const lookup = {
        [ResourceType.ASSISTANT]: () => assistantsStore.assistants.find((a) => a.id === resourceId),
        [ResourceType.SKILL]: () => skillsStore.skills.find((s) => s.id === resourceId),
        [ResourceType.WORKFLOW]: () => workflowsStore.workflows.find((w) => w.id === resourceId),
        [ResourceType.HOSTED_APP]: () => undefined,
      }
      const found = resourceName ? { name: resourceName } : lookup[resourceType]?.()
      toaster.success(
        `Added to favorites<br>${escapeHtml(found?.name ?? '')} has been added to your favorites`
      )
    })
  },

  removeFavorite(resourceType: ResourceType, resourceId: string) {
    const session = initiatingSession()
    return enqueueWrite(async () => {
      if (!isSessionCurrent(session)) return false
      const { userId } = session
      const current = loadedFavorites(userId)
      if (!current) return false
      const { prefsKey, storeKey } = RESOURCE_KEYS[resourceType]
      const updated = {
        ...EMPTY_FAVORITES,
        ...current,
        [prefsKey]: (current[prefsKey] ?? []).filter((id) => id !== resourceId),
      }
      try {
        await preferencesStore.putPreferences(userId, { favorites: updated })
      } catch {
        toaster.error('Failed to remove from favorites')
        return false
      }
      favoritesStore[storeKey] = favoritesStore[storeKey].filter((item) => item.id !== resourceId)
      favoritesStore.favorites = favoritesStore.favorites.filter((item) => item.id !== resourceId)
      return true
    })
  },
})
