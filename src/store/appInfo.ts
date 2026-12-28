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

import releaseNotes from '@/configs/releaseNotes.json'
import { CONFIG_KEYS } from '@/constants/configKeys'
import {
  DEFAULT_FILE_DATASOURCE_MAX_UPLOAD_COUNT,
  getFileDatasourceMaxUploadCount,
} from '@/constants/dataSources'
import { RawRelease, Release } from '@/pages/releaseNotes/types'
import { normalizeRelease } from '@/pages/releaseNotes/utils/normalizeRelease'
import { profileSettingsStore } from '@/store/userProfileSettings'
import { withDeadline } from '@/store/utils/deadline'
import {
  ConfigItem,
  LLMRouterOption,
  ModelOption,
  SpeechConfig,
} from '@/types/entity/configuration'
import api from '@/utils/api'
import { isCoreAvailable } from '@/utils/coreAvailability'

const TOOL_CONFIG_FIELD_MAP: Record<string, { credentialType: string; fields: string[] }> = {
  jiraconfig: { credentialType: 'jira', fields: ['url', 'cloud'] },
  confluenceconfig: { credentialType: 'confluence', fields: ['url', 'cloud'] },
  genericgitconfig: { credentialType: 'git', fields: ['url', 'auth_type'] },
  genericazuredevopsconfig: { credentialType: 'azuredevops', fields: ['url', 'auth_type'] },
  emailtoolconfig: { credentialType: 'email', fields: ['url', 'auth_type', 'oauth_authority'] },
  xwikiconfig: { credentialType: 'xwiki', fields: ['url', 'use_bearer'] },
  keycloakconfig: { credentialType: 'keycloak', fields: ['base_url'] },
  xrayconfig: { credentialType: 'xray', fields: ['base_url'] },
  elasticconfig: { credentialType: 'elastic', fields: ['url'] },
  sonarconfig: { credentialType: 'sonar', fields: ['url'] },
  zephyrconfig: { credentialType: 'zephyrscale', fields: ['url'] },
  servicenowconfig: { credentialType: 'servicenow', fields: ['url'] },
  reportportalconfig: { credentialType: 'reportportal', fields: ['url'] },
  kubernetesconfig: { credentialType: 'kubernetes', fields: ['url'] },
  sharepointconfig: { credentialType: 'sharepoint', fields: ['url'] },
}

const ONBOARDING_COMPLETED_KEY = 'codemie-onboarding-completed'
const QUICK_ACTIONS_COLLAPSED_KEY = 'codemie-quick-actions-collapsed'
const NAVIGATION_EXPANDED_KEY = 'codemie-navigation-expanded'
const SIDEBAR_EXPANDED_KEY = 'codemie-sidebar-expanded'
const DATASOURCE_PER_PAGE_KEY = 'codemie-datasource-per-page'
const DISABLE_RELEASE_POPUP_KEY = 'disable-release-popup'
const STT_MODEL_KEY = 'codemie-stt-model'

const getStoredNavigationExpanded = () => localStorage.getItem(NAVIGATION_EXPANDED_KEY) === 'true'
const getStoredSidebarExpanded = () =>
  (localStorage.getItem(SIDEBAR_EXPANDED_KEY) ?? 'true') === 'true'

const APP_VERSION = '0.0.1'

export { DEFAULT_FILE_DATASOURCE_MAX_UPLOAD_COUNT, getFileDatasourceMaxUploadCount }

export interface PasswordMinLengthState {
  status: 'loading' | 'ready' | 'error' | 'absent'
  value: number | null
}

const PASSWORD_MIN_LENGTH_TIMEOUT_MS = 10_000
const PASSWORD_MIN_LENGTH_LOADING: PasswordMinLengthState = { status: 'loading', value: null }

let latestPasswordMinLengthRequestId = 0
let passwordMinLengthAttempt: AbortController | null = null

