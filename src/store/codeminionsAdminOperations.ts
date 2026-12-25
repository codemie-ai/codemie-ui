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

import { appInfoStore } from '@/store/appInfo'
import { DeadlineError, withDeadline } from '@/store/utils/deadline'
import type {
  ActionOutcome,
  AdminAccess,
  AdminBulkExecuteRequest,
  AdminBulkOperationListResponse,
  AdminBulkOperationQuery,
  AdminBulkOperationResponse,
  AdminBulkOperationsListQuery,
  AdminBulkPreviewRequest,
  AdminBulkPreviewResponse,
  AdminListEnvelope,
  AdminSessionActionResponse,
  AdminSessionItem,
  AdminSessionsFilter,
  AdminSnapshotItem,
  AdminSnapshotsFilter,
} from '@/types/entity/codeminionAdmin'
import api from '@/utils/api'
import { isCodeMinionsEnabled } from '@/utils/featureFlags'
import toaster from '@/utils/toaster'

export const ADMIN_CODEMINIONS_BASE = 'v1/admin/codeminions'
export const ACTIVE_BULK_OPERATION_STORAGE_KEY = 'codemie:codeminions-admin:active-bulk-op'
export const DEFAULT_ADMIN_PAGE = 0
export const DEFAULT_ADMIN_PER_PAGE = 20
export const DEFAULT_BULK_PER_PAGE = 100
export const ADMIN_REQUEST_DEADLINE_MS = 30_000
export const BULK_POLL_INTERVAL_MS = 2_000
export const MAX_BULK_POLL_INTERVAL_MS = 30_000
export const MAX_BULK_POLL_CONSECUTIVE_ERRORS = 5

const REQUEST_OPTIONS = { skipErrorHandling: true } as const

export type AdminAccessStatus = 'idle' | 'loading' | 'ready' | 'forbidden' | 'disabled' | 'error'

export interface CodeMinionsAdminErrorInit {
  status: number
  code?: string | null
  message: string
  details?: unknown
  isAuthExpired?: boolean
  isRedirect?: boolean
  isTimeout?: boolean
}

export class CodeMinionsAdminError extends Error {
  status: number
  code: string | null
  details?: unknown
  isAuthExpired: boolean
  isRedirect: boolean
  isTimeout: boolean

  constructor(init: CodeMinionsAdminErrorInit) {
    super(init.message)
    this.name = 'CodeMinionsAdminError'
    this.status = init.status
    this.code = init.code ?? null
    this.details = init.details
    this.isAuthExpired = Boolean(init.isAuthExpired)
    this.isRedirect = Boolean(init.isRedirect)
    this.isTimeout = Boolean(init.isTimeout)
  }
}

export interface BulkPollErrorState {
  status: number
  code: string | null
  message: string
  isTimeout: boolean
}

export type BulkOutcomeFilter = ActionOutcome | 'all'

export interface AdminBulkState {
  preview: AdminBulkPreviewResponse | null
  activeOperation: AdminBulkOperationResponse | null
  isPolling: boolean
  pollError: BulkPollErrorState | null
  resultsPage: number
  resultsOutcomeFilter: BulkOutcomeFilter
  resultsLoading: boolean
  resultsError: string | null
}

export interface AdminCountsState {
  sessions: number | null
  snapshots: number | null
}

export interface BulkPollingOptions {
  intervalMs?: number
  pauseWhenHidden?: boolean
}

export interface AdminRequestOptions {
  signal?: AbortSignal
}

export interface GetBulkOperationOptions extends AdminRequestOptions {
  silent?: boolean
}

export interface BulkRetryOptions extends BulkPollingOptions {
  reason?: string
}

export interface CodeMinionsAdminOperationsStore {
  access: AdminAccess | null
  accessStatus: AdminAccessStatus
  accessError: string | null
  featureEnabled: boolean | null
  lockedOut: boolean
  authExpired: boolean
  counts: AdminCountsState
  countsVersion: number
  bulk: AdminBulkState

  fetchAccess: () => Promise<AdminAccess>
  listSessions: (
    filters?: AdminSessionsFilter,
    options?: AdminRequestOptions
  ) => Promise<AdminListEnvelope<AdminSessionItem>>
  listSnapshots: (
    filters?: AdminSnapshotsFilter,
    options?: AdminRequestOptions
  ) => Promise<AdminListEnvelope<AdminSnapshotItem>>
  stopSession: (sessionId: string, reason?: string) => Promise<AdminSessionActionResponse>
  revokeSession: (sessionId: string, reason?: string) => Promise<AdminSessionActionResponse>
  deleteSnapshot: (snapshotId: string) => Promise<AdminSnapshotItem>
  previewBulk: (request: AdminBulkPreviewRequest) => Promise<AdminBulkPreviewResponse | null>
  executeBulk: (
    request: AdminBulkExecuteRequest,
    pollingOptions?: BulkPollingOptions
  ) => Promise<AdminBulkOperationResponse>
  listBulkOperations: (
    query?: AdminBulkOperationsListQuery,
    options?: AdminRequestOptions
  ) => Promise<AdminBulkOperationListResponse>
  getBulkOperation: (
    operationId: string,
    query?: AdminBulkOperationQuery,
    options?: GetBulkOperationOptions
  ) => Promise<AdminBulkOperationResponse>
  retryBulkOperation: (
    operationId: string,
    options?: BulkRetryOptions
  ) => Promise<AdminBulkOperationResponse>
  recoverActiveBulkOperation: (
    pollingOptions?: BulkPollingOptions
  ) => Promise<AdminBulkOperationResponse | null>
  setBulkResultsFilter: (outcome: BulkOutcomeFilter) => Promise<AdminBulkOperationResponse | null>
  setBulkResultsPage: (page: number) => Promise<AdminBulkOperationResponse | null>
  startBulkPolling: (operationId: string, options?: BulkPollingOptions) => void
  stopBulkPolling: () => void
  clearBulkState: () => void
  invalidateCounts: () => void
  reset: () => void
}

