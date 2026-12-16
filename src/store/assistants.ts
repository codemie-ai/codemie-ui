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

import { proxy, subscribe } from 'valtio'

import { createSharingClient, type SharingClient } from '@/components/sharing/sharingClient'
import {
  CHATBOT_ASSISTANT_SLUG,
  FEEDBACK_ASSISTANT_SLUG,
  ONBOARDING_ASSISTANT_SLUG,
  PROMPT_ENGINEER_SLUG,
  ASSISTANT_INDEX_SCOPES,
  AssistantIndexScope,
} from '@/constants/assistants'
import { Pagination } from '@/types/common'
import {
  Assistant,
  AssistantTemplate,
  AssistantToolkit,
  AssistantContext,
  AssistantAIGeneratedFields,
  AssistantCategory,
  AssistantPromptVariable,
  PublishValidationResponse,
  SubAssistantPublishSettings,
  AssistantAIRefineFields,
  AssistantAIRefineResponse,
  CreateAssistantDto,
  AssistantCreateResponse,
} from '@/types/entity/assistant'
import { FavoriteItem } from '@/types/entity/favorites'
import { MCPServerRequest } from '@/types/entity/mcp'
import api, { formatErrorMessage } from '@/utils/api'
import { FILTER_ENTITY, setFilters } from '@/utils/filters'
import { cleanObject } from '@/utils/helpers'
import storage from '@/utils/storage'
import toaster from '@/utils/toaster'

import { appInfoStore } from './appInfo'
import { preferencesStore } from './preferences'
import { userStore } from './user'
import { profileSettingsStore } from './userProfileSettings'
import { extractHeadroomFieldErrors, transformAssistantToCreateDTO } from './utils/assistants'

const RECENT_ASSISTANTS_STORAGE_KEY = 'recentAssistants'
const RECENT_ASSISTANTS_FETCH_BATCH_SIZE = 50
const SHOW_NEW_ASST_AI_POPUP = 'codemie-new-asst-ai-popup'

/**
 * Scope of a personal integration save. Present only when the section was opened from a workflow
 * screen: `workflowId` alone stores the selection for that workflow, `applyToAssistant` stores it
 * for the assistant everywhere instead and drops the workflow-scoped one for that workflow.
 */
export interface UserMappingSaveScope {
  workflowId?: string
  applyToAssistant?: boolean
}

interface AssistantsStoreType {
  assistants: Assistant[]
  assistantCategories: AssistantCategory[]
  /** True once a category fetch has succeeded; an empty list before that means "not loaded". */
  assistantCategoriesLoaded: boolean
  assistantTemplates: AssistantTemplate[]
  assistantTemplatesLoading: boolean
  assistantsPagination: Pagination
  recentAssistants: Assistant[]
  chatAssistants: Assistant[]
  isRecentAssistantsLoading: boolean
  isRecentAssistantsLoaded: boolean
  availableToolkits: AssistantToolkit[]
  hedgeableToolkits: AssistantToolkit[]
  availableContext: AssistantContext[]

  builtinSubagentsCatalog: Array<{ id: string; display_name: string }>
  builtinSubagentsCatalogLoaded: boolean
  getBuiltinSubagentsCatalog: () => Promise<Array<{ id: string; display_name: string }>>
  helpAssistants: any[]
  helpAssistantsFetched: boolean
  defaultAssistant: Assistant | null
  showNewAssistantAIPopup: boolean
  indexAssistants: (
    scope: string,
    filters?: Record<string, unknown>,
    page?: number,
    per_page?: number,
    minimal_response?: boolean,
    saveFilters?: boolean
  ) => Promise<Assistant[]>

  deleteAssistant: (id: string) => Promise<Response>
  deleteRecentAssistant: (id: string) => void
  updateRecentAssistants: (assistant: Pick<Assistant, 'id' | 'name' | 'icon_url'>) => void
  getRecentAssistants: () => Promise<void>
  getHelpAssistants: () => Promise<void>
  getDefaultAssistant: () => Promise<void>
  assistantTemplatesPagination: Pagination
  loadAssistantTemplates: (
    page?: number,
    perPage?: number,
    filters?: Record<string, unknown>
  ) => Promise<void>
  getAssistant: (
    id: string,
    skipErrorHandling?: boolean,
    signal?: AbortSignal
  ) => Promise<Assistant>
  getAssistantBySlug: (
    slug: string,
    skipErrorHandling?: boolean,
    project?: string
  ) => Promise<Assistant>
  doesAssistantBySlugExist: (slug: string) => Promise<boolean>
  getAssistantToolkits: () => Promise<AssistantToolkit[]>
  getHedgeableToolkits: () => Promise<AssistantToolkit[]>
  getToolSchema: (toolName: string, settingId?: string) => Promise<any>
  getPluginTools: (pluginSettingId?: string) => Promise<AssistantToolkit[]>
  getMcpTools: (
    mcpServer: MCPServerRequest,
    assistantId?: string,
    skillId?: string
  ) => Promise<AssistantToolkit[]>
  getAssistantContext: (project_name: string, withID?: boolean) => Promise<AssistantContext[]>
  getAssistantOptions: (
    search?: string,
    options?: { ids?: string[]; project?: string; per_page?: number; page?: number },
    scope?: AssistantIndexScope
  ) => Promise<Assistant[]>
  getAllAssistantsOptions: (
    search?: string,
    options?: { ids?: string[]; project?: string }
  ) => Promise<Assistant[]>
  getAssistantTemplateBySlug: (slug: string) => Promise<Assistant>
  getAssistantCategories: (options?: { skipErrorHandling?: boolean }) => Promise<void>
  validatePublishToMarketplace: (id: string) => Promise<PublishValidationResponse>
  publishAssistantToMarketplace: (
    id: string,
    categories?: string[],
    subAssistantsSettings?: SubAssistantPublishSettings[],
    ignoreRecommendations?: boolean,
    forcePublish?: boolean,
    overrideNotice?: string
  ) => Promise<any>
  unpublishAssistantFromMarketplace: (id: string) => Promise<any>
  checkMarketplaceGates: (id: string, values: Assistant, categories: string[]) => Promise<any>
  getUserReactions: () => Promise<any[]>
  updateAssistantsWithLikedStatus: () => Promise<any>
  reactToAssistant: (id: string, reaction: string) => Promise<any>
  removeReaction: (id: string) => Promise<any>
  getUserMapping: (
    assistantId: string,
    workflowId?: string,
    credentialTypes?: string[]
  ) => Promise<any>
  saveUserMappingSettings: (
    assistantId: string,
    userMappingSettings: any,
    scope?: UserMappingSaveScope
  ) => Promise<any>