export interface AppInfoStoreType {
  configs: ConfigItem[]
  isConfigFetched: boolean
  passwordMinLength: PasswordMinLengthState
  fetchPasswordMinLength: () => Promise<PasswordMinLengthState>
  resetPasswordMinLength: () => void
  fetchCustomerConfig: () => Promise<ConfigItem[]>
  refreshCustomerConfig: () => Promise<ConfigItem[]>
  getIdpProvider: () => string
  getMcpAuthOrigin: () => string | null
  getMcpAuthTimeoutSeconds: () => string | null
  getAllowedImageDomains: () => string

  description?: string
  appVersion: string
  apiVersion: string | null
  fileDatasourceMaxUploadCount: number
  idpManagedEnabled: boolean
  // True only once v1/info has loaded: until then idpManagedEnabled is its default (false), not a fact
  isAppInfoLoaded: boolean
  appReleases: Release[]
  viewedAppReleaseVersion: string
  llmModels: ModelOption[]
  llmRouters: LLMRouterOption[]
  /**
   * Catalog with the CLI-only routers (include_all), still without models hidden from web chat.
   * For catalog views only —
   * the project model table and the help page; web pickers keep using llmModels/llmRouters.
   */
  llmCatalogModels: ModelOption[]
  llmCatalogRouters: LLMRouterOption[]
  /** Project-scoped model lists (project model settings applied), keyed by project name. */
  projectLlmModels: Record<string, ModelOption[]>
  /** Full router options of the same lists, keyed by project name. */
  projectLlmRouters: Record<string, LLMRouterOption[]>
  imageGenerationModels: ModelOption[]
  embeddingModels: ModelOption[]
  sttModels: ModelOption[]
  sttModelsLoaded: boolean
  selectedSttModel: string
  speechConfig: SpeechConfig
  navigationExpanded: boolean
  sidebarExpanded: boolean
  // Mobile/tablet shell (below the `lg` breakpoint). Not persisted: both overlays start closed.
  mobileNavigationOpen: boolean
  mobileSidebarOpen: boolean
  pageSidebarCount: number

  toolFieldDefaults: Record<string, string | boolean>
  toolFieldPlaceholders: Record<string, string>
  fetchToolConfigs: () => Promise<void>

  loadAppInfo: () => Promise<void>
  loadReleaseNotes: () => Promise<Release[]>
  loadSpeechConfig: () => Promise<SpeechConfig>
  setViewedAppVersion: (version: string) => Promise<void>
  isAppReleaseNew: () => boolean
  isReleasePopupDisabled: () => boolean
  isOnboardingCompleted: () => boolean
  completeOnboarding: () => Promise<void>
  getLLMModels: () => Promise<ModelOption[]>
  getLLMCatalog: () => Promise<{ models: ModelOption[]; routers: LLMRouterOption[] }>
  /** The catalog for admin pages: not limited by the admin's own cohorts. Leaves the web lists alone. */
  fetchAdminLLMCatalog: (
    includeAll: boolean
  ) => Promise<{ models: ModelOption[]; routers: LLMRouterOption[] }>
  getProjectLLMModels: (projectName: string) => Promise<ModelOption[]>
  fetchProjectLLMModels: (projectName: string) => Promise<ModelOption[]>
  invalidateProjectLLMModels: (projectName?: string) => void
  getImageGenerationModels: () => Promise<ModelOption[]>
  getEmbeddingsModels: () => Promise<ModelOption[]>
  getAudioModels: () => Promise<ModelOption[]>
  setSelectedSttModel: (name: string) => void
  findLLMLabel: (value: string, projectName?: string) => string
  findEmbeddingLabel: (value: string) => string
  toggleQuickActions: () => void
  isQuickActionsCollapsed: () => boolean
  getDataSourcesPerPage: () => string | null
  setDataSourcesPerPage: (value: string) => void
  toggleNavigationExpanded: () => void
  setIsNavigationExpanded: () => void
  toggleSidebar: () => void
  setIsSidebarExpanded: () => void
  setSidebarExpanded: (expanded: boolean) => void
  setMobileNavigationOpen: (open: boolean) => void
  setMobileSidebarOpen: (open: boolean) => void
  registerPageSidebar: () => () => void
}