interface ParsedErrorLike {
  message?: unknown
  code?: unknown
  details?: unknown
}

interface ResponseErrorLike {
  status?: unknown
  type?: unknown
  parsedError?: ParsedErrorLike
  code?: unknown
  message?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object'

const readNonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

const extractErrorCode = (err: ResponseErrorLike): string | null => {
  const parsed = err.parsedError
  const directCode = readNonEmptyString(parsed?.code) ?? readNonEmptyString(err.code)
  if (directCode) return directCode

  if (isRecord(parsed?.details)) {
    return readNonEmptyString(parsed.details.code) ?? readNonEmptyString(parsed.details.reason)
  }
  return null
}

const normalizeAdminError = (error: unknown): CodeMinionsAdminError => {
  if (error instanceof CodeMinionsAdminError) {
    return error
  }

  if (error instanceof DeadlineError) {
    return new CodeMinionsAdminError({
      status: 0,
      code: 'request_timeout',
      message: error.message,
      isTimeout: true,
    })
  }

  if (isRecord(error)) {
    const responseLike = error as ResponseErrorLike
    if (responseLike.type === 'opaqueredirect') {
      return new CodeMinionsAdminError({
        status: 0,
        code: 'auth_redirect',
        message: 'Authentication session expired',
        isAuthExpired: true,
        isRedirect: true,
      })
    }

    const status = typeof responseLike.status === 'number' ? responseLike.status : 0
    const code = extractErrorCode(responseLike)
    const message =
      readNonEmptyString(responseLike.parsedError?.message) ??
      readNonEmptyString(responseLike.message) ??
      (status > 0 ? `Request failed with status ${status}` : 'Request failed')

    return new CodeMinionsAdminError({
      status,
      code,
      message,
      details: responseLike.parsedError?.details,
      isAuthExpired: status === 401,
    })
  }

  return new CodeMinionsAdminError({
    status: 0,
    message: error instanceof Error ? error.message : String(error),
  })
}

const isPendingBulkOperation = (operation: AdminBulkOperationResponse): boolean =>
  operation.counts.pending > 0

export const getAccessScopeKey = (access: AdminAccess | null): string => {
  if (!access) return 'none'
  const projects = [...access.projects]
    .map((p) => `${p.name}:${p.can_write ? '1' : '0'}`)
    .sort((a, b) => a.localeCompare(b))
    .join(',')
  return `${access.read_scope}|${access.write_scope}|${
    access.can_view_unassigned ? '1' : '0'
  }|${projects}`
}

const isDocumentHidden = (pauseWhenHidden: boolean): boolean =>
  pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden'

const buildListParams = <T extends { page?: number; per_page?: number }>(
  filters?: T
): Record<string, unknown> => {
  const params: Record<string, unknown> = {
    page: filters?.page ?? DEFAULT_ADMIN_PAGE,
    per_page: filters?.per_page ?? DEFAULT_ADMIN_PER_PAGE,
  }
  if (!filters) return params

  for (const [key, value] of Object.entries(filters)) {
    if (key === 'page' || key === 'per_page') continue
    if (value !== undefined && value !== null) {
      params[key] = value
    }
  }
  return params
}

const isAbortError = (error: unknown): boolean =>
  (error instanceof DOMException && error.name === 'AbortError') ||
  (error instanceof Error && error.name === 'AbortError')

const readStoredBulkOperationId = (): string | null => {
  try {
    const value = globalThis.sessionStorage?.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)
    return value && value.trim().length > 0 ? value.trim() : null
  } catch {
    return null
  }
}

const writeStoredBulkOperationId = (operationId: string): void => {
  try {
    globalThis.sessionStorage?.setItem(ACTIVE_BULK_OPERATION_STORAGE_KEY, operationId)
  } catch {
    // Restricted browser contexts (e.g. private mode / sandboxed iframe) may block storage.
  }
}

