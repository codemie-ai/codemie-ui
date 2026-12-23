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
import { saveAs } from 'file-saver'
import { proxy } from 'valtio'

import { createSharingClient, type SharingClient } from '@/components/sharing/sharingClient'
import { isManager } from '@/pages/applications/hosted/hostedAccess'
import {
  clearHostedUploads,
  discardHostedUpload,
  type HostedProgressListener,
  hostedArtifactKind,
  hostedProtocolHeaders,
  hostedUploadLimits,
  resumeHostedUpload,
  uploadHostedArtifact,
} from '@/store/utils/hostedApplicationUpload'
import {
  type HostedApplication,
  type HostedCapabilities,
  type HostedPage,
  type HostedScope,
  type HostedSharedFilter,
  type HostedStatusFilter,
  type HostedUsage,
  HostedUserError,
  type HostedValidationReport,
  type HostedVersion,
} from '@/types/entity/hostedApplication'
import type { HostedSendRequest, HostedSendResult } from '@/types/entity/hostedSend'
import api, { hostedDownloadFileName, parseContentDispositionFilename } from '@/utils/api'
import { isHostedApplicationsEnabled } from '@/utils/featureFlags'
import {
  downloadKey,
  HOSTED_UUID,
  type HostedLaunchResponse,
  type ValidatedHostedLaunch,
  validateHostedLaunch,
} from '@/utils/hostedApplicationLaunch'

const ROOT = 'v1/hosted-applications'
// What the API also reports while the feature is off: only Platform apps are shown.
const HOSTED_CAPABILITIES_OFF: HostedCapabilities = {
  create: false,
  view: false,
  disabled_reason: 'Custom applications are turned off',
  limits: {},
}
export const HOSTED_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp']
export const HOSTED_COVER_MAX_BYTES = 1024 * 1024
const CATALOG_PAGE_SIZE = 24
const GENERIC_ERROR = 'This action could not be completed. Please try again.'
const NETWORK_ERROR = 'Network error. Check your connection and try again.'
const CATEGORY_GONE = 'This category no longer exists.'
let catalogSequence = 0
let catalogController: AbortController | null = null
let capabilitiesSequence = 0
let capabilitiesRequest: Promise<void> | null = null
let sessionUserId: string | null = null
// Bumped by reset() (another user signed in): responses of the previous session are dropped.
let authenticationEpoch = 0
export const hostedAuthenticationGeneration = () => authenticationEpoch

function requireCurrentAuthentication(epoch: number) {
  if (epoch !== authenticationEpoch) throw new DOMException('Authentication changed', 'AbortError')
}

async function currentJson(response: Promise<Response>, epoch = authenticationEpoch) {
  const body = await (await response).json()
  requireCurrentAuthentication(epoch)
  return body
}

// A response that arrives after another user signed in is dropped.
async function inCurrentAuthentication<T>(run: () => Promise<T>): Promise<T> {
  const epoch = authenticationEpoch
  const result = await run()
  requireCurrentAuthentication(epoch)
  return result
}

/**
 * Whether the server refused a filter (422 INVALID_FILTER). The code is shared by other refusals
 * (a bad version list, a bad page), so only the catalog, when it sent a category, reads it as
 * "the category is gone".
 */
function isInvalidFilter(error: unknown): boolean {
  const parsed = (
    error as { parsedError?: { message?: unknown; details?: { code?: unknown } } } | null
  )?.parsedError
  if (parsed?.details?.code === 'INVALID_FILTER') return true
  return typeof parsed?.message === 'string' && parsed.message.includes('INVALID_FILTER')
}

/**
 * A message that is safe to show: the server's, one written for users (`HostedUserError`) or a
 * network hint. Internal and browser error texts become a generic message.
 */
export function hostedErrorMessage(error: unknown): string {
  if (error instanceof HostedUserError) return error.message
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message))
    return NETWORK_ERROR
  const parsed = (
    error as {
      parsedError?: { message?: unknown; details?: { code?: unknown; fields?: unknown } }
    } | null
  )?.parsedError
  const code = parsed?.details?.code
  if (typeof code === 'string' && ACCESS_CODE_MESSAGES[code]) return ACCESS_CODE_MESSAGES[code]
  const fields = parsed?.details?.fields
  const fieldText = Array.isArray(fields)
    ? fields
        .map((field) => (field as { message?: unknown } | null)?.message)
        .filter((text): text is string => typeof text === 'string' && text.length > 0)
        .map((text) => text.replace(/^Value error, /, ''))
        .join('; ')
    : ''
  const usable = (text: unknown): text is string =>
    typeof text === 'string' && text.length > 0 && text.length <= 500 && text !== 'Unknown error'
  if (usable(fieldText)) return fieldText
  return usable(parsed?.message) ? parsed.message : GENERIC_ERROR
}