function extractConfigEntry(
  entry: Record<string, Record<string, unknown>>,
  defaults: Record<string, string | boolean>,
  placeholders: Record<string, string>
): void {
  const entries = Object.entries(entry)
  if (!entries.length) return
  const [configKey, configVal] = entries[0]
  if (!configVal || typeof configVal !== 'object') return
  const mapping = TOOL_CONFIG_FIELD_MAP[configKey.toLowerCase()]
  if (!mapping) return
  for (const fieldName of mapping.fields) {
    const field = configVal[fieldName] as Record<string, unknown> | undefined
    if (!field) continue
    const defaultVal = field.default
    if (defaultVal !== undefined && defaultVal !== null && defaultVal !== '') {
      defaults[`${mapping.credentialType}.${fieldName}`] = defaultVal as string | boolean
    }
    const placeholderVal = field.placeholder
    if (typeof placeholderVal === 'string' && placeholderVal) {
      placeholders[`${mapping.credentialType}.${fieldName}`] = placeholderVal
    }
  }
}

/** Deduplicates concurrent project model requests from several selectors on one page. */
const projectLlmModelsInFlight = new Map<string, Promise<ModelOption[]>>()

export const mapLlmModel = (model: any): ModelOption => ({
  value: model.base_name,
  deploymentName: model.deployment_name,
  label: model.label,
  isDefault: model.default,
  provider: model.provider,
  isPremium: model.is_premium,
  isRouter: model.is_router,
  multimodal: model.multimodal,
  supportsImageGeneration: model.supports_image_generation,
  supportsTools: model.features?.tools ?? model.supports_tools,
  effortLevels: model.features?.effort,
  temperatureSupported: model.features?.temperature,
  defaultForCategories: model.default_for_categories,
  cost: model.cost ? { input: model.cost.input, output: model.cost.output } : undefined,
  cliOnly: model.forbidden_for_web === true,
  status: model.status ?? 'enabled',
})

export const mapLlmRouter = (router: any): LLMRouterOption => ({
  value: router.base_name,
  label: router.label,
  isDefault: router.default,
  provider: router.provider,
  isPremium: router.is_premium,
  multimodal: router.multimodal,
  supportsTools: router.supports_tools,
  routerType: router.router_type,
  strategy: router.strategy,
  classifierModel: router.classifier_model,
  tiers: router.tiers,
  cliOnly: router.forbidden_for_web === true,
  status: router.status ?? 'enabled',
})

let sttModelsRequest: Promise<ModelOption[]> | null = null
let refreshCustomerConfigInFlight: Promise<ConfigItem[]> | null = null

const fetchAudioModels = async (): Promise<ModelOption[]> => {
  try {
    const response = await api.get('v1/audio_transcription_models', { skipErrorHandling: true })
    const data = await response.json()
    appInfoStore.sttModels = data.map((model: any) => ({
      value: model.base_name,
      label: model.label ?? model.base_name,
      isDefault: false,
    }))
    appInfoStore.sttModelsLoaded = true
    const isSelectedAvailable = appInfoStore.sttModels.some(
      (m) => m.value === appInfoStore.selectedSttModel
    )
    if (!isSelectedAvailable && appInfoStore.sttModels.length) {
      appInfoStore.setSelectedSttModel(appInfoStore.sttModels[0].value)
    }
    return appInfoStore.sttModels
  } catch (error) {
    console.error('Failed to fetch audio models:', error)
    return []
  }
}
/** Standalone (core off) backends may reject core-adjacent calls: load silently, no toast. */
export const coreOffApiOptions = (): [{ skipErrorHandling: true }] | [] =>
  isCoreAvailable(appInfoStore.configs) ? [] : [{ skipErrorHandling: true }]