const clearStoredBulkOperationId = (): void => {
  try {
    globalThis.sessionStorage?.removeItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

const isRecoverableBulkMutationError = (error: unknown): boolean => {
  if (isAbortError(error)) return true
  const normalized = normalizeAdminError(error)
  if (normalized.isAuthExpired || normalized.isRedirect) return false
  return normalized.isTimeout || normalized.status === 409 || normalized.status === 0
}

const runWithLinkedDeadline = <T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number,
  message: string,
  externalSignal?: AbortSignal
): Promise<T> => {
  if (!externalSignal) {
    return withDeadline(run, ms, message)
  }

  if (externalSignal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }

  return withDeadline(
    (deadlineSignal) => {
      const combined = new AbortController()
      const onExternalAbort = () => combined.abort()
      const onDeadlineAbort = () => combined.abort()

      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
      deadlineSignal.addEventListener('abort', onDeadlineAbort, { once: true })

      return run(combined.signal).finally(() => {
        externalSignal.removeEventListener('abort', onExternalAbort)
        deadlineSignal.removeEventListener('abort', onDeadlineAbort)
      })
    },
    ms,
    message
  )
}

let accessGeneration = 0
let accessFetchInFlight: Promise<AdminAccess> | null = null
let accessReprobeInFlight: Promise<AdminAccess | null> | null = null
let bulkPollTimer: ReturnType<typeof setTimeout> | null = null
let bulkPollOperationId: string | null = null
let bulkPollInFlight = false
let bulkPollAbortController: AbortController | null = null
let bulkPollIntervalMs = BULK_POLL_INTERVAL_MS
let bulkPollConsecutiveErrors = 0
let bulkPollPauseWhenHidden = true
let bulkPollGeneration = 0
let bulkScopeGeneration = 0
let bulkResultsFetchGen = 0
let visibilityChangeHandler: (() => void) | null = null

const detachVisibilityListener = () => {
  if (visibilityChangeHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityChangeHandler)
  }
  visibilityChangeHandler = null
}

const clearBulkPollTimer = () => {
  if (bulkPollTimer !== null) {
    clearTimeout(bulkPollTimer)
    bulkPollTimer = null
  }
}

const scheduleNextBulkPoll = (generation: number) => {
  clearBulkPollTimer()
  if (generation !== bulkPollGeneration || !bulkPollOperationId) return
  if (isDocumentHidden(bulkPollPauseWhenHidden)) return

  const operationId = bulkPollOperationId
  const delayMs =
    bulkPollConsecutiveErrors > 0
      ? Math.min(MAX_BULK_POLL_INTERVAL_MS, bulkPollIntervalMs * 2 ** bulkPollConsecutiveErrors)
      : bulkPollIntervalMs

  bulkPollTimer = setTimeout(() => {
    bulkPollTimer = null
    executeBulkPollTick(operationId, generation)
  }, delayMs)
}

const resetBulkResultsQuery = () => {
  bulkResultsFetchGen += 1
  codeminionsAdminOperationsStore.bulk.resultsPage = DEFAULT_ADMIN_PAGE
  codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter = 'all'
  codeminionsAdminOperationsStore.bulk.resultsLoading = false
  codeminionsAdminOperationsStore.bulk.resultsError = null
}

const buildActiveBulkOperationQuery = (): AdminBulkOperationQuery => {
  const filter = codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter
  return {
    page: codeminionsAdminOperationsStore.bulk.resultsPage,
    per_page: DEFAULT_BULK_PER_PAGE,
    ...(filter === 'all' ? {} : { outcome: filter }),
  }
}

const clearInMemoryBulkState = () => {
  codeminionsAdminOperationsStore.stopBulkPolling()
  codeminionsAdminOperationsStore.bulk.preview = null
  codeminionsAdminOperationsStore.bulk.activeOperation = null
  codeminionsAdminOperationsStore.bulk.pollError = null
  resetBulkResultsQuery()
}

const clearCachedData = () => {
  codeminionsAdminOperationsStore.counts.sessions = null
  codeminionsAdminOperationsStore.counts.snapshots = null
  codeminionsAdminOperationsStore.countsVersion += 1
  codeminionsAdminOperationsStore.bulk.preview = null
  codeminionsAdminOperationsStore.bulk.activeOperation = null
  codeminionsAdminOperationsStore.bulk.pollError = null
  resetBulkResultsQuery()
}

const applyAuthExpired = () => {
  accessGeneration += 1
  bulkScopeGeneration += 1
  codeminionsAdminOperationsStore.stopBulkPolling()
  clearStoredBulkOperationId()
  codeminionsAdminOperationsStore.authExpired = true
  codeminionsAdminOperationsStore.access = null
  codeminionsAdminOperationsStore.accessError = null
  clearCachedData()
}

