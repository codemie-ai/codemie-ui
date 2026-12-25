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
  AdminSnapshotItem,
  SnapshotRowState,
} from '@/types/entity/codeminionAdmin'
import { formatWithPreference } from '@/utils/helpers'

import SnapshotsTab from '../SnapshotsTab'
import {
  DEFAULT_PAGE,
  DEFAULT_PER_PAGE,
  type SnapshotsUrlFilterState,
  VALID_SNAPSHOT_STATES,
} from '../urlFilters'

const makeFilters = (
  overrides: Partial<SnapshotsUrlFilterState> = {}
): SnapshotsUrlFilterState => ({
  page: DEFAULT_PAGE,
  per_page: DEFAULT_PER_PAGE,
  state: [],
  ...overrides,
})

const makeSnapshot = (overrides: Partial<AdminSnapshotItem> = {}): AdminSnapshotItem => ({
  id: 'snap-1',
  session_id: 'sess-1',
  project: 'alpha',
  project_name: 'Alpha Project',
  assistant_id: 'asst-1',
  codeminion_name: 'Builder Minion',
  initiator_id: 'user-1',
  initiator_name: 'Alice Admin',
  initiator_email: 'alice@example.com',
  taken_at: '2026-12-20T10:00:00Z',
  reason: 'suspend',
  state: 'ready',
  tag_name: 'tag-1',
  uid: 'uid-1',
  template_name: 'tpl-1',
  can_delete: true,
  ...overrides,
})