  showEditRemoteAssistantModal: boolean
  assistantToEdit: Assistant | null
  editMode: boolean
  viewMode: boolean
  createAssistant: (
    values: Assistant,
    skipIntegrationValidation?: boolean,
    sourceAssistantId?: string
  ) => Promise<AssistantCreateResponse>
  generateAssistantPromptWithAI: (
    prompt: string,
    existingPrompt: string
  ) => Promise<{ system_prompt: string }>
  updateRecentAssistant: (id: string, fields: Assistant) => void
  updateAssistant: (
    id: string,
    values: Assistant,
    skipIntegrationValidation?: boolean
  ) => Promise<AssistantCreateResponse>
  setShowNewAssistantAIPopup: (show: boolean) => void
  loadShowNewAssistantAIPopup: () => boolean
  generateAssistantWithAI: (
    prompt: string,
    includeTools: boolean
  ) => Promise<AssistantAIGeneratedFields>
  refineAssistantWithAI: (values: AssistantAIRefineFields) => Promise<AssistantAIRefineResponse>
  updateAvailableToolkits: (newAvailableToolkit: AssistantToolkit) => void
  testMCP: (
    mcpServer: MCPServerRequest,
    assistantId?: string,
    skillId?: string
  ) => Promise<{ success: boolean; message: string }>
  getAssistantUserPromptVars: (id: string) => Promise<Array<Record<string, string>>>
  updateAssistantUserPromptVariables: (
    id: string,
    variables: AssistantPromptVariable[]
  ) => Promise<{ error: string }>
  getRemoteAssistant: (url: string, project_name: string, integrationId?: string) => Promise<any>
  createRemoteAssistant: (data: any) => Promise<any>
  updateRemoteAssistant: (id: string, data: any) => Promise<any>
  exportAssistant: (id: string, envVariables?: Record<string, string>) => Promise<Blob>

  pinnedAssistants: FavoriteItem[]
  fetchPinnedAssistants: () => Promise<void>
  fetchAssistantsByIds: (ids: string[]) => Promise<void>
  pinAssistant: (id: string) => Promise<void>
  unpinAssistant: (id: string) => Promise<void>

  /** Named sharing of assistants; the share popup and the details sidebar use it as is. */
  sharing: SharingClient
}

export const MAX_RECENT_ASSISTANTS = 3

export function normalizeAssistant(raw: Assistant): Assistant {
  return {
    ...raw,
    nestedAssistants: raw.nested_assistants,
  }
}

let assistantTemplatesAbortController: AbortController | null = null

/** Latest category-list request; only its response is applied. */
let categoriesRequestSequence = 0
/** The newest categories request whose response was applied. */
let categoriesAppliedRequest = 0