const applyDisabledLockout = async () => {
  accessGeneration += 1
  bulkScopeGeneration += 1
  const alreadyDisabled = codeminionsAdminOperationsStore.accessStatus === 'disabled'
  codeminionsAdminOperationsStore.stopBulkPolling()
  clearStoredBulkOperationId()
  codeminionsAdminOperationsStore.access = null
  codeminionsAdminOperationsStore.accessStatus = 'disabled'
  codeminionsAdminOperationsStore.accessError = null
  codeminionsAdminOperationsStore.featureEnabled = false
  codeminionsAdminOperationsStore.lockedOut = true
  clearCachedData()
  if (!alreadyDisabled) {
    try {
      await appInfoStore.refreshCustomerConfig()
    } catch {
      // Customer config refresh failure should not mask the lockout state or original error.
    }
  }
}

const applyForbiddenLockout = () => {
  accessGeneration += 1
  bulkScopeGeneration += 1
  const alreadyForbidden = codeminionsAdminOperationsStore.accessStatus === 'forbidden'
  codeminionsAdminOperationsStore.stopBulkPolling()
  clearStoredBulkOperationId()
  codeminionsAdminOperationsStore.access = null
  codeminionsAdminOperationsStore.accessStatus = 'forbidden'
  codeminionsAdminOperationsStore.accessError = null
  codeminionsAdminOperationsStore.lockedOut = true
  clearCachedData()
  if (!alreadyForbidden) {
    toaster.error('You do not have permission to access CodeMinions administration.')
  }
}

const notifySingleSessionOutcome = (
  action: 'stop' | 'revoke',
  result: AdminSessionActionResponse
): void => {
  const actionLabel = action === 'revoke' ? 'Revoke' : 'Stop'
  if (result.outcome === 'failed') {
    toaster.error(
      `${actionLabel} did not confirm shutdown (${
        result.reason ?? 'failed'
      }). Retry to finish cleanup.`
    )
    return
  }
  if (result.outcome === 'pending') {
    toaster.info(
      `${actionLabel} is pending (${
        result.reason ?? 'in progress'
      }); shutdown is not yet confirmed.`
    )
    return
  }
  if (result.outcome === 'skipped') {
    toaster.info(`${actionLabel} was skipped (${result.reason ?? 'no action needed'}).`)
    return
  }
  toaster.success(
    action === 'revoke' ? 'Session revoked successfully.' : 'Session stopped successfully.'
  )
}

const probeAccess = async (): Promise<AdminAccess> => {
  if (accessFetchInFlight) {
    return accessFetchInFlight
  }

  accessGeneration += 1
  const generation = accessGeneration

  let request: Promise<AdminAccess> | null = null
  request = (async () => {
    try {
      const response = await withDeadline(
        (signal) =>
          api.get(`${ADMIN_CODEMINIONS_BASE}/access`, {
            ...REQUEST_OPTIONS,
            signal,
          }),
        ADMIN_REQUEST_DEADLINE_MS,
        'CodeMinions admin access request timed out'
      )
      const access = (await response.json()) as AdminAccess
      if (generation === accessGeneration) {
        const previousAccess = codeminionsAdminOperationsStore.access
        if (previousAccess && getAccessScopeKey(previousAccess) !== getAccessScopeKey(access)) {
          bulkScopeGeneration += 1
          clearInMemoryBulkState()
          codeminionsAdminOperationsStore.invalidateCounts()
        }
        codeminionsAdminOperationsStore.access = access
        codeminionsAdminOperationsStore.accessStatus = 'ready'
        codeminionsAdminOperationsStore.accessError = null
        codeminionsAdminOperationsStore.featureEnabled = access.feature_enabled
        codeminionsAdminOperationsStore.lockedOut = false
        codeminionsAdminOperationsStore.authExpired = false

        if (!appInfoStore.isConfigFetched || isCodeMinionsEnabled() !== access.feature_enabled) {
          appInfoStore.refreshCustomerConfig().catch(() => {
            // Customer config refresh failure should not block access resolution.
          })
        }
      }
      return access
    } finally {
      if (accessFetchInFlight === request) {
        accessFetchInFlight = null
      }
    }
  })()

  accessFetchInFlight = request
  return request
}

const reprobeAccessOnError = async (): Promise<AdminAccess | null> => {
  if (accessReprobeInFlight) {
    return accessReprobeInFlight
  }

  accessReprobeInFlight = (async () => {
    try {
      return await probeAccess()
    } catch (probeErr) {
      const normalized = normalizeAdminError(probeErr)
      if (normalized.isAuthExpired) {
        applyAuthExpired()
      } else if (normalized.status === 404 || normalized.code === 'codeminions_disabled') {
        await applyDisabledLockout()
      } else if (normalized.status === 403) {
        applyForbiddenLockout()
      }
      return null
    } finally {
      accessReprobeInFlight = null
    }
  })()

  return accessReprobeInFlight
}

const runAdminRequest = async <T>(
  run: (signal: AbortSignal) => Promise<Response>,
  timeoutMessage: string,
  externalSignal?: AbortSignal
): Promise<T> => {
  try {
    const response = await runWithLinkedDeadline(
      run,
      ADMIN_REQUEST_DEADLINE_MS,
      timeoutMessage,
      externalSignal
    )
    return (await response.json()) as T
  } catch (error) {
    if (externalSignal?.aborted || isAbortError(error)) {
      throw error
    }
    const normalized = normalizeAdminError(error)
    if (normalized.isAuthExpired) {
      applyAuthExpired()
    } else if (normalized.code === 'codeminions_disabled') {
      await applyDisabledLockout()
    } else if (normalized.status === 404 || normalized.status === 403) {
      await reprobeAccessOnError()
    }
    throw normalized
  }
}