export const appInfoStore = proxy<AppInfoStoreType>({
  configs: [],
  isConfigFetched: false,
  passwordMinLength: PASSWORD_MIN_LENGTH_LOADING,
  navigationExpanded: getStoredNavigationExpanded(),
  sidebarExpanded: getStoredSidebarExpanded(),
  mobileNavigationOpen: false,
  mobileSidebarOpen: false,
  pageSidebarCount: 0,

  // Own request and state with its own deadline, apart from the shared config loader: every call is a
  // fresh attempt, so a stalled one never blocks the next, and the shared loader's callers are unaffected
  async fetchPasswordMinLength(): Promise<PasswordMinLengthState> {
    passwordMinLengthAttempt?.abort()
    const attempt = new AbortController()
    passwordMinLengthAttempt = attempt
    latestPasswordMinLengthRequestId += 1
    const requestId = latestPasswordMinLengthRequestId
    this.passwordMinLength = PASSWORD_MIN_LENGTH_LOADING

    let next: PasswordMinLengthState
    try {
      const items = await withDeadline(
        async (deadline) => {
          deadline.addEventListener('abort', () => attempt.abort(), { once: true })
          // Sign Up shows its own error and Retry, so the shared client must not add a toast
          const response = await api.get('v1/config', {
            signal: attempt.signal,
            skipErrorHandling: true,
          })
          return response.json() as Promise<ConfigItem[]>
        },
        PASSWORD_MIN_LENGTH_TIMEOUT_MS,
        'Password requirements request timed out'
      )
      if (!Array.isArray(items)) throw new Error('Invalid config payload')
      const settings = items.find((c) => c.id === CONFIG_KEYS.PASSWORD_MIN_LENGTH)?.settings
      const raw: unknown = settings?.enabled === false ? undefined : settings?.value
      next =
        typeof raw === 'number' && Number.isInteger(raw) && raw > 0
          ? { status: 'ready', value: raw }
          : { status: 'absent', value: null }
    } catch (error) {
      // A cancelled or replaced attempt is expected, not a failure
      if (requestId === latestPasswordMinLengthRequestId) {
        console.error('Error fetching password requirements:', error)
      }
      next = { status: 'error', value: null }
    } finally {
      if (passwordMinLengthAttempt === attempt) passwordMinLengthAttempt = null
    }

    if (requestId === latestPasswordMinLengthRequestId) this.passwordMinLength = next
    return next
  },

  // Cancels any attempt still in flight and drops its result, so the next visit starts from loading
  resetPasswordMinLength() {
    passwordMinLengthAttempt?.abort()
    passwordMinLengthAttempt = null
    latestPasswordMinLengthRequestId += 1
    this.passwordMinLength = PASSWORD_MIN_LENGTH_LOADING
  },

  getIdpProvider(): string {
    const item = this.configs.find((c) => c.id === CONFIG_KEYS.IDP_PROVIDER)
    return item?.settings.value ?? 'keycloak'
  },

  getMcpAuthOrigin(): string | null {
    const item = this.configs.find((c) => c.id === CONFIG_KEYS.MCP_AUTH_ORIGIN)
    return item?.settings.value || null
  },

  getMcpAuthTimeoutSeconds(): string | null {
    return (
      this.configs.find((c) => c.id === CONFIG_KEYS.MCP_AUTH_TIMEOUT_SECONDS)?.settings.value ||
      null
    )
  },

  // Comma-separated hostnames the UI may render <img> sources from in LLM output.
  // Empty (or not yet fetched) means default-deny for every external image.
  getAllowedImageDomains(): string {
    return (
      this.configs.find((c) => c.id === CONFIG_KEYS.ALLOWED_IMAGE_DOMAINS)?.settings.value ?? ''
    )
  },

  // Refreshes configs in place without flipping `isConfigFetched` to false, so mounted views
  // do not flash loading/unmounted states while the updated config is in flight.
  async refreshCustomerConfig() {
    if (refreshCustomerConfigInFlight) {
      return refreshCustomerConfigInFlight
    }

    refreshCustomerConfigInFlight = (async () => {
      try {
        const response = await api.get('v1/config')
        const nextConfigs = (await response.json()) as ConfigItem[]
        if (!Array.isArray(nextConfigs)) {
          throw new TypeError('Invalid config payload')
        }
        this.configs = nextConfigs
        this.isConfigFetched = true
        return this.configs
      } catch (error) {
        console.error('Error refreshing config:', error)
        return this.configs
      } finally {
        refreshCustomerConfigInFlight = null
      }
    })()

    return refreshCustomerConfigInFlight
  },

  async fetchCustomerConfig() {
    if (this.isConfigFetched) {
      return this.configs
    }

    try {
      const response = await api.get('v1/config')
      this.configs = await response.json()
      this.isConfigFetched = true
      return this.configs
    } catch (error) {
      console.error('Error fetching config:', error)
      this.isConfigFetched = true
      return []
    }
  },

  appVersion: APP_VERSION,
  apiVersion: null,
  fileDatasourceMaxUploadCount: DEFAULT_FILE_DATASOURCE_MAX_UPLOAD_COUNT,
  idpManagedEnabled: false,
  isAppInfoLoaded: false,
  appReleases: [],
  viewedAppReleaseVersion: '',
  llmModels: [],
  llmRouters: [],
  llmCatalogModels: [],
  llmCatalogRouters: [],
  projectLlmModels: {},
  projectLlmRouters: {},
  imageGenerationModels: [],
  embeddingModels: [],
  sttModels: [],
  sttModelsLoaded: false,
  selectedSttModel: localStorage.getItem(STT_MODEL_KEY) ?? '',
  speechConfig: {},
  toolFieldDefaults: {},
  toolFieldPlaceholders: {},

  async fetchToolConfigs() {
    try {
      const response = await api.get('v1/tools/configs')
      const data: Array<Record<string, Record<string, unknown>>> = await response.json()
      if (!Array.isArray(data)) return
      const defaults: Record<string, string | boolean> = {}
      const placeholders: Record<string, string> = {}
      for (const entry of data) {
        if (entry == null) continue
        extractConfigEntry(entry, defaults, placeholders)
      }
      this.toolFieldDefaults = defaults
      this.toolFieldPlaceholders = placeholders
    } catch {
      // Non-fatal — form fields fall back to empty / unchecked
    }
  },

  async loadAppInfo() {
    try {
      const response = await api.get('v1/info')
      const data = await response.json()
      this.apiVersion = data.version
      this.description = data.description
      this.fileDatasourceMaxUploadCount = getFileDatasourceMaxUploadCount(
        data.fileDatasourceMaxUploadCount
      )
      this.idpManagedEnabled = data.idpManagedEnabled ?? false
      this.isAppInfoLoaded = true
    } catch (error) {
      console.error('Error loading app info:', error)
    }
  },

  async loadReleaseNotes() {
    this.appReleases = (releaseNotes as RawRelease[]).map(normalizeRelease)
    this.viewedAppReleaseVersion =
      profileSettingsStore.profileSettings?.last_viewed_release_version ?? ''
    try {
      const response = await api.get('v1/deployment-versions')
      const data = await response.json()
      const deployedAtByVersion = new Map<string, string>(
        (data.deployments ?? []).map((d: { version: string; deployedAt: string }) => [
          d.version,
          d.deployedAt,
        ])
      )
      this.appReleases = this.appReleases.map((release) => ({
        ...release,
        date: deployedAtByVersion.get(release.version) ?? release.date,
      }))
    } catch (error) {
      console.error('Error fetching deployment versions:', error)
    }
    return this.appReleases
  },

  async loadSpeechConfig() {
    try {
      const response = await api.get('v1/speech/config')
      const data = await response.json()
      this.speechConfig = data
      return this.speechConfig
    } catch (error) {
      console.error('Failed to fetch speech config:', error)
      return {}
    }
  },

  async setViewedAppVersion(version: string): Promise<void> {
    this.viewedAppReleaseVersion = version
    // Dynamic import avoids a circular dependency with store/user.ts (via utils/api.ts).
    const { userStore } = await import('@/store/user')
    profileSettingsStore
      .saveProfileSettings(userStore.user!.userId, {
        last_viewed_release_version: version,
      })
      .catch((e) => console.error('Failed to save release version', e))
  },

  isAppReleaseNew() {
    return this.viewedAppReleaseVersion !== this.appReleases[0]?.version
  },

  isReleasePopupDisabled() {
    return localStorage.getItem(DISABLE_RELEASE_POPUP_KEY)?.toLowerCase() === 'true'
  },

  isOnboardingCompleted() {
    const settings = profileSettingsStore.profileSettings
    if (settings !== null) {
      return settings.onboarding.completed
    }
    return localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true'
  },

  async completeOnboarding() {
    // Dynamic import avoids a circular dependency with store/user.ts (via utils/api.ts).
    const { userStore } = await import('@/store/user')
    const { userId } = userStore.user!
    const current = profileSettingsStore.profileSettings?.onboarding ?? {
      completed: false,
      completed_flows: [],
      visited_pages: [],
    }
    await profileSettingsStore.saveProfileSettings(userId, {
      onboarding: { ...current, completed: true },
    })
  },

  async getLLMModels() {
    try {
      const response = await api.get('v1/llm_models', ...coreOffApiOptions())
      const data = await response.json()

      const routerEntries = data.filter((model: any) => model.is_router)
      const modelEntries = data.filter((model: any) => !model.is_router)

      appInfoStore.llmModels = modelEntries.map(mapLlmModel)

      appInfoStore.llmRouters = routerEntries.map(mapLlmRouter)

      return appInfoStore.llmModels
    } catch (error) {
      console.error('Failed to fetch LLM models:', error)
      return []
    }
  },

  async getLLMCatalog() {
    try {
      const response = await api.get('v1/llm_models?include_all=true', ...coreOffApiOptions())
      const data = await response.json()
      // Of the entries hidden from web chat, only routers are listed (as CLI only): the hidden
      // models also include image-generation ones, which the web uses through its own picker,
      // so "CLI only" would mislabel them.
      appInfoStore.llmCatalogModels = data
        .filter((model: any) => !model.is_router && model.forbidden_for_web !== true)
        .map(mapLlmModel)
      appInfoStore.llmCatalogRouters = data
        .filter((model: any) => model.is_router)
        .map(mapLlmRouter)
      return { models: appInfoStore.llmCatalogModels, routers: appInfoStore.llmCatalogRouters }
    } catch (error) {
      console.error('Failed to fetch the LLM catalog:', error)
      return { models: [], routers: [] }
    }
  },

  async fetchAdminLLMCatalog(includeAll) {
    const response = await api.get('v1/llm_models', {
      params: { include_all: includeAll, apply_cohort_limit: false },
      skipErrorHandling: true,
    })
    const data = await response.json()
    return {
      models: data
        .filter((model: any) => !model.is_router && model.forbidden_for_web !== true)
        .map(mapLlmModel),
      routers: data.filter((model: any) => model.is_router).map(mapLlmRouter),
    }
  },

  async fetchProjectLLMModels(projectName) {
    if (!projectName) return appInfoStore.getLLMModels()
    const pending = projectLlmModelsInFlight.get(projectName)
    if (pending) return pending

    const request = (async () => {
      try {
        const response = await api.get('v1/llm_models', { params: { project_id: projectName } })
        const data = await response.json()
        appInfoStore.projectLlmModels[projectName] = data.map(mapLlmModel)
        appInfoStore.projectLlmRouters[projectName] = data
          .filter((model: any) => model.is_router)
          .map(mapLlmRouter)
        return appInfoStore.projectLlmModels[projectName]
      } finally {
        projectLlmModelsInFlight.delete(projectName)
      }
    })()
    projectLlmModelsInFlight.set(projectName, request)
    return request
  },

  async getProjectLLMModels(projectName) {
    try {
      return await appInfoStore.fetchProjectLLMModels(projectName)
    } catch (error) {
      console.error('Failed to fetch project LLM models:', error)
      return []
    }
  },

  invalidateProjectLLMModels(projectName) {
    if (projectName) {
      delete appInfoStore.projectLlmModels[projectName]
      delete appInfoStore.projectLlmRouters[projectName]
    } else {
      appInfoStore.projectLlmModels = {}
      appInfoStore.projectLlmRouters = {}
    }
  },

  async getImageGenerationModels() {
    try {
      const response = await api.get('v1/llm_models/image_generation')
      const data = await response.json()

      appInfoStore.imageGenerationModels = data.map(mapLlmModel)
      return appInfoStore.imageGenerationModels
    } catch (error) {
      console.error('Failed to fetch image generation models:', error)
      return []
    }
  },

  async getEmbeddingsModels() {
    try {
      const response = await api.get('v1/embeddings_models', ...coreOffApiOptions())
      const data = await response.json()
      appInfoStore.embeddingModels = data.map((model: any) => ({
        value: model.base_name,
        label: model.label,
        status: model.status ?? 'enabled',
      }))
      return appInfoStore.embeddingModels
    } catch (error) {
      console.error('Failed to fetch embedding models:', error)
      return []
    }
  },

  async getAudioModels() {
    if (appInfoStore.sttModelsLoaded) return appInfoStore.sttModels
    sttModelsRequest ??= fetchAudioModels().finally(() => {
      sttModelsRequest = null
    })
    return sttModelsRequest
  },

  setSelectedSttModel(name: string) {
    appInfoStore.selectedSttModel = name
    localStorage.setItem(STT_MODEL_KEY, name)
  },

  findLLMLabel(value: string, projectName?: string) {
    const projectModels = (projectName && this.projectLlmModels[projectName]) || []
    const match = [...projectModels, ...this.llmModels, ...this.llmRouters].find(
      (option) => option.value === value
    )
    return match ? match.label : value
  },

  findEmbeddingLabel(value: string) {
    const model = this.embeddingModels.find((m) => m.value === value)
    return model ? model.label : value
  },

  toggleQuickActions() {
    const current = localStorage.getItem(QUICK_ACTIONS_COLLAPSED_KEY)
    localStorage.setItem(QUICK_ACTIONS_COLLAPSED_KEY, current === 'true' ? 'false' : 'true')
  },

  isQuickActionsCollapsed() {
    return localStorage.getItem(QUICK_ACTIONS_COLLAPSED_KEY) === 'true'
  },

  getDataSourcesPerPage() {
    return localStorage.getItem(DATASOURCE_PER_PAGE_KEY)
  },

  setDataSourcesPerPage(value: string) {
    if (value) localStorage.setItem(DATASOURCE_PER_PAGE_KEY, value)
  },

  toggleNavigationExpanded() {
    this.navigationExpanded = !this.navigationExpanded
    localStorage.setItem(NAVIGATION_EXPANDED_KEY, this.navigationExpanded.toString())
  },

  setIsNavigationExpanded() {
    this.navigationExpanded = localStorage.getItem(NAVIGATION_EXPANDED_KEY) === 'true'
  },

  toggleSidebar() {
    this.sidebarExpanded = !this.sidebarExpanded
    localStorage.setItem(SIDEBAR_EXPANDED_KEY, this.sidebarExpanded.toString())
  },

  setIsSidebarExpanded() {
    const stored = localStorage.getItem(SIDEBAR_EXPANDED_KEY)
    if (stored) {
      this.sidebarExpanded = stored === 'true'
    }
  },

  setSidebarExpanded(expanded: boolean) {
    this.sidebarExpanded = expanded
    localStorage.setItem(SIDEBAR_EXPANDED_KEY, expanded.toString())
  },

  // The navigation menu and the page sidebar share the screen on mobile, so opening one closes
  // the other.
  setMobileNavigationOpen(open: boolean) {
    this.mobileNavigationOpen = open
    if (open) this.mobileSidebarOpen = false
  },

  setMobileSidebarOpen(open: boolean) {
    this.mobileSidebarOpen = open
    if (open) this.mobileNavigationOpen = false
  },

  // A page sidebar is registered while it is mounted, so the mobile top bar only offers the menu
  // button that opens it on pages that actually have one.
  registerPageSidebar() {
    this.pageSidebarCount += 1

    return () => {
      this.pageSidebarCount -= 1
      if (this.pageSidebarCount === 0) this.mobileSidebarOpen = false
    }
  },
})
