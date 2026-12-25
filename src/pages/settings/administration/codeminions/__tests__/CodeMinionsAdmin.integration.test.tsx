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

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { CODEMINIONS_ADMIN_PATH } from '@/constants/routes'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { codeminionsAdminOperationsStore } from '@/store/codeminionsAdminOperations'
import { userStore } from '@/store/user'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import type {
  AdminAccess,
  AdminBulkOperationResponse,
  AdminListEnvelope,
  AdminSessionItem,
  AdminSnapshotItem,
} from '@/types/entity/codeminionAdmin'
import type { User } from '@/types/entity/user'

// Unmock SettingsLayout so real SettingsLayout + real Layout execute together.
vi.unmock('@/pages/settings/components/SettingsLayout')

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    userId: 'user-1',
    username: 'admin',
    name: 'Admin User',
    email: 'admin@example.com',
    isAdmin: true,
    isMaintainer: false,
    isAuditor: false,
    applications: ['alpha'],
    applicationsAdmin: ['alpha'],
    ...overrides,
  } as User)

const makeListEnvelope = <T,>(items: T[], featureEnabled = true): AdminListEnvelope<T> => ({
  items,
  total: items.length,
  page: 0,
  per_page: 20,
  total_pages: 1,
  feature_enabled: featureEnabled,
})