const attachBulkOperation = (
  operation: AdminBulkOperationResponse,
  pollingOptions?: BulkPollingOptions
): AdminBulkOperationResponse => {
  writeStoredBulkOperationId(operation.operation_id)
  codeminionsAdminOperationsStore.bulk.activeOperation = operation
  codeminionsAdminOperationsStore.featureEnabled = operation.feature_enabled
  codeminionsAdminOperationsStore.bulk.pollError = null

  if (isPendingBulkOperation(operation)) {
    codeminionsAdminOperationsStore.startBulkPolling(operation.operation_id, pollingOptions)
  } else {
    codeminionsAdminOperationsStore.stopBulkPolling()
    codeminionsAdminOperationsStore.invalidateCounts()
  }
  return operation
}

const fetchBulkOperationsListRaw = (
  query?: AdminBulkOperationsListQuery,
  signal?: AbortSignal
): Promise<AdminBulkOperationListResponse> =>
  runAdminRequest<AdminBulkOperationListResponse>(
    (reqSignal) =>
      api.get(`${ADMIN_CODEMINIONS_BASE}/sessions/bulk`, {
        ...REQUEST_OPTIONS,
        params: { active: query?.active ?? true },
        signal: reqSignal,
      }),
    'CodeMinions bulk operations list request timed out',
    signal
  )

const tryRecoverBulkById = async (
  operationId: string,
  pollingOptions: BulkPollingOptions | undefined,
  expectedScopeGen: number
): Promise<{ done: boolean; operation: AdminBulkOperationResponse | null }> => {
  try {
    const recovered = await fetchBulkOperationRaw(operationId)
    if (expectedScopeGen !== bulkScopeGeneration) {
      return { done: true, operation: null }
    }
    return { done: true, operation: attachBulkOperation(recovered, pollingOptions) }
  } catch (error) {
    if (expectedScopeGen !== bulkScopeGeneration) {
      return { done: true, operation: null }
    }
    const normalized = normalizeAdminError(error)
    if (normalized.status === 404 || normalized.status === 403) {
      clearStoredBulkOperationId()
    }
    if (normalized.isAuthExpired || codeminionsAdminOperationsStore.lockedOut) {
      return { done: true, operation: null }
    }
    return { done: false, operation: null }
  }
}

const tryRecoverActiveBulkFromList = async (
  pollingOptions: BulkPollingOptions | undefined,
  expectedScopeGen: number
): Promise<AdminBulkOperationResponse | null> => {
  try {
    const list = await fetchBulkOperationsListRaw({ active: true })
    if (expectedScopeGen !== bulkScopeGeneration) {
      return null
    }
    const latest = Array.isArray(list?.items) ? list.items[0] : undefined
    if (!latest || typeof latest.operation_id !== 'string' || !isRecord(latest.counts)) {
      return null
    }
    return attachBulkOperation(latest, pollingOptions)
  } catch {
    return null
  }
}

const recoverBulkOperationFromServer = async (
  operationId: string | null,
  pollingOptions?: BulkPollingOptions,
  expectedScopeGen: number = bulkScopeGeneration
): Promise<AdminBulkOperationResponse | null> => {
  if (operationId) {
    const byId = await tryRecoverBulkById(operationId, pollingOptions, expectedScopeGen)
    if (byId.done) {
      return byId.operation
    }
  }

  if (expectedScopeGen !== bulkScopeGeneration) {
    return null
  }

  return tryRecoverActiveBulkFromList(pollingOptions, expectedScopeGen)
}

const fetchBulkOperationRaw = (
  operationId: string,
  query?: AdminBulkOperationQuery,
  signal?: AbortSignal
): Promise<AdminBulkOperationResponse> => {
  const params: Record<string, unknown> = {
    page: query?.page ?? DEFAULT_ADMIN_PAGE,
    per_page: query?.per_page ?? DEFAULT_BULK_PER_PAGE,
  }
  if (query?.outcome) {
    params.outcome = query.outcome
  }
  return runAdminRequest<AdminBulkOperationResponse>(
    (reqSignal) =>
      api.get(`${ADMIN_CODEMINIONS_BASE}/sessions/bulk/${encodeURIComponent(operationId)}`, {
        ...REQUEST_OPTIONS,
        params,
        signal: reqSignal,
      }),
    'CodeMinions bulk status request timed out',
    signal
  )
}