const makeEnvelope = (
  items: AdminSnapshotItem[],
  overrides: Partial<AdminListEnvelope<AdminSnapshotItem>> = {}
): AdminListEnvelope<AdminSnapshotItem> => ({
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
  projects: [
    { name: 'alpha', display_name: 'Alpha Project', can_write: true },
    { name: 'beta', display_name: 'Beta Project', can_write: true },
  ],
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
  projects: [{ name: 'alpha', display_name: 'Alpha Project', can_write: true }],
  codeminions: [],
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

describe('SnapshotsTab', () => {
  beforeEach(() => {
    codeminionsAdminOperationsStore.reset()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders all 8 AC11 columns, shows Unassigned for null project, and has no CodeMinion filter or bulk selection', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([
        makeSnapshot({
          id: 'snap-null-proj',
          session_id: 'sess-42',
          project: null,
          project_name: null,
          codeminion_name: 'Runner Minion',
          initiator_name: 'Bob Builder',
          reason: 'phase_switch',
          state: 'delete_failed',
        }),
      ])
    )

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-snapshot-row-snap-null-proj')

    expect(screen.getByRole('columnheader', { name: 'Snapshot ID' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Session ID' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'CodeMinion' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Initiator' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Creation time' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Reason' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'State' })).toBeInTheDocument()

    expect(within(row).getByText('snap-null-proj')).toBeInTheDocument()
    expect(within(row).getByText('sess-42')).toBeInTheDocument()
    expect(within(row).getByText('Unassigned')).toBeInTheDocument()
    expect(within(row).getByText('Runner Minion')).toBeInTheDocument()
    expect(within(row).getByText('Bob Builder')).toBeInTheDocument()
    expect(
      within(row).getByText(formatWithPreference('2026-12-20T10:00:00Z', { placeholder: '—' }))
    ).toBeInTheDocument()
    expect(within(row).getByText('phase_switch')).toBeInTheDocument()
    expect(within(row).getByText('delete_failed')).toBeInTheDocument()

    // No CodeMinion filter input
    expect(screen.queryByPlaceholderText(/CodeMinion/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /CodeMinion/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: /CodeMinion/i })).not.toBeInTheDocument()

    // No bulk delete or row selection checkboxes
    expect(screen.queryByRole('button', { name: /Delete selected/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete all/i })).not.toBeInTheDocument()
    expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('supports all 5 AC11 filters (project, unassigned, initiator, session_id, state)', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(makeEnvelope([]))

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={onFiltersChange}
        onViewSession={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(codeminionsAdminOperationsStore.listSnapshots).toHaveBeenCalled()
    })

    const projectFilter = screen.getByLabelText(/Project filter/i)
    await user.selectOptions(projectFilter, 'alpha')
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        project: 'alpha',
        unassigned: undefined,
      })
    )

    const unassignedToggle = screen.getByLabelText(/Unassigned/i)
    await user.click(unassignedToggle)
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        project: undefined,
        unassigned: true,
      })
    )

    const stateFilter = screen.getByLabelText(/State filter/i)
    for (const state of VALID_SNAPSHOT_STATES) {
      expect(within(stateFilter).getByRole('option', { name: state })).toBeInTheDocument()
    }

    await user.selectOptions(stateFilter, 'delete_failed' satisfies SnapshotRowState)
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        state: ['delete_failed'],
      })
    )
  })

  it('debounces initiator and session_id text filter changes via useDebouncedApply', async () => {
    vi.useFakeTimers()
    const onFiltersChange = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(makeEnvelope([]))

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={onFiltersChange}
        onViewSession={vi.fn()}
      />
    )

    const initiatorInput = screen.getByPlaceholderText(/Filter by initiator/i)
    const sessionIdInput = screen.getByPlaceholderText(/Filter by session ID/i)

    fireEvent.change(initiatorInput, { target: { value: 'alice@example.com' } })
    fireEvent.change(sessionIdInput, { target: { value: 'sess-99' } })

    expect(onFiltersChange).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(350)
    })

    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 0,
        initiator: 'alice@example.com',
        session_id: 'sess-99',
      })
    )
  })

  it('resets all filters cleanly when Clear filters is clicked', async () => {
    const user = userEvent.setup()
    const onFiltersChange = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(makeEnvelope([]))

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters({
          page: 2,
          per_page: 50,
          project: 'alpha',
          initiator: 'alice',
          session_id: 'sess-1',
          state: ['ready'],
        })}
        onFiltersChange={onFiltersChange}
        onViewSession={vi.fn()}
      />
    )

    const clearButton = screen.getByRole('button', { name: /Clear filters/i })
    await user.click(clearButton)

    expect(onFiltersChange).toHaveBeenCalledWith({
      page: 0,
      per_page: 50,
      project: undefined,
      unassigned: undefined,
      initiator: undefined,
      session_id: undefined,
      state: [],
    })
  })

  it('invokes Session ID jump callback when Session ID link is clicked', async () => {
    const user = userEvent.setup()
    const onViewSession = vi.fn()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([makeSnapshot({ id: 'snap-jump', session_id: 'sess-jump-9' })])
    )

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={onViewSession}
      />
    )

    const jumpBtn = await screen.findByRole('button', { name: 'sess-jump-9' })
    await user.click(jumpBtn)

    expect(onViewSession).toHaveBeenCalledWith('sess-jump-9')
  })

  it('hides Delete button for Auditor (write_scope=none) and rows with can_delete=false', async () => {
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([
        makeSnapshot({
          id: 'snap-audit',
          can_delete: false,
        }),
      ])
    )

    const { rerender } = render(
      <SnapshotsTab
        access={auditorAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('snap-audit')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: /^Delete$/i })).not.toBeInTheDocument()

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

    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([
        makeSnapshot({
          id: 'snap-deletable',
          project: 'alpha',
          can_delete: true,
        }),
        makeSnapshot({
          id: 'snap-protected',
          project: 'beta',
          can_delete: false,
        }),
      ])
    )

    rerender(
      <SnapshotsTab
        access={dualRoleAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
        refreshNonce={1}
      />
    )

    const deletableRow = await screen.findByTestId('codeminion-snapshot-row-snap-deletable')
    const protectedRow = screen.getByTestId('codeminion-snapshot-row-snap-protected')

    expect(within(deletableRow).getByRole('button', { name: /^Delete$/i })).toBeInTheDocument()
    expect(
      within(protectedRow).queryByRole('button', { name: /^Delete$/i })
    ).not.toBeInTheDocument()
  })

  it('opens Delete modal confirming irreversibility, supports Cancel, locks while in-flight, and refreshes on 200', async () => {
    const user = userEvent.setup()
    const listSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSnapshots')
      .mockResolvedValue(makeEnvelope([makeSnapshot({ id: 'snap-del-1' })]))

    let resolveDelete!: (value: AdminSnapshotItem) => void
    const deletePromise = new Promise<AdminSnapshotItem>((resolve) => {
      resolveDelete = resolve
    })
    const deleteSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'deleteSnapshot')
      .mockReturnValue(deletePromise)

    render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-snapshot-row-snap-del-1')
    await user.click(within(row).getByRole('button', { name: /^Delete$/i }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/snap-del-1/)).toBeInTheDocument()
    expect(within(dialog).getByText(/irreversible/i)).toBeInTheDocument()

    // Cancel closes modal without calling deleteSnapshot
    await user.click(screen.getByTestId('snapshot-delete-cancel'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(deleteSpy).not.toHaveBeenCalled()

    // Re-open and confirm; verify in-flight lock prevents duplicate calls
    await user.click(within(row).getByRole('button', { name: /^Delete$/i }))
    const confirmBtn = screen.getByTestId('snapshot-delete-confirm')
    await user.click(confirmBtn)

    expect(confirmBtn).toBeDisabled()
    fireEvent.click(confirmBtn)
    expect(deleteSpy).toHaveBeenCalledTimes(1)
    expect(deleteSpy).toHaveBeenCalledWith('snap-del-1')

    await act(async () => {
      resolveDelete(makeSnapshot({ id: 'snap-del-1', state: 'deleted', can_delete: false }))
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(listSpy).toHaveBeenCalledTimes(2)
    })
  })

  it('reports 409 (conflict) and 503 (provider_unavailable / delete_failed) literally in plain text without false success', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([makeSnapshot({ id: 'snap-err-1' })])
    )
    const deleteSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'deleteSnapshot')
      .mockRejectedValueOnce(
        new CodeMinionsAdminError({
          status: 409,
          code: 'conflict',
          message: 'Snapshot state conflict',
        })
      )
      .mockRejectedValueOnce(
        new CodeMinionsAdminError({
          status: 503,
          code: 'provider_unavailable',
          message: '<script>alert(1)</script> Storage backend unavailable',
        })
      )

    const { container } = render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-snapshot-row-snap-err-1')
    await user.click(within(row).getByRole('button', { name: /^Delete$/i }))
    await user.click(screen.getByTestId('snapshot-delete-confirm'))

    const err409 = await screen.findByTestId('snapshot-delete-error')
    expect(err409).toHaveTextContent('conflict')
    expect(err409).toHaveTextContent('Snapshot state conflict')
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    // Retry and receive 503 provider_unavailable
    await user.click(screen.getByTestId('snapshot-delete-confirm'))

    const err503 = await screen.findByTestId('snapshot-delete-error')
    expect(err503).toHaveTextContent('provider_unavailable')
    expect(err503).toHaveTextContent('<script>alert(1)</script> Storage backend unavailable')
    expect(container.querySelector('script')).toBeNull()
    expect(deleteSpy).toHaveBeenCalledTimes(2)
  })

  it('renders TableLoadErrorBanner with plain-text literal error when listSnapshots fails', async () => {
    const rawErr = '<img src=x onerror=alert(1)> provider_unavailable'
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockRejectedValue(
      new CodeMinionsAdminError({ status: 503, code: 'provider_unavailable', message: rawErr })
    )

    const { container } = render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    const banner = await screen.findByTestId('snapshots-load-error-banner')
    expect(banner).toHaveTextContent(rawErr)
    expect(container.querySelector('img')).toBeNull()
  })

  it('hides Unassigned checkbox when can_view_unassigned is false and passes exact API filter payload without owner shim (CR-006, CR-019, CR-021, CR-030)', async () => {
    const listSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSnapshots')
      .mockResolvedValue(makeEnvelope([]))

    render(
      <SnapshotsTab
        access={projectAdminAccess}
        filters={makeFilters({
          page: 2,
          per_page: 25,
          project: 'alpha',
          initiator: 'bob@example.com',
          session_id: 'sess-77',
          state: ['delete_failed'],
        })}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    expect(screen.queryByLabelText(/Unassigned/i)).not.toBeInTheDocument()
    expect(
      within(screen.getByLabelText(/Project filter/i)).getByRole('option', {
        name: 'Alpha Project',
      })
    ).toHaveValue('alpha')

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        {
          page: 2,
          per_page: 25,
          project: 'alpha',
          initiator: 'bob@example.com',
          session_id: 'sess-77',
          state: 'delete_failed',
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
    })
  })

  it('drops stale rows and refetches when access scope narrows', async () => {
    let resolveNarrowed!: (value: AdminListEnvelope<AdminSnapshotItem>) => void
    const listSpy = vi
      .spyOn(codeminionsAdminOperationsStore, 'listSnapshots')
      .mockResolvedValueOnce(
        makeEnvelope([
          makeSnapshot({ id: 'snap-alpha', project: 'alpha' }),
          makeSnapshot({ id: 'snap-beta', project: 'beta' }),
        ])
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveNarrowed = resolve
        })
      )

    const { rerender } = render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    await screen.findByTestId('codeminion-snapshot-row-snap-beta')

    rerender(
      <SnapshotsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    // Stale beta row clears immediately and triggers refetch
    expect(screen.queryByTestId('codeminion-snapshot-row-snap-beta')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2)
    })

    await act(async () => {
      resolveNarrowed(makeEnvelope([makeSnapshot({ id: 'snap-alpha', project: 'alpha' })]))
    })

    expect(await screen.findByTestId('codeminion-snapshot-row-snap-alpha')).toBeInTheDocument()
    expect(screen.queryByTestId('codeminion-snapshot-row-snap-beta')).not.toBeInTheDocument()
  })

  it('dismisses open Delete snapshot modal and clears stale delete error when access scope narrows', async () => {
    const user = userEvent.setup()
    vi.spyOn(codeminionsAdminOperationsStore, 'listSnapshots').mockResolvedValue(
      makeEnvelope([makeSnapshot({ id: 'snap-beta', project: 'beta' })])
    )
    vi.spyOn(codeminionsAdminOperationsStore, 'deleteSnapshot').mockRejectedValueOnce(
      new CodeMinionsAdminError({ status: 409, code: 'conflict', message: 'Conflict on beta' })
    )

    const { rerender } = render(
      <SnapshotsTab
        access={globalAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    const row = await screen.findByTestId('codeminion-snapshot-row-snap-beta')
    await user.click(within(row).getByRole('button', { name: /^Delete$/i }))
    await user.click(screen.getByTestId('snapshot-delete-confirm'))
    expect(await screen.findByTestId('snapshot-delete-error')).toHaveTextContent('Conflict on beta')

    // Narrow access scope -> modal and stale error clear immediately
    rerender(
      <SnapshotsTab
        access={projectAdminAccess}
        filters={makeFilters()}
        onFiltersChange={vi.fn()}
        onViewSession={vi.fn()}
      />
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByTestId('snapshot-delete-error')).not.toBeInTheDocument()
  })
})
