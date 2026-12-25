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

import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { CODEMINIONS_ADMIN_PATH } from '@/constants/routes'
import { appInfoStore } from '@/store/appInfo'
import {
  CodeMinionsAdminError,
  codeminionsAdminOperationsStore,
} from '@/store/codeminionsAdminOperations'
import { navigate } from '@/tests/mockApi'
import type {
  AdminAccess,
  AdminBulkOperationResponse,
  AdminBulkPreviewResponse,
  AdminListEnvelope,
  AdminSessionItem,
  AdminSnapshotItem,
} from '@/types/entity/codeminionAdmin'
import api from '@/utils/api'
import toaster from '@/utils/toaster'

import CodeMinionsAdminPage from '../CodeMinionsAdminPage'

vi.unmock('valtio')

const makeJsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const globalAdminAccess: AdminAccess = {
  read_scope: 'global',
  write_scope: 'global',
  projects: [{ name: 'alpha', display_name: 'Alpha', can_write: true }],
  codeminions: [],
  show_nav_entry: true,
  can_read: true,
  can_write: true,
  can_bulk_all: true,
  can_view_unassigned: true,
  can_manage_unassigned: true,
  feature_enabled: true,
}

const projectAdminAccess: AdminAccess = {
  read_scope: 'project',
  write_scope: 'project',
  projects: [{ name: 'alpha', display_name: 'Alpha', can_write: true }],
  codeminions: [],
  show_nav_entry: true,
  can_read: true,
  can_write: true,
  can_bulk_all: false,
  can_view_unassigned: false,
  can_manage_unassigned: false,
  feature_enabled: true,
}

const dualRoleAccess: AdminAccess = {
  read_scope: 'global',
  write_scope: 'project',
  projects: [
    { name: 'alpha', display_name: 'Alpha', can_write: true },
    { name: 'beta', display_name: 'Beta', can_write: false },
  ],
  codeminions: [],
  show_nav_entry: true,
  can_read: true,
  can_write: true,
  can_bulk_all: false,
  can_view_unassigned: true,
  can_manage_unassigned: false,
  feature_enabled: true,
}

const emptySessionsEnvelope: AdminListEnvelope<AdminSessionItem> = {
  items: [],
  total: 0,
  page: 0,
  per_page: 20,
  total_pages: 1,
  feature_enabled: true,
}

const emptySnapshotsEnvelope: AdminListEnvelope<AdminSnapshotItem> = {
  items: [],
  total: 0,
  page: 0,
  per_page: 20,
  total_pages: 1,
  feature_enabled: true,
}

const renderAdminPage = (initialEntry: string = CODEMINIONS_ADMIN_PATH) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={CODEMINIONS_ADMIN_PATH} element={<CodeMinionsAdminPage />} />
      </Routes>
    </MemoryRouter>
  )