const handleBulkPollError = (error: unknown): boolean => {
  const normalized = normalizeAdminError(error)
  codeminionsAdminOperationsStore.bulk.pollError = {
    status: normalized.status,
    code: normalized.code,
    message: normalized.message,
    isTimeout: normalized.isTimeout,
  }
  const isNonRetryableClientError = normalized.status === 400 || normalized.status === 404
  bulkPollConsecutiveErrors += 1
  const shouldStop =
    normalized.isAuthExpired ||
    codeminionsAdminOperationsStore.lockedOut ||
    isNonRetryableClientError ||
    bulkPollConsecutiveErrors >= MAX_BULK_POLL_CONSECUTIVE_ERRORS
  if (shouldStop) {
    codeminionsAdminOperationsStore.stopBulkPolling()
    return false
  }
  return true
}

const finalizeBulkPollTick = (
  generation: number,
  controller: AbortController,
  shouldContinue: boolean
): void => {
  if (generation !== bulkPollGeneration) return
  bulkPollInFlight = false
  if (bulkPollAbortController === controller) {
    bulkPollAbortController = null
  }
  if (shouldContinue && bulkPollOperationId) {
    scheduleNextBulkPoll(generation)
  }
}

const executeBulkPollTick = async (operationId: string, generation: number) => {
  if (bulkPollInFlight || generation !== bulkPollGeneration) return
  if (isDocumentHidden(bulkPollPauseWhenHidden)) return

  const scopeGen = bulkScopeGeneration
  bulkPollInFlight = true
  const controller = new AbortController()
  bulkPollAbortController = controller
  let shouldContinue = true
  try {
    const updated = await fetchBulkOperationRaw(
      operationId,
      buildActiveBulkOperationQuery(),
      controller.signal
    )
    if (generation !== bulkPollGeneration || scopeGen !== bulkScopeGeneration) {
      shouldContinue = false
      return
    }
    codeminionsAdminOperationsStore.bulk.activeOperation = updated
    codeminionsAdminOperationsStore.featureEnabled = updated.feature_enabled
    codeminionsAdminOperationsStore.bulk.pollError = null
    bulkPollConsecutiveErrors = 0
    if (!isPendingBulkOperation(updated)) {
      codeminionsAdminOperationsStore.invalidateCounts()
      shouldContinue = false
      codeminionsAdminOperationsStore.stopBulkPolling()
    }
  } catch (error) {
    if (
      generation !== bulkPollGeneration ||
      scopeGen !== bulkScopeGeneration ||
      controller.signal.aborted ||
      isAbortError(error)
    ) {
      shouldContinue = false
      return
    }
    shouldContinue = handleBulkPollError(error)
  } finally {
    finalizeBulkPollTick(generation, controller, shouldContinue)
  }
}