/** Download-access refusals by `error.details.code`. */
const ACCESS_CODE_MESSAGES: Record<string, string> = {
  CREATOR_ALREADY_HAS_ACCESS: 'The creator of this application already has full access.',
  APP_SUSPENDED: 'This application is suspended. Download access cannot be allowed.',
}

const DOWNLOAD_UNAVAILABLE = 'The original file is not available for download.'
/** Download refusals by `error.details.code`; only DOWNLOADS_BUSY is worth retrying. */
const DOWNLOAD_CODE_MESSAGES: Record<string, string> = {
  DOWNLOADS_BUSY: 'Downloads are busy right now. Try again in a moment.',
  STORAGE_UNAVAILABLE: DOWNLOAD_UNAVAILABLE,
  CONTENT_UNAVAILABLE: DOWNLOAD_UNAVAILABLE,
  ORIGINAL_MISSING: DOWNLOAD_UNAVAILABLE,
  NO_LIVE_VERSION: 'This application has no live version to download yet.',
  VERSION_NOT_DOWNLOADABLE: 'This version cannot be downloaded.',
}
const EXTENSIONS_BY_CONTENT_TYPE: Record<string, string> = {
  'text/html': '.html',
  'application/zip': '.zip',
}

/** Maps the refusals of the original-file download to messages written for users. */
function downloadErrorMessage(error: unknown): unknown {
  if (!(error instanceof Response)) return error
  const code = (error as { parsedError?: { details?: { code?: unknown } } }).parsedError?.details
    ?.code
  const coded = typeof code === 'string' ? DOWNLOAD_CODE_MESSAGES[code] : undefined
  if (coded) return new HostedUserError(coded)
  if (error.status === 503) return new HostedUserError(DOWNLOAD_UNAVAILABLE)
  if (error.status === 404) return new HostedUserError('This version cannot be downloaded.')
  if (error.status === 403) return new HostedUserError('Hosted applications are not available.')
  if (error.status === 401)
    return new HostedUserError('Your session has expired. Sign in again to download.')
  if (error.status === 429)
    return new HostedUserError('Too many download requests. Try again in a moment.')
  return new HostedUserError('The file could not be downloaded. Try again later.')
}

function protocol(etag?: string, key: string = crypto.randomUUID()) {
  if (!etag) throw new HostedUserError('Reload the current application before saving changes.')
  return {
    headers: hostedProtocolHeaders({ 'If-Match': etag, 'Idempotency-Key': key }),
    skipErrorHandling: true,
  }
}

function replaceItem(store: { items: HostedApplication[] }, updated: HostedApplication) {
  store.items = store.items.map((item) => (item.id === updated.id ? updated : item))
  return updated
}

const idempotent = (key: string) => ({
  headers: hostedProtocolHeaders({ 'Idempotency-Key': key }),
  skipErrorHandling: true,
})

function appPath(id: string) {
  requireCurrentAuthentication(authenticationEpoch)
  if (!HOSTED_UUID.test(id)) throw new Error('Invalid application identifier')
  return ROOT + '/' + id
}

export interface ManagedApplicationsPage {
  items: HostedApplication[]
  nextCursor: string | null
}

export interface HostedShareLink {
  id: string
  token: string
  created_at: string
}

export interface CatalogFilters {
  scope: HostedScope
  q: string
  sort: 'updated_desc' | 'created_desc' | 'name_asc'
  /** Project names; sent as a repeated `project` parameter. */
  project?: string[]
  /** Category ids; sent as a repeated `category` parameter. */
  category?: string[]
  /** Creator display name, matched exactly (as in skills). */
  created_by?: string
  /** My apps only. */
  shared?: HostedSharedFilter
  /** My apps only. */
  status?: HostedStatusFilter
  /** Project tab only: `false` lists project-created apps. */
  is_global?: boolean
}

