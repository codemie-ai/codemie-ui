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

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CodeMinionsAdminError,
  codeminionsAdminOperationsStore,
} from '@/store/codeminionsAdminOperations'
import type {
  AdminAccess,
  AdminListEnvelope,
  AdminSessionItem,
  SessionStatus,
} from '@/types/entity/codeminionAdmin'
import { formatWithPreference } from '@/utils/helpers'

import SessionsTab from '../SessionsTab'
import {
  DEFAULT_PAGE,
  DEFAULT_PER_PAGE,
  type SessionsUrlFilterState,
  VALID_SESSION_STATUSES,
} from '../urlFilters'

const makeFilters = (overrides: Partial<SessionsUrlFilterState> = {}): SessionsUrlFilterState => ({
  page: DEFAULT_PAGE,
  per_page: DEFAULT_PER_PAGE,
  status: [],
  ...overrides,
})

const makeSession = (overrides: Partial<AdminSessionItem> = {}): AdminSessionItem => ({
  id: 'sess-1',
  project: 'alpha',
  project_name: 'Alpha Project',
  assistant_id: 'asst-1',
  codeminion_name: 'Builder Minion',
  initiator_id: 'user-1',
  initiator_name: 'Alice Admin',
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
  latest_snapshot_state: 'ready',
  latest_snapshot_reason: 'suspend',
  can_stop: true,
  can_revoke: true,
  ...overrides,
})

const makeEnvelope = (
  items: AdminSessionItem[],
  overrides: Partial<AdminListEnvelope<AdminSessionItem>> = {}
): AdminListEnvelope<AdminSessionItem> => ({
  items,
  total: items.length,
  page: 0,
  per_page: 20,
  total_pages: 1,
  feature_enabled: true,
  ...overrides,
})

const globalAdminAccess: AdminAccess = {
  read_scope: 'global',
  write_scope: 'global',
  projects: [{ name: 'alpha', display_name: 'Alpha Project', can_write: true }],
  codeminions: [{ id: 'asst-1', name: 'Builder Minion' }],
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
  projects: [{ name: 'alpha', display_name: 'Alpha Project', can_write: true }],
  codeminions: [{ id: 'asst-1', name: 'Builder Minion' }],
  show_nav_entry: true,
  can_read: true,
  can_write: true,
  can_bulk_all: false,
  can_view_unassigned: false,
  can_manage_unassigned: false,
  feature_enabled: true,
}

const auditorAccess: AdminAccess = {
  read_scope: 'global',
  write_scope: 'none',
  projects: [{ name: 'alpha', display_name: 'Alpha Project', can_write: false }],
  codeminions: [],
  show_nav_entry: true,
  can_read: true,
  can_write: false,
  can_bulk_all: false,
  can_view_unassigned: true,
  can_manage_unassigned: false,
  feature_enabled: true,
}