export const assistantsStore = proxy<AssistantsStoreType>({
  assistants: [],
  pinnedAssistants: [],
  assistantTemplates: [],
  assistantTemplatesLoading: false,
  assistantTemplatesPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  assistantsPagination: {
    page: 0,
    perPage: 12,
    totalPages: 0,
    totalCount: 0,
  },
  availableToolkits: [],
  hedgeableToolkits: [],
  availableContext: [],
  builtinSubagentsCatalog: [],
  builtinSubagentsCatalogLoaded: false,
  recentAssistants: [],
  chatAssistants: [],
  isRecentAssistantsLoading: false,
  isRecentAssistantsLoaded: false,
  helpAssistants: [],
  helpAssistantsFetched: false,
  defaultAssistant: null,
  showEditRemoteAssistantModal: false,
  assistantToEdit: null,
  editMode: false,
  viewMode: false,
  showNewAssistantAIPopup: true,
  assistantCategories: [],
  assistantCategoriesLoaded: false,

  indexAssistants(
    scope: string,
    filters: Record<string, unknown> = {},
    page = 0,
    per_page = 12,
    minimal_response = false,
    saveFilters = false
  ): Promise<Assistant[]> {
    if (scope === ASSISTANT_INDEX_SCOPES.TEMPLATES) {
      assistantsStore.assistantTemplates = []
    }

    const { sort_by, sort_order, ...restFilters } = filters as {
      sort_by?: string | null
      sort_order?: string
    } & Record<string, unknown>

    let url =
      `v1/assistants?page=${page}` +
      `&per_page=${per_page}` +
      `&scope=${scope}` +
      `&filters=${encodeURIComponent(JSON.stringify(restFilters))}` +
      `&minimal_response=${minimal_response}`

    if (sort_by) {
      url +=
        `&sort_by=${encodeURIComponent(sort_by)}` +
        `&sort_order=${encodeURIComponent(sort_order ?? 'desc')}`
    }

    return api.get(url).then((response) => {
      return response.json().then((result) => {
        const { data, pagination } = result
        assistantsStore.assistantsPagination = {
          page: pagination.page,
          perPage: pagination.per_page,
          totalPages: pagination.pages,
          totalCount: pagination.total,
        }
        if (scope === ASSISTANT_INDEX_SCOPES.TEMPLATES) {
          assistantsStore.assistantTemplates = data as unknown as AssistantTemplate[]
          return data
        }
        assistantsStore.assistants = data
        if (saveFilters) {
          setFilters(`${FILTER_ENTITY.ASSISTANTS}.${scope}`, filters)
        }
        assistantsStore.assistants = assistantsStore.assistants.map((assistant) => {
          return {
            ...assistant,
            is_global: scope === ASSISTANT_INDEX_SCOPES.MARKETPLACE ? true : assistant.is_global,
          }
        })
        assistantsStore.updateAssistantsWithLikedStatus().catch((error) => {
          console.error('Error updating likes for assistants:', error)
        })
        return assistantsStore.assistants
      })
    })
  },

  async loadAssistantTemplates(
    page = assistantsStore.assistantTemplatesPagination.page,
    perPage = assistantsStore.assistantTemplatesPagination.perPage,
    filters: Record<string, unknown> = {}
  ) {
    assistantTemplatesAbortController?.abort()
    assistantTemplatesAbortController = new AbortController()
    const { signal } = assistantTemplatesAbortController

    assistantsStore.assistantTemplatesLoading = true
    try {
      const response = await api.get(
        `v1/assistants?page=${page}&per_page=${perPage}&scope=${ASSISTANT_INDEX_SCOPES.TEMPLATES}` +
          `&filters=${encodeURIComponent(JSON.stringify(filters))}`,
        { signal }
      )
      const json = await response.json()
      const isLegacyArray = Array.isArray(json)
      const data = isLegacyArray ? json : json.data ?? []
      const pagination = isLegacyArray ? null : json.pagination
      assistantsStore.assistantTemplates = isLegacyArray
        ? data.slice(page * perPage, (page + 1) * perPage)
        : data
      assistantsStore.assistantTemplatesPagination = {
        page: pagination?.page ?? page,
        perPage: pagination?.per_page ?? perPage,
        totalPages: pagination?.pages ?? (perPage > 0 ? Math.ceil(data.length / perPage) : 1),
        totalCount: pagination?.total ?? data.length,
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') throw error
    } finally {
      if (!signal.aborted) {
        assistantsStore.assistantTemplatesLoading = false
      }
    }
  },

  deleteAssistant(id) {
    assistantsStore.deleteRecentAssistant(id)
    return api.delete(`v1/assistants/${id}`)
  },

  deleteRecentAssistant(id) {
    const recentAssistant = assistantsStore.recentAssistants.find((item: any) => item.id === id)
    if (recentAssistant) {
      assistantsStore.recentAssistants.splice(
        assistantsStore.recentAssistants.indexOf(recentAssistant),
        1
      )
      profileSettingsStore
        .saveProfileSettings(userStore.user!.userId, {
          recent_assistant_ids: assistantsStore.recentAssistants.map((a: any) => a.id),
        })
        .catch((e) => console.error('Failed to save recent assistants', e))
    }
  },

  updateRecentAssistants(assistant: Pick<Assistant, 'id' | 'name' | 'icon_url'>) {
    const present = assistantsStore.recentAssistants.find((item) => item.id === assistant.id)
    if (present) {
      const index = assistantsStore.recentAssistants.indexOf(present)
      assistantsStore.recentAssistants.splice(index, 1, {
        ...present,
        icon_url: assistant.icon_url === undefined ? present.icon_url : assistant.icon_url,
        name: assistant.name,
        id: assistant.id,
      })
    } else {
      assistantsStore.recentAssistants.unshift({
        icon_url: assistant.icon_url,
        name: assistant.name,
        id: assistant.id,
      } as Assistant)
    }
    if (assistantsStore.recentAssistants.length > MAX_RECENT_ASSISTANTS) {
      assistantsStore.recentAssistants.splice(MAX_RECENT_ASSISTANTS)
    }
    // Save IDs only to backend — full objects are re-fetched on load
    profileSettingsStore
      .saveProfileSettings(userStore.user!.userId, {
        recent_assistant_ids: assistantsStore.recentAssistants.map((a: any) => a.id),
      })
      .catch((e) => console.error('Failed to save recent assistants', e))
  },

  async getRecentAssistants() {
    if (assistantsStore.isRecentAssistantsLoading || assistantsStore.isRecentAssistantsLoaded) {
      return
    }

    assistantsStore.isRecentAssistantsLoading = true
    try {
      // The profile fetch (which carries recent_assistant_ids) runs on a separate, slower async
      // chain than this store's callers, which fire on mount — often before fetchProfileSettings
      // has even started, so `profileSettingsStore.loading` can still read `false` (not started
      // yet, not finished). Wait for it to actually settle (success sets profileSettings, failure
      // sets error) rather than treating "not present yet" as "no recents" — that would latch in
      // permanently, since isRecentAssistantsLoaded blocks every future call from retrying.
      if (!profileSettingsStore.profileSettings && !profileSettingsStore.error) {
        await new Promise<void>((resolve) => {
          const unsubscribe = subscribe(profileSettingsStore, () => {
            if (profileSettingsStore.profileSettings || profileSettingsStore.error) {
              unsubscribe()
              resolve()
            }
          })
        })
      }

      const recentIds = profileSettingsStore.profileSettings?.recent_assistant_ids ?? []
      if (!recentIds.length) {
        assistantsStore.recentAssistants = []
        assistantsStore.isRecentAssistantsLoaded = true
        return
      }

      const batches: string[][] = []
      for (let index = 0; index < recentIds.length; index += RECENT_ASSISTANTS_FETCH_BATCH_SIZE) {
        batches.push(recentIds.slice(index, index + RECENT_ASSISTANTS_FETCH_BATCH_SIZE))
      }
      const data = (
        await Promise.all(
          batches.map((batchIds) =>
            assistantsStore.getAssistantOptions(
              '',
              { ids: batchIds, page: 0, per_page: batchIds.length },
              ASSISTANT_INDEX_SCOPES.ALL
            )
          )
        )
      ).flat()
      const recentIdsMap = new Map(recentIds.map((id: string, index: number) => [id, index]))
      data.sort(
        (a, b) =>
          (recentIdsMap.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (recentIdsMap.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      )
      assistantsStore.recentAssistants = data
      assistantsStore.isRecentAssistantsLoaded = true
    } finally {
      assistantsStore.isRecentAssistantsLoading = false
    }
  },

  async getAssistant(id, skipErrorHandling = false, signal = undefined) {
    const assistant = await api
      .get(`v1/assistants/id/${id}`, { skipErrorHandling, signal })
      .then((response) => response.json() as unknown as Assistant)

    // Return full nested assistants data including toolkits and mcp_servers
    // This allows SubAssistantUserMapping to configure integrations without additional API calls
    return normalizeAssistant(assistant)
  },

  async getAssistantBySlug(slug, skipErrorHandling, project?: string) {
    // Pass project so the slug resolves per-project; without it the backend uses the first match.
    const query = project ? `?project=${encodeURIComponent(project)}` : ''
    const assistant = await api
      .get(`v1/assistants/slug/${encodeURIComponent(slug)}${query}`, {
        skipErrorHandling: !!skipErrorHandling,
      })
      .then((response) => response.json() as unknown as Assistant)

    // Keep the mapping symmetric with getAssistant so the slug-based Edit route
    // initializes the same fields (e.g. nestedAssistants for the sub-assistant selector).
    return normalizeAssistant(assistant)
  },

  async doesAssistantBySlugExist(slug: string) {
    try {
      const result = await assistantsStore.getAssistantBySlug(slug, true)
      return !!result?.id
    } catch {
      return false
    }
  },

  async getAssistantToolkits() {
    const toolkits = await api.get('v1/assistants/tools').then((response) => response.json())

    assistantsStore.availableToolkits = toolkits ?? []
    return toolkits
  },

  async getHedgeableToolkits() {
    const toolkits = await api
      .get('v1/assistants/hedgeable_tools')
      .then((response) => response.json())
    assistantsStore.hedgeableToolkits = toolkits
    return toolkits
  },

  async getToolSchema(toolName: string, settingId?: string) {
    let url = `v1/tools/${toolName}/schema`
    if (settingId) url += `?setting_id=${settingId}`
    return api.get(url, { skipErrorHandling: true }).then((response) => response.json())
  },

  async getPluginTools(pluginSettingId?: string) {
    let url = 'v1/assistants/plugin_tools'
    if (pluginSettingId) {
      url += `?plugin_setting_id=${pluginSettingId}`
    }

    return api.get(url, { skipErrorHandling: true }).then((response) => response.json())
  },

  async getMcpTools(mcpServer: MCPServerRequest, assistantId?: string, skillId?: string) {
    // Backend contract: assistant_id / skill_id are query parameters (mutually exclusive); the body
    // stays the flat server config.
    const params: string[] = []
    if (assistantId) params.push(`assistant_id=${encodeURIComponent(assistantId)}`)
    if (skillId) params.push(`skill_id=${encodeURIComponent(skillId)}`)
    const query = params.length ? `?${params.join('&')}` : ''
    return api
      .post(`v1/assistants/mcp_tools${query}`, mcpServer, { skipErrorHandling: true })
      .then((response) => response.json())
  },

  async getAssistantContext(project_name, withID = false) {
    try {
      const options = await api
        .get(`v1/assistants/context?project_name=${project_name}`)
        .then((response) => response.json())

      const contextOptions = options.map((option) => ({
        ...(withID ? { id: option.id } : {}),
        name: option.name,
        context_type: option.context_type,
      })) as AssistantContext[]

      assistantsStore.availableContext = contextOptions
      return contextOptions
    } catch {
      assistantsStore.availableContext = []
      return []
    }
  },

  async getBuiltinSubagentsCatalog() {
    // Simple cache: avoid re-fetching if already loaded
    if (assistantsStore.builtinSubagentsCatalogLoaded) {
      return assistantsStore.builtinSubagentsCatalog
    }

    try {
      const result = await api
        .get('v1/assistants/builtin_subagents', { skipErrorHandling: true })
        .then((response) => response.json())

      const catalog = Array.isArray(result) ? result : []
      assistantsStore.builtinSubagentsCatalog = catalog
      assistantsStore.builtinSubagentsCatalogLoaded = true
      return catalog
    } catch {
      assistantsStore.builtinSubagentsCatalog = []
      assistantsStore.builtinSubagentsCatalogLoaded = true
      return []
    }
  },

  getAssistantOptions(
    search = '',
    { ids = [], project, per_page = 12, page = 0 } = {},
    scope = ASSISTANT_INDEX_SCOPES.VISIBLE_TO_USER
  ) {
    const filters = {
      search,
      ...(ids.length ? { id: ids } : {}),
      ...(project ? { project } : {}),
    }
    const url =
      `v1/assistants?page=${page}&per_page=${per_page}` +
      `&scope=${scope}` +
      `&filters=${encodeURIComponent(JSON.stringify(cleanObject(filters)))}` +
      `&minimal_response=true`

    return api
      .get(url)
      .then((response) => response.json())
      .then((response) => response.data)
  },

  getAllAssistantsOptions(search = '', { ids = [], project } = {}) {
    return assistantsStore.getAssistantOptions(search, { ids, project }, ASSISTANT_INDEX_SCOPES.ALL)
  },

  getAssistantTemplateBySlug(slug) {
    return api.get(`v1/assistants/prebuilt/${slug}`).then((response) => response.json())
  },

  getAssistantCategories(options?: { skipErrorHandling?: boolean }) {
    categoriesRequestSequence += 1
    const requestId = categoriesRequestSequence
    return api
      .get('v1/assistants/categories', options)
      .then((response) => response.json())
      .then((categories) => {
        // A response older than the one already applied must not overwrite it (a deleted category would
        // return). A newer request that fails does not discard this one: any newer response wins.
        if (requestId < categoriesAppliedRequest) return
        categoriesAppliedRequest = requestId
        assistantsStore.assistantCategories = categories
        assistantsStore.assistantCategoriesLoaded = true
      })
  },

  validatePublishToMarketplace(id) {
    return api
      .post(`v1/assistants/${id}/marketplace/publish/validate`)
      .then((response) => response.json())
  },

  publishAssistantToMarketplace(
    id,
    categories,
    subAssistantsSettings,
    ignoreRecommendations = false,
    forcePublish = false,
    overrideNotice = undefined
  ) {
    const body: {
      categories?: string[]
      sub_assistants_settings?: SubAssistantPublishSettings[]
      ignore_recommendations?: boolean
      force_publish?: boolean
      override_notice?: string
    } = {}
    if (categories) {
      body.categories = categories
    }
    if (subAssistantsSettings && subAssistantsSettings.length > 0) {
      body.sub_assistants_settings = subAssistantsSettings
    }
    if (ignoreRecommendations) {
      body.ignore_recommendations = true
    }
    if (forcePublish) {
      body.force_publish = true
      body.override_notice = overrideNotice
    }
    return api
      .post(`v1/assistants/${id}/marketplace/publish`, body, { skipErrorHandling: true })
      .then((response) => response.json())
      .catch((errorResponse) => {
        // API returns response with parsedError when skipErrorHandling is true
        if (errorResponse.parsedError) {
          return { error: errorResponse.parsedError }
        }
        throw errorResponse
      })
  },

  unpublishAssistantFromMarketplace(id) {
    return api.post(`v1/assistants/${id}/marketplace/unpublish`).then((response) => response.json())
  },

  checkMarketplaceGates(id, values, categories) {
    const dto = transformAssistantToCreateDTO(values)
    return api
      .post(
        `v1/assistants/${id}/marketplace/publish/gate-check`,
        { ...dto, categories },
        { skipErrorHandling: true }
      )
      .then((response) => response.json())
      .catch((errorResponse) => {
        if (errorResponse.parsedError) {
          return { error: errorResponse.parsedError }
        }
        throw errorResponse
      })
  },

  getUserReactions() {
    return api
      .get('v1/user/reactions')
      .then((response) => response.json())
      .then((response) => {
        return response.items ?? []
      })
  },

  updateAssistantsWithLikedStatus() {
    const currentAssistants = assistantsStore.assistants ?? []
    if (currentAssistants.length === 0) {
      return Promise.resolve()
    }
    return assistantsStore
      .getUserReactions()
      .then((reactions) => {
        const reactionMap = new Map()
        reactions.forEach((item) => {
          // New API returns resource_id (snake_case), old API returned assistant_id
          const assistantId = item.resource_id || item.resourceId || item.assistant_id
          if (assistantId) {
            reactionMap.set(assistantId, item.reaction)
          }
        })
        assistantsStore.assistants = currentAssistants.map((assistant) => ({
          ...assistant,
          is_liked: reactionMap.get(assistant.id) === 'like',
          is_disliked: reactionMap.get(assistant.id) === 'dislike',
        }))
        return reactions
      })
      .catch((error) => {
        console.error('Error updating assistants with reaction status:', error)
        return []
      })
  },

  reactToAssistant(id, reaction) {
    return api
      .post(`v1/assistants/${id}/reactions`, { reaction })
      .then((response) => response.json())
      .then((result) => {
        if (assistantsStore.assistants) {
          assistantsStore.assistants = assistantsStore.assistants.map((assistant) => {
            if (assistant.id === id) {
              return {
                ...assistant,
                is_liked: reaction === 'like',
                is_disliked: reaction === 'dislike',
                unique_likes_count:
                  result.like_count !== undefined
                    ? result.like_count
                    : assistant.unique_likes_count,
                unique_dislikes_count:
                  result.dislike_count !== undefined
                    ? result.dislike_count
                    : assistant.unique_dislikes_count,
              }
            }
            return assistant
          })
        }
        return result
      })
      .catch((error) => {
        console.error('Error with assistant reaction:', reaction, error)
        throw error
      })
  },

  removeReaction(id) {
    return api
      .delete(`v1/assistants/${id}/reactions`)
      .then((response) => response.json())
      .then((result) => {
        if (assistantsStore.assistants) {
          assistantsStore.assistants = assistantsStore.assistants.map((assistant) => {
            if (assistant.id === id) {
              return {
                ...assistant,
                is_liked: false,
                is_disliked: false,
                unique_likes_count:
                  result.like_count !== undefined
                    ? result.like_count
                    : assistant.unique_likes_count,
                unique_dislikes_count:
                  result.dislike_count !== undefined
                    ? result.dislike_count
                    : assistant.unique_dislikes_count,
              }
            }
            return assistant
          })
        }
        return result
      })
      .catch((error) => {
        console.error('Error removing reaction from assistant:', error)
        throw error
      })
  },

  async createAssistant(
    values: Assistant,
    skipIntegrationValidation = false,
    sourceAssistantId: string | undefined = undefined
  ): Promise<AssistantCreateResponse> {
    const assistantData: CreateAssistantDto = {
      ...transformAssistantToCreateDTO(values, sourceAssistantId),
      skip_integration_validation: skipIntegrationValidation,
    }

    try {
      const response = await api.post('v1/assistants', assistantData, { skipErrorHandling: true })
      return await response.json()
    } catch (error: any) {
      const fieldErrors = extractHeadroomFieldErrors(error)
      const parsedError = error?.parsedError
      if (typeof parsedError?.message !== 'string') {
        const message = error?.message ?? 'Failed to create assistant'
        return {
          error: message,
          message,
          status: error?.status,
          assistantId: null,
          ...(fieldErrors ? { fieldErrors } : {}),
        }
      }
      const { message, details } = parsedError
      return {
        // `error` feeds the toast (sanitized HTML); `message` is plain text for the inline form error.
        error: formatErrorMessage({ error: parsedError }),
        // A field error already shows the details next to its field, so keep them out of the inline text.
        message:
          [message, !fieldErrors && typeof details === 'string' ? details : null]
            .filter(Boolean)
            .join('. ') || 'Failed to create assistant',
        status: error?.status,
        assistantId: null,
        ...(fieldErrors ? { fieldErrors } : {}),
      }
    }
  },

  getUserMapping(assistantId, workflowId, credentialTypes) {
    // With a workflow the backend answers with the selection effective there (the assistant-wide
    // one overridden by the workflow-scoped one) plus has_assistant_scope_selection. Passing the
    // displayed credential types additionally asks what auto lookup would resolve for slots the
    // user never chose explicitly, so the panel can pre-select it.
    const params = new URLSearchParams()
    if (workflowId) params.set('workflow_id', workflowId)
    if (credentialTypes?.length) params.set('credential_types', credentialTypes.join(','))
    const query = params.size ? `?${params}` : ''
    return api
      .get(`v1/assistants/${assistantId}/users/mapping${query}`)
      .then((response) => {
        if (response.ok) {
          return response.json()
        }
        return null
      })
      .catch((error) => {
        console.error('Error fetching user mapping:', error)
        return null
      })
  },

  saveUserMappingSettings(
    assistantId,
    userMappingSettings: Array<Record<string, any>>,
    scope?: UserMappingSaveScope
  ) {
    // Send every displayed slot with its current selection. A slot cleared to "None"
    // carries an empty integration_id so the backend removes its stored mapping and the
    // tool/server falls back to the author's base (inline) config.
    const tools_config = Object.entries(userMappingSettings).map(([_, setting]: any) => ({
      name: setting.originalName,
      integration_id: setting.settingId || '',
    }))
    // Without a workflow the body stays exactly as before, so the assistant page and every
    // existing API client keep their current, assistant-wide behaviour.
    const payload = scope?.workflowId
      ? {
          tools_config,
          workflow_id: scope.workflowId,
          apply_to_assistant: !!scope.applyToAssistant,
        }
      : { tools_config }
    return api
      .post(`v1/assistants/${assistantId}/users/mapping`, payload)
      .then((response) =>
        response.ok ? response.json() : Promise.reject(new Error('Failed to save mapping'))
      )
  },

  generateAssistantPromptWithAI(text, existingPrompt) {
    return api
      .post('v1/assistants/prompt/generate', {
        text,
        system_prompt: existingPrompt,
      })
      .then((response) => response.json())
  },

  updateRecentAssistant(id, fields) {
    if (!userStore.user?.userId) return
    const assistant = assistantsStore.recentAssistants.find((item) => item.id === id)
    if (assistant) {
      assistant.name = fields.name
      assistant.icon_url = fields.icon_url
      storage.put(
        userStore.user?.userId,
        RECENT_ASSISTANTS_STORAGE_KEY,
        assistantsStore.recentAssistants
      )
    }
  },

  async updateAssistant(
    id: string,
    values: Assistant,
    skipIntegrationValidation = false
  ): Promise<AssistantCreateResponse> {
    const assistantData: CreateAssistantDto = {
      ...transformAssistantToCreateDTO(values),
      temperature: values.temperature ?? null,
      effort: values.effort ?? null,
      top_p: values.top_p ?? null,
      skip_integration_validation: skipIntegrationValidation,
    }

    try {
      const response = await api.put(`v1/assistants/${id}`, assistantData, {
        skipErrorHandling: true,
      })
      const data = await response.json()
      assistantsStore.updateRecentAssistant(id, values)
      assistantsStore.helpAssistants = assistantsStore.helpAssistants.map((a) =>
        a.id === id ? { ...a, name: values.name, icon_url: values.icon_url } : a
      )
      assistantsStore.assistants = assistantsStore.assistants.map((a) =>
        a.id === id
          ? {
              ...a,
              name: values.name,
              icon_url: values.icon_url ?? a.icon_url,
              tool_permissions: values.tool_permissions,
            }
          : a
      )
      const pinned = assistantsStore.pinnedAssistants.find((p) => p.id === id)
      if (pinned) {
        pinned.name = values.name
        pinned.icon_url = values.icon_url ?? pinned.icon_url
      }
      return data
    } catch (error: any) {
      const parsedError = error?.parsedError
      if (!parsedError) {
        const message = error?.message ?? 'Failed to update assistant'
        return { error: message, message, status: error?.status, assistantId: null }
      }
      // The backend wraps most update failures as a generic message with the reason in `details`.
      const { message, details } = parsedError
      const fieldErrors = extractHeadroomFieldErrors(error)
      return {
        // `error` feeds the toast (sanitized HTML); `message` is plain text for the inline form error.
        error: formatErrorMessage({ error: parsedError }),
        message: typeof details === 'string' && details ? `${message}. ${details}` : message,
        status: error.status,
        assistantId: null,
        ...(fieldErrors ? { fieldErrors } : {}),
      }
    }
  },

  setShowNewAssistantAIPopup(show = true) {
    localStorage.setItem(SHOW_NEW_ASST_AI_POPUP, show ? 'true' : 'false')
    assistantsStore.showNewAssistantAIPopup = show
  },

  loadShowNewAssistantAIPopup() {
    const show = localStorage.getItem(SHOW_NEW_ASST_AI_POPUP) !== 'false'
    assistantsStore.showNewAssistantAIPopup = show
    return show
  },

  generateAssistantWithAI(prompt, include_tools = true) {
    return api
      .post('v1/assistants/generate', {
        text: prompt,
        include_tools,
      })
      .then((response) => response.json())
  },

  refineAssistantWithAI(assistantConfig) {
    return api.post('v1/assistants/refine', assistantConfig).then((response) => response.json())
  },

  updateAvailableToolkits(newAvailableToolkit: AssistantToolkit) {
    assistantsStore.availableToolkits = assistantsStore.availableToolkits.filter(
      (tk) => tk.toolkit !== newAvailableToolkit.toolkit
    )
    assistantsStore.availableToolkits.unshift(newAvailableToolkit)
  },

  testMCP(mcpServer, assistantId, skillId) {
    // Backend contract: assistant_id / skill_id are body fields next to mcp_server
    // (MCPServerCheckRequest), mutually exclusive.
    return api
      .post(`v1/assistants/mcp/test`, {
        mcp_server: mcpServer,
        ...(assistantId ? { assistant_id: assistantId } : {}),
        ...(skillId ? { skill_id: skillId } : {}),
      })
      .then((response) => response.json())
  },

  getAssistantUserPromptVars(assistantID) {
    return api
      .get(`v1/assistants/${assistantID}/users/prompt-variables`)
      .then((response) => response.json())
      .then((json) => json.variables_config)
  },

  updateAssistantUserPromptVariables(assistantID: string, variables: AssistantPromptVariable[]) {
    const vairablesPayload = variables.map((variable) => {
      return {
        variable_key: variable.key,
        variable_value: variable.default_value,
        is_sensitive: variable.is_sensitive ?? false,
      }
    })

    return api
      .post(`v1/assistants/${assistantID}/users/prompt-variables`, {
        variables_config: vairablesPayload,
      })
      .then((response) => response.json())
  },

  async getHelpAssistants() {
    const filters = {
      slug: [
        FEEDBACK_ASSISTANT_SLUG,
        CHATBOT_ASSISTANT_SLUG,
        ONBOARDING_ASSISTANT_SLUG,
        PROMPT_ENGINEER_SLUG,
      ],
    }
    const url =
      `v1/assistants?page=0` +
      `&filters=${encodeURIComponent(JSON.stringify(filters))}` +
      `&scope=${ASSISTANT_INDEX_SCOPES.ALL}` +
      `&minimal_response=true`

    try {
      const response = await api.get(url)
      const json = await response.json()
      assistantsStore.helpAssistants = json.data
    } catch (error) {
      console.error('Failed to fetch help assistants:', error)
    } finally {
      assistantsStore.helpAssistantsFetched = true
    }
  },

  async getDefaultAssistant() {
    try {
      await appInfoStore.fetchCustomerConfig()
      const defaultAssistantConfig = appInfoStore.configs.find(
        (item) => item.id === 'defaultConversationAssistant'
      )

      // Try to get the configured default assistant
      let slugToUse = CHATBOT_ASSISTANT_SLUG
      if (defaultAssistantConfig?.settings.enabled && defaultAssistantConfig.settings.slug) {
        slugToUse = defaultAssistantConfig.settings.slug
      }

      const assistant = await assistantsStore.getAssistantBySlug(slugToUse, true)
      assistantsStore.defaultAssistant = assistant
    } catch (error) {
      console.error('Failed to fetch default assistant:', error)
      // If the configured assistant doesn't exist, try the chatbot assistant as fallback
      try {
        const chatbotAssistant = await assistantsStore.getAssistantBySlug(
          CHATBOT_ASSISTANT_SLUG,
          true
        )
        assistantsStore.defaultAssistant = chatbotAssistant
      } catch (fallbackError) {
        console.error('Failed to fetch chatbot assistant as fallback:', fallbackError)
      }
    }
  },

  getRemoteAssistant(url, project_name, integrationId) {
    let endpoint = `v1/a2a/assistants/fetch?url=${encodeURIComponent(
      url
    )}&project_name=${project_name}`

    if (integrationId) {
      endpoint += `&integration_id=${integrationId}`
    }

    return api.get(endpoint).then((response) => response.json())
  },

  createRemoteAssistant(data) {
    return api.post('v1/assistants', data).then((response) => response.json())
  },

  updateRemoteAssistant(id, data) {
    return api.put(`v1/assistants/${id}`, data).then((response) => response.json())
  },

  exportAssistant(id, envVariables = {}) {
    return api.post(`v1/assistants/id/${id}/export`, { env_vars: envVariables }).then((resp) => {
      if (resp.status === 200) {
        return resp.blob()
      }
      return Promise.reject(new Error('Failed to export assistant'))
    })
  },

  async fetchPinnedAssistants() {
    const pinnedIds = (preferencesStore.preferences?.pinned_assistants ?? []).filter(Boolean)
    if (pinnedIds.length === 0) {
      assistantsStore.pinnedAssistants = []
      return
    }
    const cached = assistantsStore.assistants.filter((a) => pinnedIds.includes(a.id))
    if (cached.length === pinnedIds.length) {
      assistantsStore.pinnedAssistants = cached.map((a) => ({ ...a, icon_url: a.icon_url ?? '' }))
      return
    }
    try {
      const results = await Promise.all(
        pinnedIds.map((id) =>
          api
            .get(`v1/assistants/id/${id}`, { skipErrorHandling: true })
            .then((r) => r.json())
            .catch(() => null)
        )
      )
      assistantsStore.pinnedAssistants = results
        .filter(Boolean)
        .map((a) => ({ ...a!, icon_url: a!.icon_url ?? '', is_pinned: true }))
    } catch (error) {
      console.error('[fetchPinnedAssistants] failed to load pinned assistants:', error)
    }
  },

  async fetchAssistantsByIds(ids) {
    if (!ids.length) return
    const url =
      `v1/assistants?page=0` +
      `&filters=${encodeURIComponent(JSON.stringify({ id: ids }))}` +
      `&scope=${ASSISTANT_INDEX_SCOPES.ALL}` +
      `&minimal_response=true`
    try {
      const response = await api.get(url, { skipErrorHandling: true })
      const result = await response.json()
      const data: Assistant[] = result.data ?? []
      const existingIds = new Set(assistantsStore.chatAssistants.map((a) => a.id))
      for (const a of data) {
        if (!existingIds.has(a.id)) {
          assistantsStore.chatAssistants.push(a)
          existingIds.add(a.id)
        }
      }
    } catch (error) {
      console.error('[fetchAssistantsByIds] failed:', error)
    }
  },

  async pinAssistant(id: string) {
    const { userId } = userStore.user!
    const current = (preferencesStore.preferences?.pinned_assistants ?? []).filter(Boolean)
    if (current.includes(id)) return
    await preferencesStore.putPreferences(userId, {
      pinned_assistants: [...current, id],
    })
    const found = assistantsStore.assistants.find((a) => a.id === id)
    if (found && !assistantsStore.pinnedAssistants.find((p) => p.id === id)) {
      assistantsStore.pinnedAssistants = [
        ...assistantsStore.pinnedAssistants,
        { ...found, icon_url: found.icon_url ?? '', is_pinned: true },
      ]
    } else if (!found) {
      await assistantsStore.fetchPinnedAssistants()
    }
    const name = found?.name ?? assistantsStore.pinnedAssistants.find((p) => p.id === id)?.name
    toaster.success(`Added to sidebar<br>${name} is now available in your sidebar shortcuts.`)
  },

  async unpinAssistant(id: string) {
    const { userId } = userStore.user!
    const current = (preferencesStore.preferences?.pinned_assistants ?? []).filter(Boolean)
    await preferencesStore.putPreferences(userId, {
      pinned_assistants: current.filter((x) => x !== id),
    })
    assistantsStore.pinnedAssistants = assistantsStore.pinnedAssistants.filter((p) => p.id !== id)
  },

  sharing: createSharingClient('v1/assistants'),
})
