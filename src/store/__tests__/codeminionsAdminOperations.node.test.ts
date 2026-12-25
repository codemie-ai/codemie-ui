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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  ACTIVE_BULK_OPERATION_STORAGE_KEY,
  ADMIN_REQUEST_DEADLINE_MS,
  BULK_POLL_INTERVAL_MS,
  CodeMinionsAdminError,
  codeminionsAdminOperationsStore,
  getAccessScopeKey,
} from '@/store/codeminionsAdminOperations'
import type {
  AdminAccess,
  AdminBulkOperationResponse,
  AdminBulkPreviewResponse,
  AdminListEnvelope,
  AdminSessionActionResponse,
  AdminSessionItem,
  AdminSnapshotItem,
} from '@/types/entity/codeminionAdmin'
import toaster from '@/utils/toaster'

const { mockGet, mockPost, mockDelete, mockRefreshCustomerConfig, mockAppInfoStore } = vi.hoisted(
  () => {
    const refreshCustomerConfig = vi.fn()
    return {
      mockGet: vi.fn(),
      mockPost: vi.fn(),
      mockDelete: vi.fn(),
      mockRefreshCustomerConfig: refreshCustomerConfig,
      mockAppInfoStore: {
        isConfigFetched: true,
        configs: [{ id: 'features:codeminions', settings: { enabled: true } }],
        refreshCustomerConfig: (...args: unknown[]) => refreshCustomerConfig(...args),
      },
    }
  }
)

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/store/appInfo', () => ({
  appInfoStore: mockAppInfoStore,
}))

const jsonResponse = (data: unknown) => ({
  ok: true,
  status: 200,
  type: 'basic',
  json: () => Promise.resolve(data),
})

const apiErrorResponse = (
  status: number,
  body: { message?: string; code?: string; details?: Record<string, unknown> } = {}
) => ({
  ok: false,
  status,
  type: 'basic',
  parsedError: {
    message: body.message ?? `HTTP ${status}`,
    code: body.code,
    details: body.details,
  },
})

const opaqueRedirectResponse = () => ({
  ok: false,
  status: 0,
  type: 'opaqueredirect',
})

const createMemoryStorage = () => {
  const data = new Map<string, string>()
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key)
    }),
    clear: vi.fn(() => {
      data.clear()
    }),
  }
}

const sampleAccess: AdminAccess = {
  read_scope: 'global',
  write_scope: 'global',
  projects: [{ name: 'alpha', display_name: 'Alpha', can_write: true }],
  codeminions: [{ id: 'cm-1', name: 'Builder' }],
  show_nav_entry: true,
  can_read: true,
  can_write: true,
  can_bulk_all: true,
  can_view_unassigned: true,
  can_manage_unassigned: true,
  feature_enabled: true,
}

const sampleSession: AdminSessionItem = {
  id: 'sess-1',
  project: 'alpha',
  project_name: 'Alpha',
  assistant_id: 'cm-1',
  codeminion_name: 'Builder',
  initiator_id: 'user-1',
  initiator_name: 'Alice',
  initiator_email: 'alice@example.com',
  status: 'working',
  state: 'work',
  revoked: false,
  revoked_at: null,
  stop_reason: null,
  shutdown_confirmed: false,
  created_at: '2026-12-23T10:00:00Z',
  updated_at: '2026-12-23T10:05:00Z',
  continue_until: null,
  latest_snapshot_state: 'ready',
  latest_snapshot_reason: 'suspend',
  can_stop: true,
  can_revoke: true,
}

const sampleSnapshot: AdminSnapshotItem = {
  id: 'snap-1',
  session_id: 'sess-1',
  project: 'alpha',
  project_name: 'Alpha',
  assistant_id: 'cm-1',
  codeminion_name: 'Builder',
  initiator_id: 'user-1',
  initiator_name: 'Alice',
  initiator_email: 'alice@example.com',
  taken_at: '2026-12-23T10:00:00Z',
  reason: 'suspend',
  state: 'ready',
  tag_name: 'tag-1',
  uid: 'uid-1',
  template_name: 'tpl-1',
  can_delete: true,
}

describe('codeminionsAdminOperationsStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
    mockRefreshCustomerConfig.mockResolvedValue([])
    mockAppInfoStore.isConfigFetched = true
    mockAppInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }]
    codeminionsAdminOperationsStore.reset()
  })

  afterEach(() => {
    codeminionsAdminOperationsStore.stopBulkPolling()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('GET /v1/admin/codeminions/access', () => {
    it('loads access on 200 with skipErrorHandling and updates store state', async () => {
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))

      const result = await codeminionsAdminOperationsStore.fetchAccess()

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/access',
        expect.objectContaining({ skipErrorHandling: true, signal: expect.any(AbortSignal) })
      )
      expect(result).toEqual(sampleAccess)
      expect(codeminionsAdminOperationsStore.access).toEqual(sampleAccess)
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('ready')
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(false)
      expect(codeminionsAdminOperationsStore.featureEnabled).toBe(true)
    })

    it('marks authExpired on 401 from /access', async () => {
      mockGet.mockRejectedValueOnce(apiErrorResponse(401, { message: 'Unauthorized' }))

      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toMatchObject({
        status: 401,
        isAuthExpired: true,
      })

      expect(codeminionsAdminOperationsStore.authExpired).toBe(true)
      expect(codeminionsAdminOperationsStore.access).toBeNull()
      expect(mockRefreshCustomerConfig).not.toHaveBeenCalled()
    })

    it('locks out as forbidden on 403 from /access without refreshing customer config', async () => {
      mockGet.mockRejectedValueOnce(
        apiErrorResponse(403, { code: 'not_admin', message: 'Forbidden' })
      )

      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toMatchObject({
        status: 403,
        code: 'not_admin',
      })

      expect(codeminionsAdminOperationsStore.access).toBeNull()
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('forbidden')
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(true)
      expect(mockRefreshCustomerConfig).not.toHaveBeenCalled()
    })

    it('locks out as disabled on 404 from /access, clears cache, and refreshes customer config', async () => {
      codeminionsAdminOperationsStore.counts.sessions = 5
      codeminionsAdminOperationsStore.counts.snapshots = 3
      mockGet.mockRejectedValueOnce(apiErrorResponse(404, { message: 'Not found' }))

      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toMatchObject({
        status: 404,
      })

      expect(codeminionsAdminOperationsStore.access).toBeNull()
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('disabled')
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(true)
      expect(codeminionsAdminOperationsStore.counts.sessions).toBeNull()
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBeNull()
      expect(mockRefreshCustomerConfig).toHaveBeenCalledTimes(1)
    })

    it('locks out as forbidden when /access re-probe returns 403 after a 403 action error', async () => {
      codeminionsAdminOperationsStore.access = sampleAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      mockPost.mockRejectedValueOnce(apiErrorResponse(403, { message: 'Forbidden' }))
      mockGet.mockRejectedValueOnce(apiErrorResponse(403, { message: 'Forbidden' }))

      await expect(codeminionsAdminOperationsStore.stopSession('sess-1')).rejects.toMatchObject({
        status: 403,
      })

      expect(codeminionsAdminOperationsStore.accessStatus).toBe('forbidden')
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(true)
      expect(codeminionsAdminOperationsStore.access).toBeNull()
    })

    it('deduplicates in-flight fetchAccess and prevents stale 200 from overwriting newer lockout', async () => {
      let resolveFirst!: (val: ReturnType<typeof jsonResponse>) => void
      mockGet.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          })
      )

      const firstPromise = codeminionsAdminOperationsStore.fetchAccess()
      const dedupedPromise = codeminionsAdminOperationsStore.fetchAccess()
      expect(mockGet).toHaveBeenCalledTimes(1)

      codeminionsAdminOperationsStore.reset()
      resolveFirst(jsonResponse(sampleAccess))
      await Promise.all([firstPromise, dedupedPromise])

      expect(codeminionsAdminOperationsStore.access).toBeNull()
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('idle')
    })
  })

  describe('0-indexed list endpoints', () => {
    it('lists sessions with default page=0 and per_page=20 and updates cached count', async () => {
      const envelope: AdminListEnvelope<AdminSessionItem> = {
        items: [sampleSession],
        total: 42,
        page: 0,
        per_page: 20,
        total_pages: 3,
        feature_enabled: true,
      }
      mockGet.mockResolvedValueOnce(jsonResponse(envelope))

      const result = await codeminionsAdminOperationsStore.listSessions({
        project: 'alpha',
        status: 'working',
        revoked: false,
      })

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions',
        expect.objectContaining({
          skipErrorHandling: true,
          params: {
            page: 0,
            per_page: 20,
            project: 'alpha',
            status: 'working',
            revoked: false,
          },
          signal: expect.any(AbortSignal),
        })
      )
      expect(result).toEqual(envelope)
      expect(codeminionsAdminOperationsStore.counts.sessions).toBe(42)
      expect(codeminionsAdminOperationsStore.featureEnabled).toBe(true)
    })

    it('lists snapshots with default page=0 and per_page=20 and updates cached count', async () => {
      const envelope: AdminListEnvelope<AdminSnapshotItem> = {
        items: [sampleSnapshot],
        total: 11,
        page: 0,
        per_page: 20,
        total_pages: 1,
        feature_enabled: false,
      }
      mockGet.mockResolvedValueOnce(jsonResponse(envelope))

      const result = await codeminionsAdminOperationsStore.listSnapshots({
        project: 'alpha',
        state: 'ready',
      })

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/snapshots',
        expect.objectContaining({
          skipErrorHandling: true,
          params: {
            page: 0,
            per_page: 20,
            project: 'alpha',
            state: 'ready',
          },
          signal: expect.any(AbortSignal),
        })
      )
      expect(result).toEqual(envelope)
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBe(11)
      expect(codeminionsAdminOperationsStore.featureEnabled).toBe(false)
    })
  })

  describe('single actions (stop, revoke, delete) and error code preservation', () => {
    it('stops a session and invalidates cached counts', async () => {
      codeminionsAdminOperationsStore.counts.sessions = 4
      const versionBefore = codeminionsAdminOperationsStore.countsVersion
      const payload: AdminSessionActionResponse = {
        action: 'stop',
        outcome: 'pending',
        reason: 'stop_in_progress',
        shutdown_confirmed: false,
        retryable: true,
        session: { ...sampleSession, status: 'stopping', state: 'stopping' },
      }
      mockPost.mockResolvedValueOnce(jsonResponse(payload))

      const result = await codeminionsAdminOperationsStore.stopSession('sess/1')

      expect(mockPost).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/sess%2F1/stop',
        undefined,
        expect.objectContaining({ skipErrorHandling: true, signal: expect.any(AbortSignal) })
      )
      expect(result).toEqual(payload)
      expect(codeminionsAdminOperationsStore.counts.sessions).toBeNull()
      expect(codeminionsAdminOperationsStore.countsVersion).toBe(versionBefore + 1)
    })

    it('revokes a session and invalidates cached counts', async () => {
      const payload: AdminSessionActionResponse = {
        action: 'revoke',
        outcome: 'completed',
        reason: null,
        shutdown_confirmed: true,
        retryable: false,
        session: {
          ...sampleSession,
          status: 'stopped',
          state: 'stopped',
          revoked: true,
          shutdown_confirmed: true,
        },
      }
      mockPost.mockResolvedValueOnce(jsonResponse(payload))

      const result = await codeminionsAdminOperationsStore.revokeSession('sess-1')

      expect(mockPost).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/sess-1/revoke',
        undefined,
        expect.objectContaining({ skipErrorHandling: true, signal: expect.any(AbortSignal) })
      )
      expect(result).toEqual(payload)
    })

    it('deletes a snapshot returning AdminSnapshotItem and invalidates cached counts', async () => {
      codeminionsAdminOperationsStore.counts.snapshots = 2
      const payload: AdminSnapshotItem = {
        ...sampleSnapshot,
        state: 'deleted',
        can_delete: false,
      }
      mockDelete.mockResolvedValueOnce(jsonResponse(payload))

      const result = await codeminionsAdminOperationsStore.deleteSnapshot('snap-1')

      expect(mockDelete).toHaveBeenCalledWith(
        'v1/admin/codeminions/snapshots/snap-1',
        undefined,
        expect.objectContaining({ skipErrorHandling: true, signal: expect.any(AbortSignal) })
      )
      expect(result).toEqual(payload)
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBeNull()
    })

    it.each([
      [409, 'conflict', 'Snapshot state conflict'],
      [503, 'provider_unavailable', 'CodeMinions provider is unavailable'],
      [503, 'delete_failed', 'Snapshot deletion failed'],
    ])('preserves literal code and message for %i (%s) errors', async (status, code, message) => {
      mockDelete.mockRejectedValueOnce(
        apiErrorResponse(status, {
          message,
          details: { code },
        })
      )

      let caught: unknown
      try {
        await codeminionsAdminOperationsStore.deleteSnapshot('snap-1')
      } catch (err) {
        caught = err
      }

      expect(caught).toBeInstanceOf(CodeMinionsAdminError)
      expect(caught).toMatchObject({ status, code, message })
      expect(mockGet).not.toHaveBeenCalled()
    })

    it('preserves literal 403 error without locking out when /access re-probe succeeds', async () => {
      codeminionsAdminOperationsStore.access = sampleAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      mockPost.mockRejectedValueOnce(
        apiErrorResponse(403, {
          message: 'Access denied',
          details: { code: 'forbidden' },
        })
      )
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))

      await expect(codeminionsAdminOperationsStore.revokeSession('sess-1')).rejects.toMatchObject({
        status: 403,
        code: 'forbidden',
        message: 'Access denied',
      })

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/access',
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(false)
      expect(mockRefreshCustomerConfig).not.toHaveBeenCalled()
    })
  })

  describe('auth expiry (opaqueredirect and 401)', () => {
    it('sets authExpired and stops bulk polling on opaqueredirect', async () => {
      mockGet.mockRejectedValueOnce(opaqueRedirectResponse())

      await expect(codeminionsAdminOperationsStore.listSessions()).rejects.toMatchObject({
        isAuthExpired: true,
        isRedirect: true,
      })

      expect(codeminionsAdminOperationsStore.authExpired).toBe(true)
    })

    it('sets authExpired on 401 from list endpoint without probing /access', async () => {
      mockGet.mockRejectedValueOnce(apiErrorResponse(401, { message: 'Session expired' }))

      await expect(codeminionsAdminOperationsStore.listSnapshots()).rejects.toMatchObject({
        status: 401,
        isAuthExpired: true,
      })

      expect(codeminionsAdminOperationsStore.authExpired).toBe(true)
      expect(mockGet).toHaveBeenCalledTimes(1)
    })
  })

  describe('404 -> /access re-probe lockout contract', () => {
    it('does NOT lock out on a bare 404 when /access re-probe still returns 200', async () => {
      codeminionsAdminOperationsStore.access = sampleAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.counts.snapshots = 7

      mockDelete.mockRejectedValueOnce(
        apiErrorResponse(404, {
          message: 'Snapshot not found',
          details: { code: 'not_found' },
        })
      )
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))

      await expect(
        codeminionsAdminOperationsStore.deleteSnapshot('snap-999')
      ).rejects.toMatchObject({
        status: 404,
        code: 'not_found',
        message: 'Snapshot not found',
      })

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/access',
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(false)
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBe(7)
      expect(mockRefreshCustomerConfig).not.toHaveBeenCalled()
    })

    it('locks out, clears cache, and calls appInfoStore.refreshCustomerConfig when /access re-probe returns 404', async () => {
      codeminionsAdminOperationsStore.access = sampleAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.counts.sessions = 9
      codeminionsAdminOperationsStore.counts.snapshots = 3

      mockGet
        .mockRejectedValueOnce(apiErrorResponse(404, { message: 'Not found' }))
        .mockRejectedValueOnce(apiErrorResponse(404, { message: 'Not found' }))

      await expect(codeminionsAdminOperationsStore.listSessions()).rejects.toMatchObject({
        status: 404,
      })

      expect(mockGet).toHaveBeenNthCalledWith(
        1,
        'v1/admin/codeminions/sessions',
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(mockGet).toHaveBeenNthCalledWith(
        2,
        'v1/admin/codeminions/access',
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(codeminionsAdminOperationsStore.lockedOut).toBe(true)
      expect(codeminionsAdminOperationsStore.access).toBeNull()
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('disabled')
      expect(codeminionsAdminOperationsStore.counts.sessions).toBeNull()
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBeNull()
      expect(mockRefreshCustomerConfig).toHaveBeenCalledTimes(1)
    })
  })

  describe('bulk workflow: /sessions/bulk/preview -> execute -> single-flight poll -> retry', () => {
    it('previews, executes, polls GET /sessions/bulk/{operation_id} while counts.pending > 0, and retries', async () => {
      vi.useFakeTimers()

      const preview: AdminBulkPreviewResponse = {
        operation_id: 'op-123',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        eligible_count: 2,
        ineligible_count: 1,
      }
      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-123',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 1, pending: 1, skipped: 0, failed: 0 },
        results: [
          {
            session_id: 'sess-1',
            outcome: 'completed',
            reason: null,
            shutdown_confirmed: true,
            retryable: false,
            status: 'stopped',
            revoked: false,
          },
          {
            session_id: 'sess-2',
            outcome: 'pending',
            reason: 'stop_in_progress',
            shutdown_confirmed: false,
            retryable: true,
            status: 'stopping',
            revoked: false,
          },
        ],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      const failedOp: AdminBulkOperationResponse = {
        ...pendingOp,
        counts: { completed: 1, pending: 0, skipped: 0, failed: 1 },
        results: [
          pendingOp.results[0],
          {
            session_id: 'sess-2',
            outcome: 'failed',
            reason: 'shutdown_timeout',
            shutdown_confirmed: false,
            retryable: true,
            status: 'stopping',
            revoked: false,
          },
        ],
      }
      const retriedOp: AdminBulkOperationResponse = {
        ...pendingOp,
        counts: { completed: 2, pending: 0, skipped: 0, failed: 0 },
        results: [
          pendingOp.results[0],
          {
            session_id: 'sess-2',
            outcome: 'completed',
            reason: null,
            shutdown_confirmed: true,
            retryable: false,
            status: 'stopped',
            revoked: false,
          },
        ],
      }

      mockPost.mockResolvedValueOnce(jsonResponse(preview))
      const previewResult = await codeminionsAdminOperationsStore.previewBulk({
        action: 'stop',
        scope: 'selected',
        session_ids: ['sess-1', 'sess-2', 'sess-3'],
      })
      expect(mockPost).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk/preview',
        { action: 'stop', scope: 'selected', session_ids: ['sess-1', 'sess-2', 'sess-3'] },
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(previewResult).toEqual(preview)
      expect(codeminionsAdminOperationsStore.bulk.preview).toEqual(preview)

      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet.mockResolvedValueOnce(jsonResponse(failedOp))

      const execResult = await codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-123',
      })
      expect(mockPost).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk/execute',
        { operation_id: 'op-123' },
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(execResult).toEqual(pendingOp)
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toEqual(pendingOp)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-123',
        expect.objectContaining({
          skipErrorHandling: true,
          params: { page: 0, per_page: 100 },
          signal: expect.any(AbortSignal),
        })
      )
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toEqual(failedOp)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)

      mockPost.mockResolvedValueOnce(jsonResponse(retriedOp))
      const retryResult = await codeminionsAdminOperationsStore.retryBulkOperation('op-123')
      expect(mockPost).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-123/retry',
        {},
        expect.objectContaining({ skipErrorHandling: true })
      )
      expect(retryResult).toEqual(retriedOp)
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toEqual(retriedOp)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
    })

    it('restarts polling when retryBulkOperation returns pending targets and stops on 401', async () => {
      vi.useFakeTimers()

      const pendingRetry: AdminBulkOperationResponse = {
        operation_id: 'op-retry-async',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 1, pending: 1, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      mockPost.mockResolvedValueOnce(jsonResponse(pendingRetry))
      mockGet.mockRejectedValueOnce(apiErrorResponse(401, { message: 'Unauthorized' }))

      await codeminionsAdminOperationsStore.retryBulkOperation('op-retry-async')
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)

      expect(codeminionsAdminOperationsStore.authExpired).toBe(true)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
    })

    it('aborts in-flight poll on clearBulkState so stale poll cannot resurrect dismissed panel', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-stale',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 0, pending: 2, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      const doneOp: AdminBulkOperationResponse = {
        ...pendingOp,
        counts: { completed: 2, pending: 0, skipped: 0, failed: 0 },
      }

      let observedSignal: AbortSignal | undefined
      let resolvePoll!: (val: ReturnType<typeof jsonResponse>) => void
      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet.mockImplementationOnce((_url: string, opts?: { signal?: AbortSignal }) => {
        observedSignal = opts?.signal
        return new Promise((resolve) => {
          resolvePoll = resolve
        })
      })

      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-stale' })
      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)
      expect(mockGet).toHaveBeenCalledTimes(1)

      codeminionsAdminOperationsStore.clearBulkState()
      expect(observedSignal?.aborted).toBe(true)

      resolvePoll(jsonResponse(doneOp))
      await vi.advanceTimersByTimeAsync(0)

      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()
    })

    it('stops polling immediately on non-retryable 404 poll error when /access stays 200', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-missing',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 0, pending: 1, skipped: 0, failed: 0 },
        results: [],
        total_results: 1,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet
        .mockRejectedValueOnce(apiErrorResponse(404, { message: 'Bulk operation not found' }))
        .mockResolvedValueOnce(jsonResponse(sampleAccess))

      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-missing' })
      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)

      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
      expect(codeminionsAdminOperationsStore.bulk.pollError?.status).toBe(404)

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS * 5)
      expect(mockGet).toHaveBeenCalledTimes(2)
    })

    it('enforces single-flight polling so overlapping ticks never fire concurrent GETs', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-sf',
        action: 'revoke',
        scope: 'all',
        feature_enabled: true,
        counts: { completed: 0, pending: 5, skipped: 0, failed: 0 },
        results: [],
        total_results: 5,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      const doneOp: AdminBulkOperationResponse = {
        ...pendingOp,
        counts: { completed: 5, pending: 0, skipped: 0, failed: 0 },
      }

      let resolveFirstPoll!: (value: ReturnType<typeof jsonResponse>) => void
      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstPoll = resolve
          })
      )

      await codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-sf',
      })

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS * 3)
      expect(mockGet).toHaveBeenCalledTimes(1)

      resolveFirstPoll(jsonResponse(doneOp))
      await vi.advanceTimersByTimeAsync(0)

      expect(codeminionsAdminOperationsStore.bulk.activeOperation?.counts.completed).toBe(5)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
    })

    it('pauses bulk polling when document is hidden and resumes when visible', async () => {
      vi.useFakeTimers()

      let visibilityState: 'visible' | 'hidden' = 'hidden'
      const listeners = new Map<string, Set<() => void>>()
      vi.stubGlobal('document', {
        get visibilityState() {
          return visibilityState
        },
        addEventListener: (event: string, cb: () => void) => {
          if (!listeners.has(event)) listeners.set(event, new Set())
          listeners.get(event)?.add(cb)
        },
        removeEventListener: (event: string, cb: () => void) => {
          listeners.get(event)?.delete(cb)
        },
      })

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-vis',
        action: 'revoke',
        scope: 'filtered',
        feature_enabled: true,
        counts: { completed: 0, pending: 2, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      const doneOp: AdminBulkOperationResponse = {
        ...pendingOp,
        counts: { completed: 2, pending: 0, skipped: 0, failed: 0 },
      }

      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet.mockResolvedValueOnce(jsonResponse(doneOp))

      await codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-vis',
      })

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS * 3)
      expect(mockGet).not.toHaveBeenCalled()

      visibilityState = 'visible'
      for (const cb of listeners.get('visibilitychange') ?? []) {
        cb()
      }
      await vi.advanceTimersByTimeAsync(0)

      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(codeminionsAdminOperationsStore.bulk.activeOperation?.counts.completed).toBe(2)
    })

    it('aborts a stalled bulk poll at the 30_000 ms deadline via withDeadline', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-timeout',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 0, pending: 2, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      let observedSignal: AbortSignal | undefined
      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      mockGet.mockImplementationOnce((_url: string, options?: { signal?: AbortSignal }) => {
        observedSignal = options?.signal
        return new Promise(() => {
          // Never resolves — simulates hung backend
        })
      })

      await codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-timeout',
      })

      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)
      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(observedSignal?.aborted).toBe(false)

      await vi.advanceTimersByTimeAsync(ADMIN_REQUEST_DEADLINE_MS)

      expect(observedSignal?.aborted).toBe(true)
      expect(codeminionsAdminOperationsStore.bulk.pollError).toBeTruthy()
      expect(codeminionsAdminOperationsStore.bulk.pollError?.isTimeout).toBe(true)
    })
  })

  describe('AR-2: bulk operation persistence and reload/timeout recovery', () => {
    it('lists active bulk operations via GET /v1/admin/codeminions/sessions/bulk with active=true by default', async () => {
      const op: AdminBulkOperationResponse = {
        operation_id: 'op-active-1',
        action: 'stop',
        scope: 'filtered',
        feature_enabled: true,
        counts: { completed: 1, pending: 2, skipped: 0, failed: 0 },
        results: [],
        total_results: 3,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      mockGet.mockResolvedValueOnce(jsonResponse({ items: [op] }))

      const result = await codeminionsAdminOperationsStore.listBulkOperations()

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk',
        expect.objectContaining({
          skipErrorHandling: true,
          params: { active: true },
          signal: expect.any(AbortSignal),
        })
      )
      expect(result.items).toEqual([op])
    })

    it('persists operation_id to sessionStorage BEFORE executeBulk resolves', async () => {
      const storage = createMemoryStorage()
      vi.stubGlobal('sessionStorage', storage)

      let storedBeforeResolve: string | null = null
      mockPost.mockImplementationOnce(async () => {
        storedBeforeResolve = storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)
        return jsonResponse({
          operation_id: 'op-pre-persist',
          action: 'stop',
          scope: 'selected',
          feature_enabled: true,
          counts: { completed: 1, pending: 0, skipped: 0, failed: 0 },
          results: [],
          total_results: 1,
          page: 0,
          per_page: 100,
          total_pages: 1,
        } satisfies AdminBulkOperationResponse)
      })

      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-pre-persist' })

      expect(storedBeforeResolve).toBe('op-pre-persist')
      expect(storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBe('op-pre-persist')
    })

    it('recovers via GET /bulk/{operation_id} when executeBulk times out and starts polling', async () => {
      vi.useFakeTimers()
      const storage = createMemoryStorage()
      vi.stubGlobal('sessionStorage', storage)

      const recoveredOp: AdminBulkOperationResponse = {
        operation_id: 'op-timed-out',
        action: 'revoke',
        scope: 'all',
        feature_enabled: true,
        counts: { completed: 5, pending: 10, skipped: 0, failed: 0 },
        results: [],
        total_results: 15,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockPost.mockImplementationOnce(
        () =>
          new Promise(() => {
            // hangs until deadline
          })
      )
      mockGet.mockResolvedValueOnce(jsonResponse(recoveredOp))

      const executePromise = codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-timed-out',
      })
      await vi.advanceTimersByTimeAsync(ADMIN_REQUEST_DEADLINE_MS)

      const result = await executePromise
      expect(result.operation_id).toBe('op-timed-out')
      expect(codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id).toBe(
        'op-timed-out'
      )
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
      expect(storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBe('op-timed-out')
    })

    it('falls back to GET /bulk?active=true when executeBulk hits 409 and GET /bulk/{id} fails', async () => {
      const storage = createMemoryStorage()
      vi.stubGlobal('sessionStorage', storage)

      const fallbackOp: AdminBulkOperationResponse = {
        operation_id: 'op-fallback-1',
        action: 'stop',
        scope: 'filtered',
        feature_enabled: true,
        counts: { completed: 2, pending: 0, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockPost.mockRejectedValueOnce(apiErrorResponse(409, { message: 'Already executed' }))
      mockGet
        .mockRejectedValueOnce(apiErrorResponse(500, { message: 'Temporary error' }))
        .mockResolvedValueOnce(jsonResponse({ items: [fallbackOp] }))

      const result = await codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-409',
      })

      expect(result.operation_id).toBe('op-fallback-1')
      expect(storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBe('op-fallback-1')
      expect(codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id).toBe(
        'op-fallback-1'
      )
    })

    it('recovers via GET /bulk/{operation_id} when retryBulkOperation fails with network error', async () => {
      const storage = createMemoryStorage()
      vi.stubGlobal('sessionStorage', storage)

      const recoveredOp: AdminBulkOperationResponse = {
        operation_id: 'op-retry-net',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 1, pending: 1, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockPost.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      mockGet.mockResolvedValueOnce(jsonResponse(recoveredOp))

      const result = await codeminionsAdminOperationsStore.retryBulkOperation('op-retry-net')

      expect(result.operation_id).toBe('op-retry-net')
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
    })

    it('recoverActiveBulkOperation clears stale 404 storage ID and falls back to GET /bulk?active=true', async () => {
      const storage = createMemoryStorage()
      storage.setItem(ACTIVE_BULK_OPERATION_STORAGE_KEY, 'op-stale-404')
      vi.stubGlobal('sessionStorage', storage)

      const activeOp: AdminBulkOperationResponse = {
        operation_id: 'op-server-active',
        action: 'revoke',
        scope: 'filtered',
        feature_enabled: true,
        counts: { completed: 0, pending: 3, skipped: 0, failed: 0 },
        results: [],
        total_results: 3,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockGet
        .mockRejectedValueOnce(apiErrorResponse(404, { message: 'Not found' }))
        // reprobeAccessOnError runs on 404
        .mockResolvedValueOnce(jsonResponse(sampleAccess))
        .mockResolvedValueOnce(jsonResponse({ items: [activeOp] }))

      const recovered = await codeminionsAdminOperationsStore.recoverActiveBulkOperation()

      expect(storage.removeItem).toHaveBeenCalledWith(ACTIVE_BULK_OPERATION_STORAGE_KEY)
      expect(recovered?.operation_id).toBe('op-server-active')
      expect(storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBe('op-server-active')
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
    })

    it('clearBulkState removes the stored operation_id from sessionStorage', async () => {
      const storage = createMemoryStorage()
      storage.setItem(ACTIVE_BULK_OPERATION_STORAGE_KEY, 'op-dismissed')
      vi.stubGlobal('sessionStorage', storage)

      codeminionsAdminOperationsStore.clearBulkState()

      expect(storage.removeItem).toHaveBeenCalledWith(ACTIVE_BULK_OPERATION_STORAGE_KEY)
      expect(storage.getItem(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBeNull()
    })

    it('recoverActiveBulkOperation refreshes in-memory activeOperation and restarts polling when storage is empty', async () => {
      const storage = createMemoryStorage()
      vi.stubGlobal('sessionStorage', storage)

      const stalePendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-in-memory',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        counts: { completed: 0, pending: 2, skipped: 0, failed: 0 },
        results: [],
        total_results: 2,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }
      const refreshedOp: AdminBulkOperationResponse = {
        ...stalePendingOp,
        counts: { completed: 1, pending: 1, skipped: 0, failed: 0 },
      }

      codeminionsAdminOperationsStore.bulk.activeOperation = stalePendingOp
      codeminionsAdminOperationsStore.stopBulkPolling()
      mockGet.mockResolvedValueOnce(jsonResponse(refreshedOp))

      const recovered = await codeminionsAdminOperationsStore.recoverActiveBulkOperation()

      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-in-memory',
        expect.any(Object)
      )
      expect(recovered?.counts.completed).toBe(1)
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
    })
  })

  describe('AR-7: bulk results filter and pagination preserved across polling', () => {
    it('setBulkResultsFilter and setBulkResultsPage fetch with outcome/page and poller preserves them', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-filter-poll',
        action: 'stop',
        scope: 'all',
        feature_enabled: true,
        counts: { completed: 100, pending: 100, skipped: 0, failed: 45 },
        results: [],
        total_results: 245,
        page: 0,
        per_page: 100,
        total_pages: 3,
      }

      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-filter-poll' })

      expect(codeminionsAdminOperationsStore.bulk.resultsPage).toBe(0)
      expect(codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter).toBe('all')

      mockGet.mockResolvedValueOnce(
        jsonResponse({ ...pendingOp, total_results: 45, page: 0, total_pages: 1 })
      )
      await codeminionsAdminOperationsStore.setBulkResultsFilter('failed')

      expect(codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter).toBe('failed')
      expect(codeminionsAdminOperationsStore.bulk.resultsPage).toBe(0)
      expect(mockGet).toHaveBeenLastCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-filter-poll',
        expect.objectContaining({
          params: { page: 0, per_page: 100, outcome: 'failed' },
        })
      )

      mockGet.mockResolvedValueOnce(
        jsonResponse({ ...pendingOp, total_results: 245, page: 2, total_pages: 3 })
      )
      await codeminionsAdminOperationsStore.setBulkResultsPage(2)

      expect(codeminionsAdminOperationsStore.bulk.resultsPage).toBe(2)
      expect(mockGet).toHaveBeenLastCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-filter-poll',
        expect.objectContaining({
          params: { page: 2, per_page: 100, outcome: 'failed' },
        })
      )

      // Next 2s poll tick MUST preserve page=2 and outcome='failed'
      mockGet.mockResolvedValueOnce(
        jsonResponse({
          ...pendingOp,
          counts: { completed: 200, pending: 0, skipped: 0, failed: 45 },
          page: 2,
        })
      )
      await vi.advanceTimersByTimeAsync(BULK_POLL_INTERVAL_MS)

      expect(mockGet).toHaveBeenLastCalledWith(
        'v1/admin/codeminions/sessions/bulk/op-filter-poll',
        expect.objectContaining({
          params: { page: 2, per_page: 100, outcome: 'failed' },
        })
      )

      codeminionsAdminOperationsStore.clearBulkState()
      expect(codeminionsAdminOperationsStore.bulk.resultsPage).toBe(0)
      expect(codeminionsAdminOperationsStore.bulk.resultsOutcomeFilter).toBe('all')
    })

    it('tracks resultsLoading and resultsError for interactive getBulkOperation calls without flickering on silent or background poll', async () => {
      vi.useFakeTimers()

      const pendingOp: AdminBulkOperationResponse = {
        operation_id: 'op-loading-state',
        action: 'stop',
        scope: 'all',
        feature_enabled: true,
        counts: { completed: 10, pending: 5, skipped: 0, failed: 2 },
        results: [],
        total_results: 17,
        page: 0,
        per_page: 100,
        total_pages: 1,
      }

      mockPost.mockResolvedValueOnce(jsonResponse(pendingOp))
      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-loading-state' })

      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(false)
      expect(codeminionsAdminOperationsStore.bulk.resultsError).toBeNull()

      // Interactive filter fetch toggles resultsLoading true -> false
      let resolveFilter!: (value: ReturnType<typeof jsonResponse>) => void
      mockGet.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFilter = resolve
        })
      )
      const filterPromise = codeminionsAdminOperationsStore.setBulkResultsFilter('failed')
      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(true)
      expect(codeminionsAdminOperationsStore.bulk.resultsError).toBeNull()

      resolveFilter(jsonResponse({ ...pendingOp, total_results: 2 }))
      await filterPromise
      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(false)
      expect(codeminionsAdminOperationsStore.bulk.resultsError).toBeNull()

      // Interactive page fetch failure records resultsError and resets resultsLoading
      mockGet.mockRejectedValueOnce(apiErrorResponse(503, { message: 'Results page unavailable' }))
      await expect(codeminionsAdminOperationsStore.setBulkResultsPage(1)).rejects.toBeInstanceOf(
        CodeMinionsAdminError
      )
      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(false)
      expect(codeminionsAdminOperationsStore.bulk.resultsError).toBe('Results page unavailable')

      // Silent getBulkOperation does NOT flicker resultsLoading
      let resolveSilent!: (value: ReturnType<typeof jsonResponse>) => void
      mockGet.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSilent = resolve
        })
      )
      const silentPromise = codeminionsAdminOperationsStore.getBulkOperation(
        'op-loading-state',
        undefined,
        { silent: true }
      )
      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(false)
      resolveSilent(jsonResponse(pendingOp))
      await silentPromise
      expect(codeminionsAdminOperationsStore.bulk.resultsLoading).toBe(false)
    })
  })

  describe('AR-8: single source of truth for access error and live flag-flip sync', () => {
    it('triggers refreshCustomerConfig when /access feature_enabled flips true -> false', async () => {
      mockAppInfoStore.isConfigFetched = true
      mockAppInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } }]
      mockGet.mockResolvedValueOnce(jsonResponse({ ...sampleAccess, feature_enabled: false }))

      await codeminionsAdminOperationsStore.fetchAccess()

      expect(mockRefreshCustomerConfig).toHaveBeenCalledTimes(1)
    })

    it('triggers refreshCustomerConfig when /access feature_enabled flips false -> true', async () => {
      mockAppInfoStore.isConfigFetched = true
      mockAppInfoStore.configs = [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } }]
      mockGet.mockResolvedValueOnce(jsonResponse({ ...sampleAccess, feature_enabled: true }))

      await codeminionsAdminOperationsStore.fetchAccess()

      expect(mockRefreshCustomerConfig).toHaveBeenCalledTimes(1)
    })

    it('triggers refreshCustomerConfig when appInfoStore.isConfigFetched is false', async () => {
      mockAppInfoStore.isConfigFetched = false
      mockAppInfoStore.configs = []
      mockGet.mockResolvedValueOnce(jsonResponse({ ...sampleAccess, feature_enabled: true }))

      await codeminionsAdminOperationsStore.fetchAccess()

      expect(mockRefreshCustomerConfig).toHaveBeenCalledTimes(1)
    })

    it('stores accessError on unexpected /access failure and clears it on recovery', async () => {
      mockGet.mockRejectedValueOnce(apiErrorResponse(500, { message: 'Backend unavailable' }))

      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toBeInstanceOf(
        CodeMinionsAdminError
      )
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('error')
      expect(codeminionsAdminOperationsStore.accessError).toBe('Backend unavailable')

      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()
      expect(codeminionsAdminOperationsStore.accessStatus).toBe('ready')
      expect(codeminionsAdminOperationsStore.accessError).toBeNull()
    })
  })

  describe('store-owned operator toasts', () => {
    it('emits forbidden toast once per 403 lockout transition and suppresses duplicates', async () => {
      mockGet.mockRejectedValueOnce(apiErrorResponse(403, { message: 'Forbidden' }))
      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toBeInstanceOf(
        CodeMinionsAdminError
      )
      expect(toaster.error).toHaveBeenCalledTimes(1)
      expect(toaster.error).toHaveBeenCalledWith(
        'You do not have permission to access CodeMinions administration.'
      )

      // Repeated 403 while already forbidden must not emit a duplicate toast
      mockGet.mockRejectedValueOnce(apiErrorResponse(403, { message: 'Forbidden' }))
      await expect(codeminionsAdminOperationsStore.fetchAccess()).rejects.toBeInstanceOf(
        CodeMinionsAdminError
      )
      expect(toaster.error).toHaveBeenCalledTimes(1)
    })

    it('emits store toasts for stopSession and revokeSession outcomes (failed, pending, skipped, completed)', async () => {
      const makeActionResponse = (
        action: 'stop' | 'revoke',
        outcome: AdminSessionActionResponse['outcome'],
        reason: string | null = null
      ): AdminSessionActionResponse => ({
        action,
        outcome,
        reason,
        shutdown_confirmed: outcome === 'completed' || outcome === 'skipped',
        retryable: outcome === 'failed' || outcome === 'pending',
        session: sampleSession,
      })

      mockPost.mockResolvedValueOnce(
        jsonResponse(makeActionResponse('stop', 'failed', 'provider_unavailable'))
      )
      await codeminionsAdminOperationsStore.stopSession('sess-1')
      expect(toaster.error).toHaveBeenCalledWith(
        expect.stringContaining('Stop did not confirm shutdown (provider_unavailable)')
      )

      mockPost.mockResolvedValueOnce(
        jsonResponse(makeActionResponse('stop', 'pending', 'stop_in_progress'))
      )
      await codeminionsAdminOperationsStore.stopSession('sess-1')
      expect(toaster.info).toHaveBeenCalledWith(
        expect.stringContaining('Stop is pending (stop_in_progress)')
      )

      mockPost.mockResolvedValueOnce(
        jsonResponse(makeActionResponse('revoke', 'skipped', 'already_revoked'))
      )
      await codeminionsAdminOperationsStore.revokeSession('sess-1')
      expect(toaster.info).toHaveBeenCalledWith(
        expect.stringContaining('Revoke was skipped (already_revoked)')
      )

      mockPost.mockResolvedValueOnce(jsonResponse(makeActionResponse('revoke', 'completed')))
      await codeminionsAdminOperationsStore.revokeSession('sess-1')
      expect(toaster.success).toHaveBeenCalledWith(expect.stringContaining('Session revoked'))
    })
  })

  describe('access scope narrowing bulk cache invalidation and in-flight guards', () => {
    const narrowedAccess: AdminAccess = {
      ...sampleAccess,
      read_scope: 'project',
      write_scope: 'project',
      can_bulk_all: false,
      can_view_unassigned: false,
      can_manage_unassigned: false,
    }

    const makeBulkOp = (id: string, pending = 0): AdminBulkOperationResponse => ({
      operation_id: id,
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      counts: { completed: 1, pending, skipped: 0, failed: 0 },
      results: [],
      total_results: 1 + pending,
      page: 0,
      per_page: 100,
      total_pages: 1,
    })

    it('clears cached bulk state and stops polling when access scope changes, but preserves state when unchanged', async () => {
      const storageData = new Map<string, string>()
      vi.stubGlobal('sessionStorage', {
        getItem: (key: string) => storageData.get(key) ?? null,
        setItem: (key: string, val: string) => {
          storageData.set(key, val)
        },
        removeItem: (key: string) => {
          storageData.delete(key)
        },
      })

      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()
      expect(getAccessScopeKey(sampleAccess)).not.toBe(getAccessScopeKey(narrowedAccess))

      mockPost.mockResolvedValueOnce(jsonResponse(makeBulkOp('op-scope-1', 2)))
      await codeminionsAdminOperationsStore.executeBulk({ operation_id: 'op-scope-1' })
      codeminionsAdminOperationsStore.bulk.preview = {
        operation_id: 'op-scope-1',
        action: 'stop',
        scope: 'all',
        feature_enabled: true,
        eligible_count: 3,
        ineligible_count: 0,
      }
      codeminionsAdminOperationsStore.bulk.resultsError = 'Transient error'
      codeminionsAdminOperationsStore.counts.sessions = 12
      codeminionsAdminOperationsStore.counts.snapshots = 7
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)

      // Same scope re-probe keeps cached bulk state and counts intact
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()
      expect(codeminionsAdminOperationsStore.bulk.activeOperation?.operation_id).toBe('op-scope-1')
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
      expect(codeminionsAdminOperationsStore.counts.sessions).toBe(12)
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBe(7)

      // Narrowed scope re-probe clears in-memory bulk state, resets counts, and stops polling, keeping sessionStorage for re-validation
      mockGet.mockResolvedValueOnce(jsonResponse(narrowedAccess))
      await codeminionsAdminOperationsStore.fetchAccess()
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.preview).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.resultsError).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
      expect(codeminionsAdminOperationsStore.counts.sessions).toBeNull()
      expect(codeminionsAdminOperationsStore.counts.snapshots).toBeNull()
      expect(storageData.get(ACTIVE_BULK_OPERATION_STORAGE_KEY)).toBe('op-scope-1')
    })

    it('returns null from previewBulk when access scope narrows while preview is in flight', async () => {
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      let resolvePreview!: (val: ReturnType<typeof jsonResponse>) => void
      mockPost.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePreview = resolve
          })
      )

      const previewPromise = codeminionsAdminOperationsStore.previewBulk({
        action: 'revoke',
        scope: 'all',
      })

      mockGet.mockResolvedValueOnce(jsonResponse(narrowedAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      resolvePreview(
        jsonResponse({
          operation_id: 'op-stale-preview',
          action: 'revoke',
          scope: 'all',
          feature_enabled: true,
          eligible_count: 42,
          ineligible_count: 3,
        } satisfies AdminBulkPreviewResponse)
      )

      const result = await previewPromise
      expect(result).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.preview).toBeNull()
    })

    it('drops stale in-flight getBulkOperation, executeBulk, and retryBulkOperation responses after scope narrows', async () => {
      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      // 1) In-flight getBulkOperation
      let resolveGetBulk!: (val: ReturnType<typeof jsonResponse>) => void
      mockGet.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveGetBulk = resolve
          })
      )
      const getBulkPromise = codeminionsAdminOperationsStore.getBulkOperation('op-stale-get')

      // Narrow scope while getBulkOperation is in flight
      mockGet.mockResolvedValueOnce(jsonResponse(narrowedAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      resolveGetBulk(jsonResponse(makeBulkOp('op-stale-get')))
      await getBulkPromise
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()

      // 2) In-flight executeBulk
      let resolveExec!: (val: ReturnType<typeof jsonResponse>) => void
      mockPost.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveExec = resolve
          })
      )
      const execPromise = codeminionsAdminOperationsStore.executeBulk({
        operation_id: 'op-stale-exec',
      })

      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      resolveExec(jsonResponse(makeBulkOp('op-stale-exec', 1)))
      await execPromise
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)

      // 3) In-flight retryBulkOperation
      let resolveRetry!: (val: ReturnType<typeof jsonResponse>) => void
      mockPost.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve
          })
      )
      const retryPromise = codeminionsAdminOperationsStore.retryBulkOperation('op-stale-retry')

      mockGet.mockResolvedValueOnce(jsonResponse(narrowedAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      resolveRetry(jsonResponse(makeBulkOp('op-stale-retry', 1)))
      await retryPromise
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
    })

    it('drops stale in-flight list-recovery response from recoverActiveBulkOperation after scope narrows', async () => {
      vi.stubGlobal('sessionStorage', createMemoryStorage())

      mockGet.mockResolvedValueOnce(jsonResponse(sampleAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      let resolveRecover!: (val: ReturnType<typeof jsonResponse>) => void
      mockGet.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRecover = resolve
          })
      )
      const recoverPromise = codeminionsAdminOperationsStore.recoverActiveBulkOperation()

      // Verify list-recovery path (/v1/admin/codeminions/sessions/bulk) is used with empty storage
      expect(mockGet).toHaveBeenCalledWith(
        'v1/admin/codeminions/sessions/bulk',
        expect.objectContaining({ params: { active: true } })
      )

      mockGet.mockResolvedValueOnce(jsonResponse(narrowedAccess))
      await codeminionsAdminOperationsStore.fetchAccess()

      resolveRecover(jsonResponse({ items: [makeBulkOp('op-stale-recover', 1)] }))
      const recovered = await recoverPromise
      expect(recovered).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.activeOperation).toBeNull()
      expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)
    })
  })
})