describe('CodeMinionsAdminPage integration (unmocked SettingsLayout + Layout)', () => {
  const originalUser = userStore.user

  beforeEach(() => {
    codeminionsAdminOperationsStore.reset()
    mockRouterState.path = CODEMINIONS_ADMIN_PATH
    mockRouterState.currentRoute.value.path = CODEMINIONS_ADMIN_PATH
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
    ] as typeof appInfoStore.configs
    appInfoStore.isConfigFetched = true
    userStore.user = makeUser()
  })

  afterEach(() => {
    userStore.user = originalUser
    codeminionsAdminOperationsStore.reset()
    vi.restoreAllMocks()
  })

  it('allows Global Admin/Maintainer direct URL access when feature flag is off without Layout Not found', async () => {
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } },
    ] as typeof appInfoStore.configs
    appInfoStore.isConfigFetched = true
    userStore.user = makeUser({ isAdmin: true, isMaintainer: false })

    const disabledAccess: AdminAccess = {
      read_scope: 'global',
      write_scope: 'none',
      projects: [{ name: 'alpha', display_name: 'Alpha', can_write: false }],
      codeminions: [],
      show_nav_entry: false,
      can_read: true,
      can_write: false,
      can_bulk_all: false,
      can_view_unassigned: true,
      can_manage_unassigned: false,
      feature_enabled: false,
    }
    mockAPI('GET', 'v1/admin/codeminions/access', disabledAccess)
    mockAPI(
      'GET',
      'v1/admin/codeminions/sessions',
      makeListEnvelope<AdminSessionItem>(
        [
          {
            id: 'sess-flag-off-1',
            project: 'alpha',
            project_name: 'Alpha',
            assistant_id: null,
            codeminion_name: null,
            initiator_id: 'u1',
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
        false
      )
    )

    renderPage(CODEMINIONS_ADMIN_PATH)

    expect(await screen.findByTestId('codeminions-feature-disabled-warning')).toBeInTheDocument()
    expect(await screen.findByText('sess-flag-off-1')).toBeInTheDocument()
    expect(screen.queryByText('Not found')).not.toBeInTheDocument()
  })

  it('shows unavailable state and refreshes customer config for Project Admin/Auditor when flag is off (404)', async () => {
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } },
    ] as typeof appInfoStore.configs
    appInfoStore.isConfigFetched = true
    userStore.user = makeUser({ isAdmin: false, isMaintainer: false, isAuditor: true })

    const refreshSpy = vi.spyOn(appInfoStore, 'refreshCustomerConfig')
    mockAPI('GET', 'v1/config', [{ id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: false } }])
    mockAPI(
      'GET',
      'v1/admin/codeminions/access',
      { code: 'feature_disabled', message: 'CodeMinions is disabled' },
      404
    )

    renderPage(CODEMINIONS_ADMIN_PATH)

    expect(await screen.findByTestId('codeminions-admin-unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Not found')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('completes AC4 round-trip: View snapshots isolates session_id and Session ID jumps back to Sessions', async () => {
    const user = userEvent.setup()
    const adminAccess: AdminAccess = {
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
    mockAPI('GET', 'v1/admin/codeminions/access', adminAccess)
    mockAPI(
      'GET',
      'v1/admin/codeminions/sessions',
      makeListEnvelope<AdminSessionItem>([
        {
          id: 'sess-roundtrip-42',
          project: 'alpha',
          project_name: 'Alpha',
          assistant_id: 'asst-1',
          codeminion_name: 'Builder',
          initiator_id: 'u1',
          initiator_name: 'Alice',
          initiator_email: 'alice@example.com',
          status: 'sleeping',
          state: 'suspended',
          revoked: false,
          revoked_at: null,
          stop_reason: null,
          shutdown_confirmed: false,
          created_at: '2026-12-20T10:00:00Z',
          updated_at: '2026-12-20T11:00:00Z',
          continue_until: null,
          latest_snapshot_state: 'ready',
          latest_snapshot_reason: 'suspend',
          can_stop: true,
          can_revoke: true,
        },
      ])
    )
    mockAPI(
      'GET',
      'v1/admin/codeminions/snapshots',
      makeListEnvelope<AdminSnapshotItem>([
        {
          id: 'snap-roundtrip-99',
          session_id: 'sess-roundtrip-42',
          project: 'alpha',
          project_name: 'Alpha',
          assistant_id: 'asst-1',
          codeminion_name: 'Builder',
          initiator_id: 'u1',
          initiator_name: 'Alice',
          initiator_email: 'alice@example.com',
          taken_at: '2026-12-20T10:30:00Z',
          reason: 'suspend',
          state: 'ready',
          tag_name: 'tag-99',
          uid: 'uid-99',
          template_name: 'tpl-1',
          can_delete: true,
        },
      ])
    )

    renderPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions&project=alpha`)

    const sessionRow = await screen.findByTestId('codeminion-session-row-sess-roundtrip-42')
    await user.click(within(sessionRow).getByRole('button', { name: /View snapshots/i }))

    const snapshotRow = await screen.findByTestId('codeminion-snapshot-row-snap-roundtrip-99')
    // Session ID filter input is isolated to sess-roundtrip-42 and project filter was stripped
    const sessionIdInput = screen.getByPlaceholderText(/Filter by session ID/i) as HTMLInputElement
    expect(sessionIdInput.value).toBe('sess-roundtrip-42')
    const projectSelect = screen.getByLabelText(/Project filter/i) as HTMLSelectElement
    expect(projectSelect.value).toBe('')

    // Click Session ID in Snapshots row -> jumps back to Sessions tab filtered by session_id (CR-010)
    await user.click(within(snapshotRow).getByRole('button', { name: 'sess-roundtrip-42' }))

    await screen.findByTestId('codeminions-sessions-tab')
    const sessionsSessionIdInput = screen.getByPlaceholderText(
      /Filter by session ID/i
    ) as HTMLInputElement
    expect(sessionsSessionIdInput.value).toBe('sess-roundtrip-42')
  })

  it('persists bulk outcome across tab switches (Sessions -> Snapshots -> Sessions)', async () => {
    const user = userEvent.setup()
    const adminAccess: AdminAccess = {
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
    const bulkOutcome: AdminBulkOperationResponse = {
      operation_id: 'op-persist-1',
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      counts: {
        completed: 1,
        pending: 0,
        skipped: 0,
        failed: 1,
      },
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
          outcome: 'failed',
          reason: 'provider_unavailable',
          shutdown_confirmed: false,
          retryable: true,
          status: 'working',
          revoked: false,
        },
      ],
      total_results: 2,
      page: 0,
      per_page: 100,
      total_pages: 1,
    }

    mockAPI('GET', 'v1/admin/codeminions/access', adminAccess)
    mockAPI('GET', 'v1/admin/codeminions/sessions', makeListEnvelope<AdminSessionItem>([]))
    mockAPI('GET', 'v1/admin/codeminions/snapshots', makeListEnvelope<AdminSnapshotItem>([]))
    mockAPI('POST', 'v1/admin/codeminions/sessions/bulk/preview', {
      operation_id: 'op-persist-1',
      action: 'stop',
      scope: 'all',
      feature_enabled: true,
      eligible_count: 2,
      ineligible_count: 0,
    })
    mockAPI('POST', 'v1/admin/codeminions/sessions/bulk/execute', bulkOutcome)

    renderPage(`${CODEMINIONS_ADMIN_PATH}?tab=sessions`)

    const stopAllBtn = await screen.findByRole('button', { name: /Stop all sessions/i })
    await user.click(stopAllBtn)

    const confirmBtn = await screen.findByTestId('session-action-confirm')
    await waitFor(() => {
      expect(confirmBtn).not.toBeDisabled()
    })
    await user.click(confirmBtn)

    expect(await screen.findByTestId('bulk-outcome-panel')).toBeInTheDocument()
    expect(screen.getByTestId('bulk-outcome-count-completed')).toHaveTextContent('1')
    expect(screen.getByTestId('bulk-outcome-count-failed')).toHaveTextContent('1')

    // Switch to Snapshots tab
    await user.click(screen.getByRole('tab', { name: /Snapshots/i }))
    await screen.findByTestId('codeminions-snapshots-tab')

    // Switch back to Sessions tab -> bulk outcome panel still persisted!
    await user.click(screen.getByRole('tab', { name: /Sessions/i }))
    expect(await screen.findByTestId('bulk-outcome-panel')).toBeInTheDocument()
    expect(screen.getByTestId('bulk-outcome-count-completed')).toHaveTextContent('1')
    expect(screen.getByTestId('bulk-outcome-count-failed')).toHaveTextContent('1')
  })
})