/** `idle` until requested (and again after a reset), then `loading` → `ready` or `failed`. */
export type HostedCapabilitiesStatus = 'idle' | 'loading' | 'ready' | 'failed'

const defaultFilters = (): CatalogFilters => ({ scope: 'mine', q: '', sort: 'updated_desc' })

/** Results belong to a scope; other filters only narrow them. */
const sameCatalogContext = (a: CatalogFilters, b: CatalogFilters) => a.scope === b.scope

interface HostedApplicationsStore {
  capabilities: HostedCapabilities | null
  capabilitiesStatus: HostedCapabilitiesStatus
  items: HostedApplication[]
  nextCursor: string | null
  filters: CatalogFilters
  loading: boolean
  error: string | null
  usage: HostedUsage | null
  /** Original-file downloads in progress or failed, keyed by `downloadKey`. */
  downloads: Record<string, { loading: boolean; error: string | null }>
  /** Workspace send and managed-app lookup, tracked apart from the catalog's `loading` and `error`. */
  workspaceSend: { loading: boolean; error: string | null }
  managedApplications: { loading: boolean; error: string | null }
  reset(): void
  /** Hosted state belongs to one signed-in person: a different user starts over. */
  followUser(userId: string | null): void
  setFilters(next: CatalogFilters): void
  /**
   * Loads the capabilities once and shares that request with every caller; `reload` asks again.
   * While `features:hostedApplications` is off the hosted API is never called and `view` is false.
   */
  ensureCapabilities(reload?: boolean): Promise<void>
  loadUsage(): Promise<void>
  loadApplications(append?: boolean): Promise<void>
  getApplication(id: string, signal?: AbortSignal): Promise<HostedApplication>
  getThumbnail(id: string, signal: AbortSignal): Promise<Blob | null>
  getDeletionStatus(
    id: string
  ): Promise<{ state: string; remaining_prefixes: number; charged_bytes: number }>
  createApplication(
    body: {
      name: string
      description: string
      project: string
      shared?: boolean
      categories?: string[]
    },
    key?: string
  ): Promise<HostedApplication>
  updateApplication(
    app: HostedApplication,
    body: {
      name?: string
      description?: string
      project?: string
      shared?: boolean
      categories?: string[]
    },
    key?: string
  ): Promise<HostedApplication>
  /** Replaces the owner's custom card cover (PNG, JPEG or WebP up to 1 MiB). */
  uploadCover(app: HostedApplication, file: File, key?: string): Promise<HostedApplication>
  /** Removes the custom cover; the card falls back to its generated initials cover. */
  removeCover(app: HostedApplication, key?: string): Promise<HostedApplication>
  deleteApplication(app: HostedApplication, key?: string): Promise<void>
  /** Puts the application in the marketplace under the given categories. */
  publish(app: HostedApplication, categories: string[], key?: string): Promise<HostedApplication>
  unpublish(app: HostedApplication, key?: string): Promise<HostedApplication>
  /**
   * Named sharing of hosted applications; the share popup and the details page use it as is.
   * A response that arrives after another user signed in is dropped.
   */
  sharing: SharingClient
  getShareLink(id: string): Promise<HostedShareLink | null>
  createShareLink(id: string): Promise<HostedShareLink>
  revokeShareLink(id: string): Promise<null>
  /**
   * Exchanges a share-link token for the application id. Errors are NOT shown as toasts
   * (`skipErrorHandling`), so the caller maps 403/404 itself; a 401 still sends the person to sign
   * in, because that redirect is not part of the toast handling.
   */
  openShareLink(token: string): Promise<string>
  /** Moderator action (admin API); `reason` is required by the backend. */
  security(
    app: HostedApplication,
    action: 'suspend' | 'reinstate',
    reason: string,
    key?: string
  ): Promise<HostedApplication>
  /** ASSUMED CONTRACT (EPMCDME-17250): packs workspace files into a new app or a new version. */
  sendWorkspaceArtifact(body: HostedSendRequest, key: string): Promise<HostedSendResult>
  /** Applications the user manages; separate from the catalog, writes nothing to `items`. */
  listManagedApplications(cursor?: string | null): Promise<ManagedApplicationsPage>
  uploadArtifact(
    app: HostedApplication,
    file: File,
    routing: 'static' | 'spa_history',
    signal: AbortSignal,
    onProgress?: HostedProgressListener
  ): Promise<HostedVersion>
  getVersion(appId: string, versionId: string, signal?: AbortSignal): Promise<HostedVersion>
  listVersionPage(
    appId: string,
    cursor?: string,
    signal?: AbortSignal
  ): Promise<HostedPage<HostedVersion>>
  /** Saves the original file of the live version, or of `versionId` when it is given. */
  downloadOriginal(appId: string, versionId?: string): Promise<void>
  settleDownload(key: string, epoch: number, error: string | null): void
  resumeUpload(
    appId: string,
    version: HostedVersion,
    file: File | null,
    signal: AbortSignal,
    onProgress?: HostedProgressListener
  ): Promise<HostedVersion>
  getValidation(appId: string, versionId: string, offset?: number): Promise<HostedValidationReport>
  configure(
    appId: string,
    version: HostedVersion,
    root: string,
    entry: string,
    routing: 'static' | 'spa_history'
  ): Promise<void>
  versionAction(
    app: HostedApplication,
    version: HostedVersion,
    action: 'select' | 'activate' | 'cancel' | 'retry'
  ): Promise<void>
  /** Launches `versionId` as an owner preview, or the published view when it is not given. */
  issueLaunch(
    appId: string,
    versionId?: string,
    signal?: AbortSignal,
    at?: HostedLaunchAt
  ): Promise<HostedLaunch>
}