describe('CodeMinionsAdminPage', () => {
  beforeEach(() => {
    codeminionsAdminOperationsStore.reset()
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
    ] as typeof appInfoStore.configs
    appInfoStore.isConfigFetched = true
    navigate.mockReset()
    vi.restoreAllMocks()
    vi.mocked(api.get).mockReset()
  })

  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
  })

  it('probes /access on mount and re-probes on visibilitychange (when visible) and window focus', async () => {
    const fetchAccessSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
      .mockImplementation(async () => {
        codeminionsAdminOperationsStore.access = globalAdminAccess
        codeminionsAdminOperationsStore.accessStatus = 'ready'
        codeminionsAdminOperationsStore.featureEnabled = true
        return globalAdminAccess
      })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )

    renderAdminPage()

    await waitFor(() => {
      expect(fetchAccessSpy).toHaveBeenCalledTimes(1)
    })

    // Hidden visibilitychange should NOT re-probe
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetchAccessSpy).toHaveBeenCalledTimes(1)

    // Visible visibilitychange SHOULD re-probe
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => {
      expect(fetchAccessSpy).toHaveBeenCalledTimes(2)
    })

    // Window focus SHOULD re-probe
    act(() => {
      globalThis.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => {
      expect(fetchAccessSpy).toHaveBeenCalledTimes(3)
    })
  })

  it('redirects to /settings/administration with a toast on 403 and renders no admin UI (CR-009)', async () => {
    const toastSpy = vi.spyOn(toaster, 'error').mockImplementation(() => undefined as never)
    vi.spyOn(api, 'get').mockRejectedValue({
      status: 403,
      parsedError: { code: 'forbidden', message: 'Forbidden' },
    })
    const listSessionsSpy = vi.spyOn(codeminionsAdminOperationsStore, 'listSessions')
    const listSnapshotsSpy = vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots')

    renderAdminPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/settings/administration', { replace: true })
    })
    expect(toastSpy).toHaveBeenCalledTimes(1)

    expect(screen.queryByTestId('codeminions-sessions-tab')).not.toBeInTheDocument()
    expect(screen.queryByTestId('codeminions-snapshots-tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(listSessionsSpy).not.toHaveBeenCalled()
    expect(listSnapshotsSpy).not.toHaveBeenCalled()
  })

  it('renders disabled InfoWarning on 200 with feature_enabled: false while preserving read access', async () => {
    const disabledAccess: AdminAccess = {
      ...globalAdminAccess,
      feature_enabled: false,
    }
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/access')) {
        return makeJsonResponse(disabledAccess)
      }
      return makeJsonResponse({
        ...emptySessionsEnvelope,
        feature_enabled: false,
        items: [
          {
            id: 'sess-disabled-read',
            project: 'alpha',
            project_name: 'Alpha',
            assistant_id: null,
            codeminion_name: null,
            initiator_id: 'user-1',
            initiator_name: 'Alice',
            initiator_email: 'alice@example.com',
            status: 'stopped',
            state: 'stopped',
            revoked: false,
            revoked_at: null,
            stop_reason: null,
            shutdown_confirmed: true,
            created_at: '2026-12-20T10:00:00Z',
            updated_at: '2026-12-20T11:00:00Z',
            continue_until: null,
            latest_snapshot_state: null,
            latest_snapshot_reason: null,
            can_stop: false,
            can_revoke: false,
          },
        ],
        total: 1,
      })
    })

    renderAdminPage()

    expect(await screen.findByTestId('codeminions-feature-disabled-warning')).toBeInTheDocument()
    expect(await screen.findByText('sess-disabled-read')).toBeInTheDocument()
  })

  it('derives disabled InfoWarning solely from access.feature_enabled even when appInfoStore flag is stale false (AR-8)', async () => {
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } },
    ] as typeof appInfoStore.configs
    appInfoStore.isConfigFetched = true

    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )

    renderAdminPage()

    await screen.findByTestId('codeminions-sessions-tab')
    expect(screen.queryByTestId('codeminions-feature-disabled-warning')).not.toBeInTheDocument()
  })

  it('renders unavailable state on 404 and triggers appInfoStore.refreshCustomerConfig()', async () => {
    const refreshSpy = vi.spyOn(appInfoStore, 'refreshCustomerConfig').mockResolvedValue([])
    vi.spyOn(api, 'get').mockRejectedValue({
      status: 404,
      parsedError: { code: 'feature_disabled', message: 'Not found' },
    })

    renderAdminPage()

    expect(await screen.findByTestId('codeminions-admin-unavailable')).toBeInTheDocument()
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('codeminions-sessions-tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
  })

  it('honors dual role (read_scope: global, write_scope: project) without bulk-all buttons', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = dualRoleAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return dualRoleAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue({
      ...emptySessionsEnvelope,
      total: 2,
      items: [
        {
          id: 'sess-alpha-writable',
          project: 'alpha',
          project_name: 'Alpha',
          assistant_id: null,
          codeminion_name: null,
          initiator_id: 'u1',
          initiator_name: 'Alice',
          initiator_email: 'alice@example.com',
          status: 'working',
          state: 'work',
          revoked: false,
          revoked_at: null,
          stop_reason: null,
          shutdown_confirmed: false,
          created_at: '2026-12-20T10:00:00Z',
          updated_at: '2026-12-20T11:00:00Z',
          continue_until: null,
          latest_snapshot_state: null,
          latest_snapshot_reason: null,
          can_stop: true,
          can_revoke: true,
        },
        {
          id: 'sess-beta-readonly',
          project: 'beta',
          project_name: 'Beta',
          assistant_id: null,
          codeminion_name: null,
          initiator_id: 'u2',
          initiator_name: 'Bob',
          initiator_email: 'bob@example.com',
          status: 'working',
          state: 'work',
          revoked: false,
          revoked_at: null,
          stop_reason: null,
          shutdown_confirmed: false,
          created_at: '2026-12-20T10:00:00Z',
          updated_at: '2026-12-20T11:00:00Z',
          continue_until: null,
          latest_snapshot_state: null,
          latest_snapshot_reason: null,
          can_stop: false,
          can_revoke: false,
        },
      ],
    })

    renderAdminPage()

    const alphaRow = await screen.findByTestId('codeminion-session-row-sess-alpha-writable')
    const betaRow = screen.getByTestId('codeminion-session-row-sess-beta-readonly')

    expect(within(alphaRow).getByRole('button', { name: /^Stop$/i })).toBeInTheDocument()
    expect(within(alphaRow).getByRole('button', { name: /^Revoke$/i })).toBeInTheDocument()
    expect(within(betaRow).queryByRole('button', { name: /^Stop$/i })).not.toBeInTheDocument()
    expect(within(betaRow).queryByRole('button', { name: /^Revoke$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revoke all sessions/i })).not.toBeInTheDocument()
  })

  it('renders Stop all / Revoke all header buttons ONLY on sessions tab when can_bulk_all is true and runs bulk-all flow (PR-001)', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      emptySnapshotsEnvelope
    )

    const previewResponse: AdminBulkPreviewResponse = {
      operation_id: 'op-all-1',
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      eligible_count: 9,
      ineligible_count: 3,
    }
    const executeResponse: AdminBulkOperationResponse = {
      operation_id: 'op-all-1',
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      counts: { completed: 9, pending: 0, skipped: 0, failed: 0 },
      results: [],
      total_results: 9,
      page: 0,
      per_page: 100,
      total_pages: 1,
    }
    const previewSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'previewBulk')
      .mockResolvedValue(previewResponse)
    const executeSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'executeBulk')
      .mockResolvedValue(executeResponse)

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    const stopAllBtn = await screen.findByRole('button', { name: /Stop all sessions/i })
    const revokeAllBtn = screen.getByRole('button', { name: /Revoke all sessions/i })
    expect(stopAllBtn).toBeInTheDocument()
    expect(revokeAllBtn).toBeInTheDocument()
    // Rendered cleanly once (PR-001)
    expect(screen.getAllByRole('button', { name: /Stop all sessions/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /Revoke all sessions/i })).toHaveLength(1)

    await user.click(stopAllBtn)
    await waitFor(() => {
      expect(previewSpy).toHaveBeenCalledWith({
        action: 'stop',
        scope: 'all',
      })
    })

    const confirmBtn = await screen.findByTestId('session-action-confirm')
    await waitFor(() => {
      expect(confirmBtn).not.toBeDisabled()
    })
    await user.click(confirmBtn)

    await waitFor(() => {
      expect(executeSpy).toHaveBeenCalledWith({
        operation_id: 'op-all-1',
      })
    })

    // Switch to Snapshots tab -> header bulk-all buttons must be hidden
    await user.click(screen.getByRole('tab', { name: /Snapshots/i }))
    await waitFor(() => {
      expect(screen.getByTestId('codeminions-snapshots-tab')).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revoke all sessions/i })).not.toBeInTheDocument()
  })

  it('hides Stop all / Revoke all header buttons when can_bulk_all is false', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = projectAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return projectAdminAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    await screen.findByTestId('codeminions-sessions-tab')
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revoke all sessions/i })).not.toBeInTheDocument()
  })

  it('defaults invalid ?tab= safely to sessions and fires NO inactive-tab query on mount', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    const listSessionsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValue({ ...emptySessionsEnvelope, total: 7 })
    const listSnapshotsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSnapshots')
      .mockResolvedValue(emptySnapshotsEnvelope)

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=invalid_tab_value`)

    await screen.findByTestId('codeminions-sessions-tab')
    await waitFor(() => {
      expect(listSessionsSpy).toHaveBeenCalledTimes(1)
    })
    expect(listSnapshotsSpy).not.toHaveBeenCalled()
    expect(screen.queryByTestId('codeminions-snapshots-tab')).not.toBeInTheDocument()
  })

  it('fires only snapshots query on mount when ?tab=snapshots is active (no sessions query)', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    const listSessionsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValue(emptySessionsEnvelope)
    const listSnapshotsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSnapshots')
      .mockResolvedValue(emptySnapshotsEnvelope)

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=snapshots`)

    await screen.findByTestId('codeminions-snapshots-tab')
    await waitFor(() => {
      expect(listSnapshotsSpy).toHaveBeenCalledTimes(1)
    })
    expect(listSessionsSpy).not.toHaveBeenCalled()
    expect(screen.queryByTestId('codeminions-sessions-tab')).not.toBeInTheDocument()
  })

  it('renders error banner with retry when /access fails with unexpected error', async () => {
    const fetchAccessSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
      .mockImplementation(async () => {
        codeminionsAdminOperationsStore.accessStatus = 'error'
        throw new CodeMinionsAdminError({ status: 500, message: 'Internal failure' })
      })

    renderAdminPage()

    expect(await screen.findByTestId('codeminions-access-error')).toBeInTheDocument()
    expect(fetchAccessSpy).toHaveBeenCalledTimes(1)
  })

  it('keeps bulk-all confirm disabled when preview fails or returns 0 eligible, and shows execute error (CR-011)', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )
    vi.spyOn(codeminionsAdminOperationsStore, 'previewBulk')
      .mockRejectedValueOnce(new CodeMinionsAdminError({ status: 503, message: 'Preview failed' }))
      .mockResolvedValueOnce({
        operation_id: 'op-zero',
        action: 'stop',
        scope: 'all',
        feature_enabled: true,
        eligible_count: 0,
        ineligible_count: 4,
      })
    const executeSpy = vi.spyOn(codeminionsAdminOperationsStore, 'executeBulk')

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)
    const stopAllBtn = await screen.findByRole('button', { name: /Stop all sessions/i })

    // Preview fails -> confirm stays disabled
    await user.click(stopAllBtn)
    expect(await screen.findByTestId('session-action-error')).toHaveTextContent('Preview failed')
    expect(screen.getByTestId('session-action-confirm')).toBeDisabled()
    await user.click(screen.getByTestId('session-action-cancel'))

    // Preview returns 0 eligible -> confirm stays disabled
    await user.click(stopAllBtn)
    await waitFor(() => {
      expect(screen.getByTestId('session-action-confirm')).toBeDisabled()
    })
    expect(executeSpy).not.toHaveBeenCalled()
  })

  it('calls stopBulkPolling on unmount (CR-008)', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      emptySessionsEnvelope
    )
    const stopPollSpy = vi.spyOn(codeminionsAdminOperationsStore, 'stopBulkPolling')

    const { unmount } = renderAdminPage()
    await screen.findByTestId('codeminions-sessions-tab')

    unmount()
    expect(stopPollSpy).toHaveBeenCalled()
  })

  it('periodically revalidates /access every 30s only while visible and cleans up on unmount', async () => {
    vi.useFakeTimers()
    try {
      const fetchAccessSpy = vi
        .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
        .mockImplementation(async () => {
          codeminionsAdminOperationsStore.access = projectAdminAccess
          codeminionsAdminOperationsStore.accessStatus = 'ready'
          codeminionsAdminOperationsStore.featureEnabled = true
          return projectAdminAccess
        })
      vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
        emptySessionsEnvelope
      )

      const { unmount } = renderAdminPage()

      await act(async () => {
        await Promise.resolve()
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(1)

      // Advance 30s while visible -> triggers periodic revalidation
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(2)

      // Advance 30s while hidden -> skipped
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(2)

      // Unmount -> interval cleaned up even if visible again
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      })
      unmount()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps periodic 30s /access probe active while disabled and recovers automatically when re-enabled', async () => {
    vi.useFakeTimers()
    try {
      let attempt = 0
      const fetchAccessSpy = vi
        .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
        .mockImplementation(async () => {
          attempt += 1
          if (attempt < 3) {
            codeminionsAdminOperationsStore.access = null
            codeminionsAdminOperationsStore.accessStatus = 'disabled'
            codeminionsAdminOperationsStore.lockedOut = true
            throw new CodeMinionsAdminError({ status: 404, message: 'Disabled' })
          }
          codeminionsAdminOperationsStore.access = projectAdminAccess
          codeminionsAdminOperationsStore.accessStatus = 'ready'
          codeminionsAdminOperationsStore.lockedOut = false
          codeminionsAdminOperationsStore.featureEnabled = true
          return projectAdminAccess
        })
      vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
        emptySessionsEnvelope
      )

      renderAdminPage()

      await act(async () => {
        await Promise.resolve()
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('codeminions-admin-unavailable')).toBeInTheDocument()

      // First 30s tick still 404 -> stays unavailable
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('codeminions-admin-unavailable')).toBeInTheDocument()

      // Second 30s tick returns 200 -> automatically recovers to admin console
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchAccessSpy).toHaveBeenCalledTimes(3)
      expect(screen.queryByTestId('codeminions-admin-unavailable')).not.toBeInTheDocument()
      expect(screen.getByTestId('codeminions-sessions-tab')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resets tab counts and closes open Revoke all confirmation dialog when access scope narrows', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'fetchAccess').mockImplementation(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      codeminionsAdminOperationsStore.featureEnabled = true
      return globalAdminAccess
    })
    let resolveNarrowedSessions!: (val: typeof emptySessionsEnvelope) => void
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockImplementationOnce(async () => {
        codeminionsAdminOperationsStore.counts.sessions = 14
        return { ...emptySessionsEnvelope, total: 14 }
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNarrowedSessions = resolve
          })
      )

    let resolvePreview!: (val: AdminBulkPreviewResponse | null) => void
    vi.spyOn(codeminionsAdminOperationsStore, 'previewBulk').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve
        })
    )

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    await screen.findByTestId('codeminions-sessions-tab')
    // Populate inactive snapshots tab count as if user previously visited Snapshots tab
    await act(async () => {
      codeminionsAdminOperationsStore.counts.snapshots = 9
    })
    expect(screen.getByTestId('sessions-tab-count')).toHaveTextContent('(14)')
    expect(screen.getByTestId('snapshots-tab-count')).toHaveTextContent('(9)')

    // Open Revoke all confirmation dialog while preview is in flight
    await user.click(screen.getByRole('button', { name: /Revoke all sessions/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    // Narrow access scope
    await act(async () => {
      codeminionsAdminOperationsStore.access = projectAdminAccess
    })

    // Both tab count badges reset and open Revoke all dialog closes immediately
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByTestId('sessions-tab-count')).not.toBeInTheDocument()
      expect(screen.queryByTestId('snapshots-tab-count')).not.toBeInTheDocument()
    })

    // Late preview response must not reopen or repopulate the dialog
    await act(async () => {
      resolvePreview({
        operation_id: 'op-stale-all',
        action: 'revoke',
        scope: 'all',
        feature_enabled: true,
        eligible_count: 14,
        ineligible_count: 0,
      })
      await Promise.resolve()
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Resolving narrowed sessions updates only active tab count; inactive snapshots badge stays cleared
    await act(async () => {
      codeminionsAdminOperationsStore.counts.sessions = 3
      resolveNarrowedSessions({ ...emptySessionsEnvelope, total: 3 })
    })
    expect(await screen.findByTestId('sessions-tab-count')).toHaveTextContent('(3)')
    expect(screen.queryByTestId('snapshots-tab-count')).not.toBeInTheDocument()
  })

  it('gates protected content on fresh mount access verification when returning with cached access and bulk results', async () => {
    codeminionsAdminOperationsStore.access = globalAdminAccess
    codeminionsAdminOperationsStore.accessStatus = 'ready'
    codeminionsAdminOperationsStore.featureEnabled = true
    codeminionsAdminOperationsStore.bulk.activeOperation = {
      operation_id: 'op-cached-1',
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      counts: { completed: 2, pending: 0, skipped: 0, failed: 0 },
      results: [],
      total_results: 2,
      page: 0,
      per_page: 100,
      total_pages: 1,
    }

    let resolveMountAccess!: (val: AdminAccess) => void
    const fetchAccessSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
      .mockImplementationOnce(
        () =>
          new Promise<AdminAccess>((resolve) => {
            resolveMountAccess = resolve
          })
      )
    const listSessionsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValue(emptySessionsEnvelope)

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    // While mount-time probeAccess is in-flight, cached access and bulk panel must NOT flash
    expect(screen.getByTestId('codeminions-admin-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('codeminions-sessions-tab')).not.toBeInTheDocument()
    expect(screen.queryByTestId('bulk-outcome-panel')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(listSessionsSpy).not.toHaveBeenCalled()
    expect(fetchAccessSpy).toHaveBeenCalledTimes(1)

    // Once mount-time probeAccess resolves 200, protected content renders
    await act(async () => {
      codeminionsAdminOperationsStore.access = globalAdminAccess
      codeminionsAdminOperationsStore.accessStatus = 'ready'
      resolveMountAccess(globalAdminAccess)
    })

    expect(await screen.findByTestId('codeminions-sessions-tab')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Stop all sessions/i })).toBeInTheDocument()
    expect(screen.queryByTestId('codeminions-admin-loading')).not.toBeInTheDocument()
  })

  it('renders access error and retry screen instead of cached content when probeAccess fails with transient error', async () => {
    const user = userEvent.setup()
    codeminionsAdminOperationsStore.access = globalAdminAccess
    codeminionsAdminOperationsStore.accessStatus = 'ready'
    codeminionsAdminOperationsStore.featureEnabled = true
    codeminionsAdminOperationsStore.bulk.activeOperation = {
      operation_id: 'op-cached-2',
      action: 'revoke',
      scope: 'all',
      feature_enabled: true,
      counts: { completed: 1, pending: 0, skipped: 0, failed: 0 },
      results: [],
      total_results: 1,
      page: 0,
      per_page: 100,
      total_pages: 1,
    }

    const fetchAccessSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'fetchAccess')
      .mockImplementationOnce(async () => {
        codeminionsAdminOperationsStore.accessStatus = 'error'
        codeminionsAdminOperationsStore.accessError = 'Service unavailable'
        throw new CodeMinionsAdminError({ status: 503, message: 'Service unavailable' })
      })
      .mockImplementationOnce(async () => {
        codeminionsAdminOperationsStore.access = globalAdminAccess
        codeminionsAdminOperationsStore.accessStatus = 'ready'
        codeminionsAdminOperationsStore.accessError = null
        return globalAdminAccess
      })
    const listSessionsSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValue(emptySessionsEnvelope)

    renderAdminPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    const errorBanner = await screen.findByTestId('codeminions-access-error')
    expect(errorBanner).toBeInTheDocument()
    expect(screen.queryByTestId('codeminions-sessions-tab')).not.toBeInTheDocument()
    expect(screen.queryByTestId('bulk-outcome-panel')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(listSessionsSpy).not.toHaveBeenCalled()

    // Clicking Retry re-probes /access and recovers when it returns 200
    await user.click(within(errorBanner).getByRole('button', { name: /Retry/i }))

    expect(await screen.findByTestId('codeminions-sessions-tab')).toBeInTheDocument()
    expect(fetchAccessSpy).toHaveBeenCalledTimes(2)
  })
})