export const codeminionsAdminOperationsStore: CodeMinionsAdminOperationsStore =
  proxy<CodeMinionsAdminOperationsStore>({
    access: null,
    accessStatus: 'idle',
    accessError: null,
    featureEnabled: null,
    lockedOut: false,
    authExpired: false,
    counts: {
      sessions: null,
      snapshots: null,
    },
    countsVersion: 0,
    bulk: {
      preview: null,
      activeOperation: null,
      isPolling: false,
      pollError: null,
      resultsPage: DEFAULT_ADMIN_PAGE,
      resultsOutcomeFilter: 'all',
      resultsLoading: false,
      resultsError: null,
    },

    async fetchAccess() {
      codeminionsAdminOperationsStore.accessError = null
      if (!accessFetchInFlight && codeminionsAdminOperationsStore.accessStatus === 'idle') {
        codeminionsAdminOperationsStore.accessStatus = 'loading'
      }
      try {
        return await probeAccess()
      } catch (error) {
        const normalized = normalizeAdminError(error)
        if (normalized.isAuthExpired) {
          applyAuthExpired()
        } else if (normalized.status === 404 || normalized.code === 'codeminions_disabled') {
          await applyDisabledLockout()
        } else if (normalized.status === 403) {
          applyForbiddenLockout()
        } else {
          codeminionsAdminOperationsStore.accessStatus = 'error'
          codeminionsAdminOperationsStore.accessError = normalized.message
        }
        throw normalized
      }
    },

    async listSessions(filters, options) {
      const params = buildListParams(filters)
      const envelope = await runAdminRequest<AdminListEnvelope<AdminSessionItem>>(
        (signal) =>
          api.get(`${ADMIN_CODEMINIONS_BASE}/sessions`, {
            ...REQUEST_OPTIONS,
            params,
            signal,
          }),
        'CodeMinions admin sessions request timed out',
        options?.signal
      )
      if (!options?.signal?.aborted) {
        codeminionsAdminOperationsStore.counts.sessions = envelope.total
        codeminionsAdminOperationsStore.featureEnabled = envelope.feature_enabled
      }
      return envelope
    },

    async listSnapshots(filters, options) {
      const params = buildListParams(filters)
      const envelope = await runAdminRequest<AdminListEnvelope<AdminSnapshotItem>>(
        (signal) =>
          api.get(`${ADMIN_CODEMINIONS_BASE}/snapshots`, {
            ...REQUEST_OPTIONS,
            params,
            signal,
          }),
        'CodeMinions admin snapshots request timed out',
        options?.signal
      )
      if (!options?.signal?.aborted) {
        codeminionsAdminOperationsStore.counts.snapshots = envelope.total
        codeminionsAdminOperationsStore.featureEnabled = envelope.feature_enabled
      }
      return envelope
    },

    async stopSession(sessionId, reason) {
      const body = reason ? { reason } : undefined
      const result = await runAdminRequest<AdminSessionActionResponse>(
        (signal) =>
          api.post(
            `${ADMIN_CODEMINIONS_BASE}/sessions/${encodeURIComponent(sessionId)}/stop`,
            body,
            {
              ...REQUEST_OPTIONS,
              signal,
            }
          ),
        'CodeMinions stop session request timed out'
      )
      codeminionsAdminOperationsStore.invalidateCounts()
      notifySingleSessionOutcome('stop', result)
      return result
    },

    async revokeSession(sessionId, reason) {
      const body = reason ? { reason } : undefined
      const result = await runAdminRequest<AdminSessionActionResponse>(
        (signal) =>
          api.post(
            `${ADMIN_CODEMINIONS_BASE}/sessions/${encodeURIComponent(sessionId)}/revoke`,
            body,
            { ...REQUEST_OPTIONS, signal }
          ),
        'CodeMinions revoke session request timed out'
      )
      codeminionsAdminOperationsStore.invalidateCounts()
      notifySingleSessionOutcome('revoke', result)
      return result
    },

    async deleteSnapshot(snapshotId) {
      const result = await runAdminRequest<AdminSnapshotItem>(
        (signal) =>
          api.delete(
            `${ADMIN_CODEMINIONS_BASE}/snapshots/${encodeURIComponent(snapshotId)}`,
            undefined,
            { ...REQUEST_OPTIONS, signal }
          ),
        'CodeMinions delete snapshot request timed out'
      )
      codeminionsAdminOperationsStore.invalidateCounts()
      return result
    },

    async previewBulk(request) {
      const scopeGen = bulkScopeGeneration
      const preview = await runAdminRequest<AdminBulkPreviewResponse>(
        (signal) =>
          api.post(`${ADMIN_CODEMINIONS_BASE}/sessions/bulk/preview`, request, {
            ...REQUEST_OPTIONS,
            signal,
          }),
        'CodeMinions bulk preview request timed out'
      )
      if (scopeGen !== bulkScopeGeneration) {
        return null
      }
      codeminionsAdminOperationsStore.bulk.preview = preview
      codeminionsAdminOperationsStore.featureEnabled = preview.feature_enabled
      return preview
    },

    async executeBulk(request, pollingOptions) {
      const scopeGen = bulkScopeGeneration
      resetBulkResultsQuery()
      writeStoredBulkOperationId(request.operation_id)
      try {
        const operation = await runAdminRequest<AdminBulkOperationResponse>(
          (signal) =>
            api.post(`${ADMIN_CODEMINIONS_BASE}/sessions/bulk/execute`, request, {
              ...REQUEST_OPTIONS,
              signal,
            }),
          'CodeMinions bulk execute request timed out'
        )
        if (scopeGen !== bulkScopeGeneration) {
          return operation
        }
        return attachBulkOperation(operation, pollingOptions)
      } catch (error) {
        if (scopeGen === bulkScopeGeneration && isRecoverableBulkMutationError(error)) {
          const recovered = await recoverBulkOperationFromServer(
            request.operation_id,
            pollingOptions,
            scopeGen
          )
          if (recovered) {
            return recovered
          }
        }
        throw error
      }
    },

    async listBulkOperations(query, options) {
      return fetchBulkOperationsListRaw(query, options?.signal)
    },

    async getBulkOperation(operationId, query, options) {
      const silent = Boolean(options?.silent)
      const scopeGen = bulkScopeGeneration
      bulkResultsFetchGen += 1
      const gen = bulkResultsFetchGen
      if (!silent) {
        codeminionsAdminOperationsStore.bulk.resultsLoading = true
        codeminionsAdminOperationsStore.bulk.resultsError = null
      }
      try {
        const operation = await fetchBulkOperationRaw(operationId, query, options?.signal)
        if (scopeGen !== bulkScopeGeneration || gen !== bulkResultsFetchGen) {
          return operation
        }
        codeminionsAdminOperationsStore.bulk.activeOperation = operation
        codeminionsAdminOperationsStore.featureEnabled = operation.feature_enabled
        if (!isPendingBulkOperation(operation)) {
          codeminionsAdminOperationsStore.invalidateCounts()
        }
        return operation
      } catch (error) {
        if (
          !silent &&
          scopeGen === bulkScopeGeneration &&
          gen === bulkResultsFetchGen &&
          !isAbortError(error)
        ) {
          codeminionsAdminOperationsStore.bulk.resultsError = normalizeAdminError(error).message
        }
        throw error
      } finally {
        if (!silent && gen === bulkResultsFetchGen) {
          codeminionsAdminOperationsStore.bulk.resultsLoading = false
        }
      }
    },

    async retryBulkOperation(operationId, options) {
      const scopeGen = bulkScopeGeneration
      resetBulkResultsQuery()
      writeStoredBulkOperationId(operationId)
      const body = options?.reason ? { reason: options.reason } : {}
      try {
        const operation = await runAdminRequest<AdminBulkOperationResponse>(
          (signal) =>
            api.post(
              `${ADMIN_CODEMINIONS_BASE}/sessions/bulk/${encodeURIComponent(operationId)}/retry`,
              body,
              {
                ...REQUEST_OPTIONS,
                signal,
              }
            ),
          'CodeMinions bulk retry request timed out'
        )
        if (scopeGen !== bulkScopeGeneration) {
          return operation
        }
        return attachBulkOperation(operation, options)
      } catch (error) {
        if (scopeGen === bulkScopeGeneration && isRecoverableBulkMutationError(error)) {
          const recovered = await recoverBulkOperationFromServer(operationId, options, scopeGen)
          if (recovered) {
            return recovered
          }
        }
        throw error
      }
    },

    async recoverActiveBulkOperation(pollingOptions) {
      const scopeGen = bulkScopeGeneration
      resetBulkResultsQuery()
      const targetId =
        readStoredBulkOperationId() ??
        codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id ??
        null
      return recoverBulkOperationFromServer(targetId, pollingOptions, scopeGen)
    },

    async setBulkResultsFilter(outcome) {
      codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter = outcome
      codeminionsAdminOperationsStore.bulk.resultsPage = DEFAULT_ADMIN_PAGE
      const operationId = codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id
      if (!operationId) return null
      return codeminionsAdminOperationsStore.getBulkOperation(
        operationId,
        buildActiveBulkOperationQuery()
      )
    },

    async setBulkResultsPage(page) {
      const nextPage = Math.max(DEFAULT_ADMIN_PAGE, page)
      codeminionsAdminOperationsStore.bulk.resultsPage = nextPage
      const operationId = codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id
      if (!operationId) return null
      return codeminionsAdminOperationsStore.getBulkOperation(
        operationId,
        buildActiveBulkOperationQuery()
      )
    },

    startBulkPolling(operationId, options) {
      const intervalMs = options?.intervalMs ?? BULK_POLL_INTERVAL_MS
      const pauseWhenHidden = options?.pauseWhenHidden ?? true

      codeminionsAdminOperationsStore.stopBulkPolling()

      bulkPollGeneration += 1
      const generation = bulkPollGeneration
      bulkPollOperationId = operationId
      bulkPollIntervalMs = intervalMs
      bulkPollConsecutiveErrors = 0
      bulkPollPauseWhenHidden = pauseWhenHidden
      codeminionsAdminOperationsStore.bulk.isPolling = true

      scheduleNextBulkPoll(generation)

      if (pauseWhenHidden && typeof document !== 'undefined') {
        visibilityChangeHandler = () => {
          if (document.visibilityState === 'visible' && bulkPollOperationId) {
            clearBulkPollTimer()
            executeBulkPollTick(bulkPollOperationId, generation)
          } else if (document.visibilityState === 'hidden') {
            clearBulkPollTimer()
          }
        }
        document.addEventListener('visibilitychange', visibilityChangeHandler)
      }
    },

    stopBulkPolling() {
      bulkPollGeneration += 1
      clearBulkPollTimer()
      detachVisibilityListener()
      if (bulkPollAbortController) {
        bulkPollAbortController.abort()
        bulkPollAbortController = null
      }
      bulkPollOperationId = null
      bulkPollInFlight = false
      bulkPollConsecutiveErrors = 0
      codeminionsAdminOperationsStore.bulk.isPolling = false
    },

    clearBulkState() {
      clearInMemoryBulkState()
      clearStoredBulkOperationId()
    },

    invalidateCounts() {
      codeminionsAdminOperationsStore.counts.sessions = null
      codeminionsAdminOperationsStore.counts.snapshots = null
      codeminionsAdminOperationsStore.countsVersion += 1
    },

    reset() {
      accessGeneration += 1
      bulkScopeGeneration += 1
      codeminionsAdminOperationsStore.stopBulkPolling()
      accessFetchInFlight = null
      accessReprobeInFlight = null
      codeminionsAdminOperationsStore.access = null
      codeminionsAdminOperationsStore.accessStatus = 'idle'
      codeminionsAdminOperationsStore.accessError = null
      codeminionsAdminOperationsStore.featureEnabled = null
      codeminionsAdminOperationsStore.lockedOut = false
      codeminionsAdminOperationsStore.authExpired = false
      codeminionsAdminOperationsStore.counts.sessions = null
      codeminionsAdminOperationsStore.counts.snapshots = null
      codeminionsAdminOperationsStore.countsVersion = 0
      codeminionsAdminOperationsStore.bulk.preview = null
      codeminionsAdminOperationsStore.bulk.activeOperation = null
      codeminionsAdminOperationsStore.bulk.pollError = null
      resetBulkResultsQuery()
    },
  })