/** Where a launch starts: the local page, and for a published view the version it must run. */
export interface HostedLaunchAt {
  /** Path, query and fragment of the first page; null for the application's root. */
  path?: string | null
  /** A published view runs this version, or is refused when it is no longer the active one. */
  publishedVersion?: string | null
}

/** A launch the UI checked, with the version it runs. */
export type HostedLaunch = ValidatedHostedLaunch & { versionId: string }

export const hostedApplicationsStore = proxy<HostedApplicationsStore>({
  capabilities: null,
  capabilitiesStatus: 'idle',
  items: [],
  nextCursor: null,
  filters: defaultFilters(),
  loading: false,
  error: null,
  usage: null,
  downloads: {},
  workspaceSend: { loading: false, error: null },
  managedApplications: { loading: false, error: null },

  reset() {
    clearHostedUploads()
    authenticationEpoch += 1
    catalogSequence += 1
    catalogController?.abort()
    capabilitiesSequence += 1
    capabilitiesRequest = null
    this.capabilities = null
    this.capabilitiesStatus = 'idle'
    this.items = []
    this.nextCursor = null
    this.filters = defaultFilters()
    this.loading = false
    this.error = null
    this.usage = null
    this.downloads = {}
    this.workspaceSend = { loading: false, error: null }
    this.managedApplications = { loading: false, error: null }
  },

  followUser(userId) {
    if (userId === sessionUserId) return
    const previous = sessionUserId
    sessionUserId = userId
    // The first sign-in of this page has nothing to drop.
    if (previous !== null) this.reset()
  },

  setFilters(next) {
    const contextChanged = !sameCatalogContext(this.filters, next)
    this.filters = { ...next }
    // A cursor belongs to the filters that produced it; keep the items but never reuse it.
    this.nextCursor = null
    if (!contextChanged) return
    // Never show results of the previous scope, even if its request is still in flight.
    catalogSequence += 1
    catalogController?.abort()
    catalogController = null
    this.items = []
    this.nextCursor = null
    this.error = null
    this.loading = true
  },

  ensureCapabilities(reload = false) {
    if (!isHostedApplicationsEnabled()) {
      // Turned off in customer config: the hosted API is never called, and a request still in
      // flight from before the switch is ignored.
      capabilitiesSequence += 1
      capabilitiesRequest = null
      if (this.capabilitiesStatus !== 'ready' || this.capabilities?.view !== false) {
        this.capabilities = { ...HOSTED_CAPABILITIES_OFF }
        this.capabilitiesStatus = 'ready'
      }
      return Promise.resolve()
    }
    if (capabilitiesRequest && !reload) return capabilitiesRequest
    capabilitiesSequence += 1
    const sequence = capabilitiesSequence
    const epoch = authenticationEpoch
    const current = () => sequence === capabilitiesSequence && epoch === authenticationEpoch
    this.capabilitiesStatus = 'loading'
    const request = api
      .get(ROOT + '/capabilities', { skipErrorHandling: true })
      .then((response) => response.json())
      .then(
        (capabilities: HostedCapabilities) => {
          if (!current()) return
          this.capabilities = capabilities
          this.capabilitiesStatus = 'ready'
        },
        () => {
          if (!current()) return
          // The next caller (Retry, another page) asks again.
          capabilitiesRequest = null
          this.capabilities = null
          this.capabilitiesStatus = 'failed'
        }
      )
    capabilitiesRequest = request
    return request
  },

  async loadUsage() {
    requireCurrentAuthentication(authenticationEpoch)
    const epoch = authenticationEpoch
    const response = await api.get(ROOT + '/usage', { skipErrorHandling: true })
    const usage = await response.json()
    if (epoch === authenticationEpoch) this.usage = usage
  },

  async loadApplications(append = false) {
    requireCurrentAuthentication(authenticationEpoch)
    if (append && !this.nextCursor) return
    catalogSequence += 1
    const sequence = catalogSequence
    catalogController?.abort()
    catalogController = new AbortController()
    this.loading = true
    this.error = null
    const sentCategory = (this.filters.category?.length ?? 0) > 0
    try {
      const response = await api.get(ROOT, {
        params: {
          ...this.filters,
          cursor: append ? this.nextCursor : undefined,
          limit: CATALOG_PAGE_SIZE,
        },
        signal: catalogController.signal,
        skipErrorHandling: true,
      })
      const page: HostedPage<HostedApplication> = await response.json()
      if (sequence !== catalogSequence) return
      this.items = append ? [...this.items, ...page.items] : page.items
      this.nextCursor = page.next_cursor
    } catch (error) {
      if (sequence === catalogSequence && (error as Error)?.name !== 'AbortError')
        // Asked for a category the server no longer has: the one INVALID_FILTER the catalog can cause.
        this.error =
          sentCategory && isInvalidFilter(error) ? CATEGORY_GONE : hostedErrorMessage(error)
    } finally {
      if (sequence === catalogSequence) this.loading = false
    }
  },

  async getDeletionStatus(id) {
    return currentJson(api.get(appPath(id) + '/deletion-status', { skipErrorHandling: true }))
  },

  async getThumbnail(id, signal) {
    const epoch = authenticationEpoch
    requireCurrentAuthentication(epoch)
    if (signal.aborted) throw new DOMException('Canceled', 'AbortError')
    const response = await api.get(appPath(id) + '/thumbnail', { signal, skipErrorHandling: true })
    requireCurrentAuthentication(epoch)
    if (response.status === 204) return null
    const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!HOSTED_COVER_TYPES.includes(type)) throw new Error('Application preview is unavailable.')
    const blob = await response.blob()
    requireCurrentAuthentication(epoch)
    if (signal.aborted) throw new DOMException('Canceled', 'AbortError')
    if (blob.size > HOSTED_COVER_MAX_BYTES)
      throw new Error('Application preview exceeds its limit.')
    return blob
  },

  async getApplication(id, signal) {
    return currentJson(api.get(appPath(id), { skipErrorHandling: true, signal }))
  },

  async createApplication(body, key = crypto.randomUUID()) {
    requireCurrentAuthentication(authenticationEpoch)
    return currentJson(api.post(ROOT, body, idempotent(key)))
  },

  async sendWorkspaceArtifact(body, key) {
    requireCurrentAuthentication(authenticationEpoch)
    if (!this.capabilities?.create)
      throw new HostedUserError('Sending is unavailable right now. Reload the page and try again.')
    this.workspaceSend = { loading: true, error: null }
    try {
      return await currentJson(api.post(`${ROOT}/workspace-sends`, body, idempotent(key)))
    } catch (error) {
      this.workspaceSend.error = hostedErrorMessage(error)
      throw error
    } finally {
      this.workspaceSend.loading = false
    }
  },

  async listManagedApplications(cursor) {
    requireCurrentAuthentication(authenticationEpoch)
    this.managedApplications = { loading: true, error: null }
    try {
      const page: HostedPage<HostedApplication> = await currentJson(
        api.get(ROOT, {
          params: { scope: 'mine', sort: 'name_asc', limit: 100, cursor: cursor ?? undefined },
          skipErrorHandling: true,
        })
      )
      return { items: page.items.filter(isManager), nextCursor: page.next_cursor }
    } catch (error) {
      this.managedApplications.error = hostedErrorMessage(error)
      throw error
    } finally {
      this.managedApplications.loading = false
    }
  },

  async updateApplication(app, body, key) {
    const epoch = authenticationEpoch
    const updated = await (await api.patch(appPath(app.id), body, protocol(app.etag, key))).json()
    requireCurrentAuthentication(epoch)
    this.items = this.items.map((item) => (item.id === updated.id ? updated : item))
    return updated
  },

  async uploadCover(app, file, key) {
    const epoch = authenticationEpoch
    requireCurrentAuthentication(epoch)
    if (!HOSTED_COVER_TYPES.includes(file.type) || !file.size || file.size > HOSTED_COVER_MAX_BYTES)
      throw new HostedUserError('Choose a PNG, JPEG, or WebP image up to 1 MiB.')
    const { headers, skipErrorHandling } = protocol(app.etag, key)
    const response = await api.putBinary(appPath(app.id) + '/cover', file, {
      headers: { ...headers, 'Content-Type': file.type },
      skipErrorHandling,
    })
    const updated: HostedApplication = await response.json()
    requireCurrentAuthentication(epoch)
    this.items = this.items.map((item) => (item.id === updated.id ? updated : item))
    return updated
  },

  async removeCover(app, key) {
    const epoch = authenticationEpoch
    const updated: HostedApplication = await currentJson(
      api.delete(appPath(app.id) + '/cover', undefined, protocol(app.etag, key)),
      epoch
    )
    this.items = this.items.map((item) => (item.id === updated.id ? updated : item))
    return updated
  },

  async deleteApplication(app, key) {
    const epoch = authenticationEpoch
    await api.delete(appPath(app.id), undefined, protocol(app.etag, key))
    requireCurrentAuthentication(epoch)
    this.items = this.items.filter((item) => item.id !== app.id)
  },

  async publish(app, categories, key) {
    return replaceItem(
      this,
      await currentJson(
        api.post(appPath(app.id) + '/marketplace/publish', { categories }, protocol(app.etag, key))
      )
    )
  },

  async unpublish(app, key) {
    return replaceItem(
      this,
      await currentJson(
        api.post(appPath(app.id) + '/marketplace/unpublish', {}, protocol(app.etag, key))
      )
    )
  },

  sharing: createSharingClient(appPath, {
    guard: inCurrentAuthentication,
    downloadAccess: true,
  }),

  async getShareLink(id) {
    const body = await currentJson(
      api.get(appPath(id) + '/share-link', { skipErrorHandling: true })
    )
    return body.link ?? null
  },

  async createShareLink(id) {
    const body = await currentJson(
      api.post(appPath(id) + '/share-link', {}, { skipErrorHandling: true })
    )
    return body.link
  },

  async revokeShareLink(id) {
    const epoch = authenticationEpoch
    await api.delete(appPath(id) + '/share-link', undefined, { skipErrorHandling: true })
    requireCurrentAuthentication(epoch)
    return null
  },

  async openShareLink(token) {
    requireCurrentAuthentication(authenticationEpoch)
    const body = await currentJson(
      api.post(ROOT + '/share-links/open', { token }, { skipErrorHandling: true })
    )
    return body.app_id
  },

  async security(app, action, reason, key) {
    requireCurrentAuthentication(authenticationEpoch)
    if (!HOSTED_UUID.test(app.id)) throw new Error('Invalid application identifier')
    return replaceItem(
      this,
      await currentJson(
        api.post(
          `v1/admin/hosted-applications/${app.id}/security/${action}`,
          { reason },
          protocol(app.etag, key)
        )
      )
    )
  },

  async uploadArtifact(app, file, routing, signal, onProgress) {
    const epoch = authenticationEpoch
    const kind = hostedArtifactKind(file.name)
    const limits = hostedUploadLimits(this.capabilities)
    const maximum = kind === 'zip' ? limits.zipBytes : limits.htmlBytes
    if (!this.capabilities?.create)
      throw new HostedUserError('Uploads are unavailable right now. Reload the page and try again.')
    if (!kind || !file.size || file.size > maximum)
      throw new HostedUserError('Choose an HTML file or static ZIP within the upload limit.')
    return uploadHostedArtifact(
      app,
      file,
      routing,
      signal,
      () => requireCurrentAuthentication(epoch),
      onProgress,
      limits
    )
  },

  async resumeUpload(appId, version, file, signal, onProgress) {
    const epoch = authenticationEpoch
    return resumeHostedUpload(
      appId,
      version,
      file,
      signal,
      () => requireCurrentAuthentication(epoch),
      { onProgress, limits: hostedUploadLimits(this.capabilities) }
    )
  },

  async getVersion(appId, versionId, signal) {
    if (!HOSTED_UUID.test(versionId)) throw new Error('Invalid version identifier')
    return currentJson(
      api.get(appPath(appId) + '/versions/' + versionId, { signal, skipErrorHandling: true })
    )
  },

  settleDownload(key, epoch, error) {
    if (epoch !== authenticationEpoch || !this.downloads[key]) return
    if (error) this.downloads[key] = { loading: false, error }
    else delete this.downloads[key]
  },

  async downloadOriginal(appId, versionId) {
    if (versionId && !HOSTED_UUID.test(versionId)) throw new Error('Invalid version identifier')
    const epoch = authenticationEpoch
    const key = downloadKey(appId, versionId)
    if (this.downloads[key]?.loading) return
    const path = appPath(appId) + (versionId ? '/versions/' + versionId : '') + '/original'
    this.downloads[key] = { loading: true, error: null }
    try {
      const response = await api.get(path, { skipErrorHandling: true })
      const blob = await response.blob()
      requireCurrentAuthentication(epoch)
      saveAs(
        blob,
        hostedDownloadFileName(
          parseContentDispositionFilename(response.headers.get('content-disposition'))
        ) ??
          (versionId ?? appId) +
            (EXTENSIONS_BY_CONTENT_TYPE[
              (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
            ] ?? '')
      )
    } catch (error) {
      const failure = downloadErrorMessage(error)
      this.settleDownload(key, epoch, failure instanceof Error ? failure.message : GENERIC_ERROR)
      throw failure
    }
    this.settleDownload(key, epoch, null)
  },

  async listVersionPage(appId, cursor, signal) {
    return currentJson(
      api.get(appPath(appId) + '/versions', { params: { cursor }, signal, skipErrorHandling: true })
    )
  },

  async getValidation(appId, versionId, offset = 0) {
    return currentJson(
      api.get(appPath(appId) + '/versions/' + versionId + '/validation', {
        params: { offset },
        skipErrorHandling: true,
      })
    )
  },

  async configure(appId, version, root, entry, routing) {
    await api.put(
      appPath(appId) + '/versions/' + version.id + '/configuration',
      {
        site_root: root,
        entrypoint_path: entry,
        routing_mode: routing,
        candidate_manifest_digest: version.candidate_manifest_digest,
        configuration_revision: version.configuration_revision,
      },
      protocol(version.etag)
    )
  },

  async versionAction(app, version, action) {
    if (action === 'select' || action === 'activate') {
      await api.post(
        appPath(app.id) + '/' + (action === 'select' ? 'select-version' : 'activate'),
        { version_id: version.id },
        protocol(app.etag)
      )
    } else {
      await api.post(
        appPath(app.id) + '/versions/' + version.id + '/' + action,
        {},
        protocol(version.etag)
      )
      if (action === 'cancel') discardHostedUpload(app.id, version.id)
    }
  },

  async issueLaunch(appId, versionId, signal, at) {
    const epoch = authenticationEpoch
    const expected = versionId ?? at?.publishedVersion ?? null
    const response: HostedLaunchResponse = await (
      await api.post(
        appPath(appId) + '/launch',
        {
          purpose: versionId ? 'owner_preview' : 'published_view',
          version_id: expected,
          path: at?.path ?? null,
        },
        { skipErrorHandling: true, signal }
      )
    ).json()
    requireCurrentAuthentication(epoch)
    if (expected && response.version_id !== expected)
      throw new HostedUserError('The application version changed. Reload and try again.')
    return {
      ...validateHostedLaunch(response, window.location.origin),
      versionId: response.version_id,
    }
  },
})