describe('SessionsTab', () => {
  beforeEach(() => {
    codeminionsAdminOperationsStore.reset()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders AC3 columns, shows Unassigned for null project, and never renders task/config/events/approvals', async () => {
    const leakyRow = {
      ...makeSession({
        id: 'sess-null-proj',
        project: null,
        project_name: null,
      }),
      task: 'SECRET_TASK_PROMPT_DO_NOT_RENDER',
      config: { secretKey: 'SECRET_CONFIG_VALUE' },
      events: [{ type: 'SECRET_EVENT' }],
      approvals: [{ id: 'SECRET_APPROVAL' }],
    }

    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([leakyRow])
    )

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-session-row-sess-null-proj')

    expect(within(row).getByText('sess-null-proj')).toBeInTheDocument()
    expect(within(row).getByText('Unassigned')).toBeInTheDocument()
    expect(within(row).getByText('Alice Admin')).toBeInTheDocument()
    expect(within(row).getByText('Builder Minion')).toBeInTheDocument()
    expect(within(row).getByText('working')).toBeInTheDocument()
    expect(
      within(row).getByText(formatWithPreference('2026-12-20T10:00:00Z', { placeholder: '—' }))
    ).toBeInTheDocument()
    expect(
      within(row).getByText(formatWithPreference('2026-12-20T11:00:00Z', { placeholder: '—' }))
    ).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Latest snapshot/i })).toBeInTheDocument()
    expect(within(row).getByText('suspend · ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Clear filters/i })).toBeInTheDocument()

    expect(screen.queryByText(/SECRET_TASK_PROMPT_DO_NOT_RENDER/)).not.toBeInTheDocument()
    expect(screen.queryByText(/SECRET_CONFIG_VALUE/)).not.toBeInTheDocument()
    expect(screen.queryByText(/SECRET_EVENT/)).not.toBeInTheDocument()
    expect(screen.queryByText(/SECRET_APPROVAL/)).not.toBeInTheDocument()
  })

  it('never renders Stop all sessions or Revoke all sessions buttons even when can_bulk_all is true (PR-001)', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession()])
    )

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('sess-1')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: /Stop all sessions/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revoke all sessions/i })).not.toBeInTheDocument()
  })

  it('supports combinable Status (all 9 values) and separate Revoked filter, plus Clear filters and project display_name (CR-015, CR-019, CR-030)', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(makeEnvelope([]))

    const { rerender } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={onFiltersChange}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(codeminionsAdminOperationsStore.listSessions).toHaveBeenCalled()
    })

    const statusFilter = screen.getByLabelText(/Status filter/i)
    for (const status of VALID_SESSION_STATUSES) {
      expect(
        within(statusFilter).getByRole('option', { name: new RegExp(status, 'i') })
      ).toBeInTheDocument()
    }

    const projectFilter = screen.getByLabelText(/Project filter/i)
    expect(within(projectFilter).getByRole('option', { name: 'Alpha Project' })).toHaveValue(
      'alpha'
    )
    expect(within(projectFilter).getByRole('option', { name: /Unassigned/i })).toBeInTheDocument()

    const codeminionFilter = screen.getByLabelText(/CodeMinion filter/i)
    expect(within(codeminionFilter).getByRole('option', { name: 'Builder Minion' })).toHaveValue(
      'asst-1'
    )
    await user.selectOptions(codeminionFilter, 'asst-1')
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        codeminion: 'asst-1',
      })
    )

    await user.selectOptions(statusFilter, 'sleeping' satisfies SessionStatus)
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        status: ['sleeping'],
      })
    )

    const revokedFilter = screen.getByLabelText(/Revoked filter/i)
    await user.selectOptions(revokedFilter, 'true')
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        revoked: true,
      })
    )

    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(onFiltersChange).toHaveBeenCalledWith({
      page: 0,
      per_page: 20,
      status: [],
      revoked: undefined,
      project: undefined,
      unassigned: undefined,
      initiator: undefined,
      codeminion: undefined,
      session_id: undefined,
      started_from: undefined,
      started_to: undefined,
    })

    // Project admin without can_view_unassigned must NOT see Unassigned option
    rerender(
      <SessionsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={onFiltersChange}
        onViewSnapshots={vi.fn()}
      />
    )
    expect(
      within(screen.getByLabelText(/Project filter/i)).queryByRole('option', {
        name: /Unassigned/i,
      })
    ).not.toBeInTheDocument()
  })

  it('invokes AC4 jump callback when View snapshots action is clicked', async () => {
    const user = userEvent.setup()
    const onViewSnapshots = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession({ id: 'sess-jump-7' })])
    )

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={onViewSnapshots}
      />
    )

    const jumpBtn = await screen.findByRole('button', { name: /View snapshots/i })
    await user.click(jumpBtn)

    expect(onViewSnapshots).toHaveBeenCalledWith('sess-jump-7')
  })

  it('hides Stop, Revoke, selection checkboxes, and BulkActions for Auditor (write_scope=none)', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([
        makeSession({
          id: 'sess-audit',
          can_stop: false,
          can_revoke: false,
        }),
      ])
    )

    render(
      <SessionsTab
        access={auditorAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('sess-audit')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: /^Stop$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Revoke$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /View snapshots/i })).toBeInTheDocument()
  })

  it('enforces dual-role per-row can_stop and can_revoke permissions', async () => {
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

    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([
        makeSession({
          id: 'sess-stop-only',
          project: 'alpha',
          can_stop: true,
          can_revoke: false,
        }),
        makeSession({
          id: 'sess-revoke-only',
          project: 'alpha',
          can_stop: false,
          can_revoke: true,
        }),
        makeSession({
          id: 'sess-readonly',
          project: 'beta',
          can_stop: false,
          can_revoke: false,
        }),
      ])
    )

    render(
      <SessionsTab
        access={dualRoleAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    const stopOnlyRow = await screen.findByTestId('codeminion-session-row-sess-stop-only')
    const revokeOnlyRow = screen.getByTestId('codeminion-session-row-sess-revoke-only')
    const readonlyRow = screen.getByTestId('codeminion-session-row-sess-readonly')

    expect(within(stopOnlyRow).getByRole('button', { name: /^Stop$/i })).toBeInTheDocument()
    expect(within(stopOnlyRow).queryByRole('button', { name: /^Revoke$/i })).not.toBeInTheDocument()

    expect(within(revokeOnlyRow).queryByRole('button', { name: /^Stop$/i })).not.toBeInTheDocument()
    expect(within(revokeOnlyRow).getByRole('button', { name: /^Revoke$/i })).toBeInTheDocument()

    expect(within(readonlyRow).queryByRole('button', { name: /^Stop$/i })).not.toBeInTheDocument()
    expect(within(readonlyRow).queryByRole('button', { name: /^Revoke$/i })).not.toBeInTheDocument()
  })

  it('supports scoped selection, BulkActions, Select all matching (N), and scope text', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession({ id: 'sess-1' }), makeSession({ id: 'sess-2' })], {
        total: 45,
        total_pages: 3,
      })
    )

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('sess-1')).toBeInTheDocument()
    })

    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])

    expect(screen.getByTestId('sessions-selection-scope')).toHaveTextContent('2 selected')
    const selectAllMatchingBtn = screen.getByRole('button', { name: /Select all matching \(45\)/i })
    expect(selectAllMatchingBtn).toBeInTheDocument()

    await user.click(selectAllMatchingBtn)

    expect(screen.queryByText('45 selected')).not.toBeInTheDocument()
    expect(screen.getByTestId('sessions-selection-scope')).toHaveTextContent(
      /All 45 matching sessions/i
    )
    expect(screen.getByTestId('sessions-selection-scope')).toHaveTextContent(
      /eligible count confirmed before action/i
    )

    // Uncheck one row while in all-matching mode -> shows excluded count, never "44 selected"
    await user.click(checkboxes[1])
    expect(screen.queryByText('44 selected')).not.toBeInTheDocument()
    expect(screen.getByTestId('sessions-selection-scope')).toHaveTextContent(
      /All 45 matching sessions \(1 excluded\)/i
    )
    expect(screen.getByRole('button', { name: /Stop selected/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Revoke selected/i })).toBeInTheDocument()
  })

  it('opens SessionActionModal on row Stop click and calls stopSession on confirm', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession({ id: 'sess-stop-me' })])
    )
    const stopSpy = vi.spyOn(codeminionsAdminOperationsStore, 'stopSession').mockResolvedValue({
      action: 'stop',
      outcome: 'pending',
      reason: 'stop_in_progress',
      shutdown_confirmed: false,
      retryable: true,
      session: makeSession({ id: 'sess-stop-me', status: 'stopping', state: 'stopping' }),
    })

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-session-row-sess-stop-me')
    await user.click(within(row).getByRole('button', { name: /^Stop$/i }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByTestId('session-action-confirm'))

    await waitFor(() => {
      expect(stopSpy).toHaveBeenCalledWith('sess-stop-me')
    })
  })

  it('renders TableLoadErrorBanner with plain-text literal error when listSessions fails', async () => {
    const rawErr = '<script>alert("xss")</script> Upstream timeout'
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockRejectedValue(
      new CodeMinionsAdminError({ status: 503, message: rawErr })
    )

    const { container } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    const banner = await screen.findByTestId('sessions-load-error-banner')
    expect(banner).toHaveTextContent(rawErr)
    expect(container.querySelector('script')).toBeNull()
  })

  it('passes exact API filter payload (initiator without owner, session_id, started_from/to) to listSessions (CR-006, CR-021)', async () => {
    const listSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValue(makeEnvelope([]))

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters({
          page: 1,
          per_page: 50,
          status: ['working'],
          revoked: false,
          project: 'alpha',
          initiator: 'alice@example.com',
          codeminion: 'asst-1',
          session_id: 'sess-42',
          started_from: '2026-05-01T00:00:00Z',
          started_to: '2026-05-10T23:59:59Z',
        })}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        {
          page: 1,
          per_page: 50,
          status: 'working',
          revoked: false,
          project: 'alpha',
          initiator: 'alice@example.com',
          codeminion: 'asst-1',
          session_id: 'sess-42',
          started_from: '2026-05-01T00:00:00Z',
          started_to: '2026-05-10T23:59:59Z',
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
    })
  })

  it('previews and executes bulk Stop selected and filtered (with statuses array, without page/per_page), single Revoke, and handles Retry unfinished errors', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession({ id: 'sess-1' }), makeSession({ id: 'sess-2' })], {
        total: 45,
        total_pages: 3,
      })
    )
    const previewSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'previewBulk')
      .mockResolvedValueOnce({
        operation_id: 'op-sel-1',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        eligible_count: 2,
        ineligible_count: 0,
      })
      .mockResolvedValueOnce({
        operation_id: 'op-filt-1',
        action: 'revoke',
        scope: 'filtered',
        feature_enabled: true,
        eligible_count: 40,
        ineligible_count: 5,
      })
    const executeSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'executeBulk')
      .mockImplementation(async (req) => {
        const op = {
          operation_id: req.operation_id,
          action: req.operation_id === 'op-sel-1' ? ('stop' as const) : ('revoke' as const),
          scope: req.operation_id === 'op-sel-1' ? ('selected' as const) : ('filtered' as const),
          feature_enabled: true,
          counts: { completed: 1, pending: 0, skipped: 0, failed: 1 },
          results: [
            {
              session_id: 'sess-1',
              outcome: 'completed' as const,
              reason: null,
              shutdown_confirmed: true,
              retryable: false,
              status: 'stopped' as const,
              revoked: false,
            },
            {
              session_id: 'sess-2',
              outcome: 'failed' as const,
              reason: 'provider_unavailable',
              shutdown_confirmed: false,
              retryable: true,
              status: 'working' as const,
              revoked: false,
            },
          ],
          total_results: 2,
          page: 0,
          per_page: 100,
          total_pages: 1,
        }
        codeminionsAdminOperationsStore.bulk.activeOperation = op
        return op
      })
    const revokeSpy = vi.spyOn(codeminionsAdminOperationsStore, 'revokeSession').mockResolvedValue({
      action: 'revoke',
      outcome: 'completed',
      reason: null,
      shutdown_confirmed: true,
      retryable: false,
      session: makeSession({
        id: 'sess-1',
        status: 'stopped',
        state: 'stopped',
        revoked: true,
        shutdown_confirmed: true,
      }),
    })
    const retrySpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'retryBulkOperation')
      .mockRejectedValueOnce(new CodeMinionsAdminError({ status: 500, message: 'Retry failed' }))

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters({ project: 'alpha', status: ['working'] })}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    const row1 = await screen.findByTestId('codeminion-session-row-sess-1')

    // Single-row Revoke
    await user.click(within(row1).getByRole('button', { name: /^Revoke$/i }))
    await user.click(screen.getByTestId('session-action-confirm'))
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith('sess-1')
    })

    // Bulk selected Stop -> calls previewBulk with session_ids, then executeBulk with operation_id
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])
    await user.click(screen.getByRole('button', { name: /Stop selected/i }))

    await waitFor(() => {
      expect(previewSpy).toHaveBeenCalledWith({
        action: 'stop',
        scope: 'selected',
        session_ids: ['sess-1', 'sess-2'],
      })
    })
    const confirmBtn = await screen.findByTestId('session-action-confirm')
    await waitFor(() => expect(confirmBtn).toBeEnabled())
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Checked sessions — 2 eligible (0 ineligible)'
    )
    await user.click(confirmBtn)

    await waitFor(() => {
      expect(executeSpy).toHaveBeenCalledWith({ operation_id: 'op-sel-1' })
    })

    // Retry unfinished error feedback
    const retryBtn = await screen.findByRole('button', { name: /Retry unfinished/i })
    await user.click(retryBtn)
    await waitFor(() => {
      expect(retrySpy).toHaveBeenCalledWith('op-sel-1')
      expect(screen.getByTestId('bulk-outcome-poll-error')).toHaveTextContent('Retry failed')
    })

    // Dismiss BulkOutcomePanel
    await user.click(screen.getByRole('button', { name: /Dismiss/i }))
    expect(screen.queryByTestId('bulk-outcome-panel')).not.toBeInTheDocument()

    // Bulk filtered Revoke -> sends statuses (plural array) and omits page/per_page from filters
    await user.click(screen.getAllByRole('checkbox')[0])
    await user.click(screen.getByRole('button', { name: /Select all matching/i }))
    await user.click(screen.getByRole('button', { name: /Revoke selected/i }))

    await waitFor(() => {
      expect(previewSpy).toHaveBeenLastCalledWith({
        action: 'revoke',
        scope: 'filtered',
        filters: { project: 'alpha', statuses: ['working'] },
      })
    })
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'All matching sessions (current filters) — 40 eligible (5 ineligible)'
      )
    })
  })

  it('debounces session_id input changes via useDebouncedApply (CR-015)', async () => {
    vi.useFakeTimers()
    const onFiltersChange = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(makeEnvelope([]))

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={onFiltersChange}
        onViewSnapshots={vi.fn()}
      />
    )

    const sessionIdInput = screen.getByPlaceholderText(/Filter by session ID/i)
    fireEvent.change(sessionIdInput, { target: { value: 'sess-abc' } })

    expect(onFiltersChange).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(350)
    })

    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        session_id: 'sess-abc',
      })
    )
  })

  it('calls recoverActiveBulkOperation once on mount when access allows read', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(makeEnvelope([]))
    const recoverSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'recoverActiveBulkOperation')
      .mockResolvedValue(null)

    const { rerender } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(recoverSpy).toHaveBeenCalledTimes(1)
    })

    // Re-rendering with new filters should not re-trigger mount recovery
    rerender(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters({ status: ['working'] })}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(recoverSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('resumes recovery and restarts polling when re-mounting with a pending unpolled bulk operation', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(makeEnvelope([]))

    const pendingOp = {
      operation_id: 'op-paused-pending',
      action: 'stop' as const,
      scope: 'filtered' as const,
      feature_enabled: true,
      counts: { completed: 1, pending: 2, skipped: 0, failed: 0 },
      results: [],
      total_results: 3,
      page: 0,
      per_page: 100,
      total_pages: 1,
    }
    codeminionsAdminOperationsStore.bulk.activeOperation = pendingOp
    codeminionsAdminOperationsStore.stopBulkPolling()
    expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(false)

    const recoverSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'recoverActiveBulkOperation')
      .mockImplementation(async () => {
        codeminionsAdminOperationsStore.bulk.activeOperation = {
          ...pendingOp,
          counts: { completed: 2, pending: 1, skipped: 0, failed: 0 },
        }
        codeminionsAdminOperationsStore.bulk.isPolling = true
        return codeminionsAdminOperationsStore.bulk.activeOperation
      })

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(recoverSpy).toHaveBeenCalledTimes(1)
    })
    expect(codeminionsAdminOperationsStore.bulk.isPolling).toBe(true)
    expect(codeminionsAdminOperationsStore.bulk.activeOperation?.counts.completed).toBe(2)
  })

  it('clears selection, drops stale rows, and refetches when access scope narrows', async () => {
    const user = userEvent.setup()
    let resolveNarrowed!: (value: AdminListEnvelope<AdminSessionItem>) => void
    const listSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSessions')
      .mockResolvedValueOnce(
        makeEnvelope([
          makeSession({ id: 'sess-alpha', project: 'alpha' }),
          makeSession({ id: 'sess-beta', project: 'beta' }),
        ])
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveNarrowed = resolve
        })
      )

    const { rerender } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await screen.findByTestId('codeminion-session-row-sess-beta')

    // Select all rows on page
    await user.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByTestId('sessions-selection-scope')).toHaveTextContent('2 selected')

    // Narrow access from globalAdminAccess -> projectAdminAccess
    rerender(
      <SessionsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    // Selection and stale rows clear immediately before narrowed response resolves
    expect(screen.queryByTestId('sessions-selection-scope')).not.toBeInTheDocument()
    expect(screen.queryByTestId('codeminion-session-row-sess-beta')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2)
    })

    await act(async () => {
      resolveNarrowed(makeEnvelope([makeSession({ id: 'sess-alpha', project: 'alpha' })]))
    })

    expect(await screen.findByTestId('codeminion-session-row-sess-alpha')).toBeInTheDocument()
    expect(screen.queryByTestId('codeminion-session-row-sess-beta')).not.toBeInTheDocument()
  })

  it('re-runs recoverActiveBulkOperation when access scope narrows', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(makeEnvelope([]))
    const recoverSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'recoverActiveBulkOperation')
      .mockResolvedValue(null)

    const { rerender } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(recoverSpy).toHaveBeenCalledTimes(1)
    })

    // Narrow access scope -> must re-trigger recovery under the narrower scope
    rerender(
      <SessionsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(recoverSpy).toHaveBeenCalledTimes(2)
    })
  })

  it('dismisses open bulk confirmation modal and ignores late preview responses when access scope narrows', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([
        makeSession({ id: 'sess-alpha', project: 'alpha' }),
        makeSession({ id: 'sess-beta', project: 'beta' }),
      ])
    )
    vi.spyOn(codeminionsAdminOperationsStore, 'recoverActiveBulkOperation').mockResolvedValue(null)

    let resolvePreview!: (
      val: {
        operation_id: string
        action: 'stop'
        scope: 'selected'
        feature_enabled: boolean
        eligible_count: number
        ineligible_count: number
      } | null
    ) => void
    vi.spyOn(codeminionsAdminOperationsStore, 'previewBulk').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve
        })
    )

    const { rerender } = render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await screen.findByTestId('codeminion-session-row-sess-beta')
    await user.click(screen.getAllByRole('checkbox')[0])
    await user.click(screen.getByRole('button', { name: /Stop selected/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    // Narrow access scope while preview is in flight
    rerender(
      <SessionsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Late preview resolution must not reopen or repopulate modal state
    await act(async () => {
      resolvePreview({
        operation_id: 'op-stale-sel',
        action: 'stop',
        scope: 'selected',
        feature_enabled: true,
        eligible_count: 2,
        ineligible_count: 0,
      })
      await Promise.resolve()
    })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes bulk confirmation modal cleanly when previewBulk discards a stale response and returns null', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSessions').mockResolvedValue(
      makeEnvelope([makeSession({ id: 'sess-alpha', project: 'alpha' })])
    )
    vi.spyOn(codeminionsAdminOperationsStore, 'recoverActiveBulkOperation').mockResolvedValue(null)
    vi.spyOn(codeminionsAdminOperationsStore, 'previewBulk').mockResolvedValueOnce(null)

    render(
      <SessionsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSnapshots={vi.fn()}
      />
    )

    await screen.findByTestId('codeminion-session-row-sess-alpha')
    await user.click(screen.getAllByRole('checkbox')[0])
    await user.click(screen.getByRole('button', { name: /Stop selected/i }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
