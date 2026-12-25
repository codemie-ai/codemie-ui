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

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import BulkOutcomePanel, { toBulkOutcomeRow } from '../BulkOutcomePanel'
import SessionActionModal from '../SessionActionModal'

describe('BulkOutcomePanel', () => {
  it('renders all 4 outcome states and pending does not claim confirmed shutdown', () => {
    render(
      <BulkOutcomePanel
        title="Bulk stop results"
        results={[
          {
            session_id: 'sess-ok',
            outcome: 'completed',
            reason: null,
            shutdown_confirmed: true,
            retryable: false,
            status: 'stopped',
            revoked: false,
          },
          {
            session_id: 'sess-fail',
            outcome: 'failed',
            reason: 'provider_unavailable',
            shutdown_confirmed: false,
            retryable: true,
            status: 'working',
            revoked: false,
          },
          {
            session_id: 'sess-skip',
            outcome: 'skipped',
            reason: 'already_stopped',
            shutdown_confirmed: true,
            retryable: false,
            status: 'stopped',
            revoked: false,
          },
          {
            session_id: 'sess-pend',
            outcome: 'pending',
            reason: 'stop_in_progress',
            shutdown_confirmed: false,
            retryable: true,
            status: 'stopping',
            revoked: false,
          },
        ]}
      />
    )

    expect(screen.getByText('sess-ok')).toBeInTheDocument()
    expect(screen.getByText('sess-fail')).toBeInTheDocument()
    expect(screen.getByText('sess-skip')).toBeInTheDocument()
    expect(screen.getByText('sess-pend')).toBeInTheDocument()

    expect(screen.getByTestId('bulk-outcome-count-completed')).toHaveTextContent('1')
    expect(screen.getByTestId('bulk-outcome-count-failed')).toHaveTextContent('1')
    expect(screen.getByTestId('bulk-outcome-count-skipped')).toHaveTextContent('1')
    expect(screen.getByTestId('bulk-outcome-count-pending')).toHaveTextContent('1')

    const pendingNotice = screen.getByTestId('bulk-outcome-pending-notice')
    expect(pendingNotice).toHaveTextContent(/not yet confirmed/i)
    expect(pendingNotice).not.toHaveTextContent(/shutdown confirmed/i)
  })

  it('renders reason literally as plain text without HTML interpretation', () => {
    const rawReason = '<img src="x" onerror="alert(1)" /> <b>raw error</b>'
    const { container } = render(
      <BulkOutcomePanel
        results={[
          {
            session_id: 'sess-xss',
            outcome: 'failed',
            reason: rawReason,
            shutdown_confirmed: false,
            retryable: true,
            status: 'working',
            revoked: false,
          },
        ]}
      />
    )

    expect(screen.getByText(rawReason)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
  })

  it('renders Retry unfinished button when unfinished items exist and invokes callback', async () => {
    const user = userEvent.setup()
    const onRetryUnfinished = vi.fn()

    render(
      <BulkOutcomePanel
        results={[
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
            reason: 'shutdown_timeout',
            shutdown_confirmed: false,
            retryable: true,
            status: 'stopping',
            revoked: false,
          },
        ]}
        onRetryUnfinished={onRetryUnfinished}
      />
    )

    const retryBtn = screen.getByRole('button', { name: /Retry unfinished/i })
    expect(retryBtn).toBeEnabled()
    await user.click(retryBtn)

    expect(onRetryUnfinished).toHaveBeenCalledTimes(1)
  })

  it('hides Retry unfinished button when all items are completed or skipped', () => {
    render(
      <BulkOutcomePanel
        results={[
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
            outcome: 'skipped',
            reason: 'already_stopped',
            shutdown_confirmed: true,
            retryable: false,
            status: 'stopped',
            revoked: false,
          },
        ]}
        onRetryUnfinished={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: /Retry unfinished/i })).not.toBeInTheDocument()
  })

  it('prefers authoritative operation.counts when operation.results is paginated', () => {
    render(
      <BulkOutcomePanel
        operation={{
          operation_id: 'op-paginated',
          action: 'stop',
          scope: 'all',
          feature_enabled: true,
          counts: {
            completed: 300,
            pending: 150,
            skipped: 20,
            failed: 30,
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
              reason: 'shutdown_timeout',
              shutdown_confirmed: false,
              retryable: true,
              status: 'stopping',
              revoked: false,
            },
          ],
          total_results: 500,
          page: 0,
          per_page: 100,
          total_pages: 5,
        }}
      />
    )

    expect(screen.getByTestId('bulk-outcome-count-completed')).toHaveTextContent('300')
    expect(screen.getByTestId('bulk-outcome-count-pending')).toHaveTextContent('150')
    expect(screen.getByTestId('bulk-outcome-count-skipped')).toHaveTextContent('20')
    expect(screen.getByTestId('bulk-outcome-count-failed')).toHaveTextContent('30')
    expect(screen.getByTestId('bulk-outcome-pending-notice')).toBeInTheDocument()
  })

  it('maps canonical AdminBulkResultItem directly to generalized BulkOutcomeRow', () => {
    expect(
      toBulkOutcomeRow({
        session_id: 'sess-42',
        outcome: 'pending',
        reason: 'stop_in_progress',
        shutdown_confirmed: false,
        retryable: true,
        status: 'stopping',
        revoked: false,
      })
    ).toEqual({
      targetId: 'sess-42',
      outcome: 'pending',
      reason: 'stop_in_progress',
      shutdownConfirmed: false,
      retryable: true,
      status: 'stopping',
      revoked: false,
    })

    expect(
      toBulkOutcomeRow({
        session_id: 'sess-99',
        outcome: 'failed',
        reason: 'provider_unavailable',
        shutdown_confirmed: false,
        retryable: true,
        status: 'working',
        revoked: true,
      })
    ).toEqual({
      targetId: 'sess-99',
      outcome: 'failed',
      reason: 'provider_unavailable',
      shutdownConfirmed: false,
      retryable: true,
      status: 'working',
      revoked: true,
    })
  })

  it('renders outcome filter controls, range indicator, and pagination for paginated operations (AR-7)', async () => {
    const user = userEvent.setup()
    const onOutcomeFilterChange = vi.fn()
    const onPageChange = vi.fn()

    render(
      <BulkOutcomePanel
        operation={{
          operation_id: 'op-paginated-filter',
          action: 'stop',
          scope: 'all',
          feature_enabled: true,
          counts: { completed: 150, pending: 20, skipped: 10, failed: 65 },
          results: [
            {
              session_id: 'sess-101',
              outcome: 'failed',
              reason: 'shutdown_timeout',
              shutdown_confirmed: false,
              retryable: true,
              status: 'stopping',
              revoked: false,
            },
            {
              session_id: 'sess-102',
              outcome: 'failed',
              reason: 'provider_unavailable',
              shutdown_confirmed: false,
              retryable: true,
              status: 'working',
              revoked: false,
            },
          ],
          total_results: 245,
          page: 1,
          per_page: 100,
          total_pages: 3,
        }}
        outcomeFilter="all"
        onOutcomeFilterChange={onOutcomeFilterChange}
        onPageChange={onPageChange}
      />
    )

    expect(screen.getByTestId('bulk-outcome-range')).toHaveTextContent('Showing 101–102 of 245')
    expect(screen.getByTestId('bulk-outcome-page-indicator')).toHaveTextContent('Page 2 of 3')

    const filterGroup = screen.getByRole('group', { name: 'Filter bulk outcomes' })
    expect(filterGroup.tagName).toBe('FIELDSET')

    await user.click(screen.getByTestId('bulk-outcome-filter-failed'))
    expect(onOutcomeFilterChange).toHaveBeenCalledWith('failed')

    await user.click(screen.getByRole('button', { name: /Previous/i }))
    expect(onPageChange).toHaveBeenCalledWith(0)

    await user.click(screen.getByRole('button', { name: /Next/i }))
    expect(onPageChange).toHaveBeenCalledWith(2)
  })

  it('renders loading indicator and inline error when fetching filtered/paginated results', () => {
    render(
      <BulkOutcomePanel
        operation={{
          operation_id: 'op-loading',
          action: 'stop',
          scope: 'all',
          feature_enabled: true,
          counts: { completed: 10, pending: 0, skipped: 0, failed: 2 },
          results: [],
          total_results: 12,
          page: 0,
          per_page: 100,
          total_pages: 2,
        }}
        resultsLoading
        resultsError="Failed to load page 2"
        onPageChange={vi.fn()}
      />
    )

    expect(screen.getByTestId('bulk-outcome-results-loading')).toHaveTextContent(/Loading/i)
    expect(screen.getByTestId('bulk-outcome-results-error')).toHaveTextContent(
      'Failed to load page 2'
    )
  })
})

describe('SessionActionModal', () => {
  it('renders ConfirmationModal and InfoWarning with stop warning text and Cancel button', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()

    render(
      <SessionActionModal
        visible
        action="stop"
        sessionId="sess-100"
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Are you sure you want to stop session sess-100/i)).toBeInTheDocument()
    expect(screen.getByText(/background work/i)).toBeInTheDocument()
    expect(screen.getByText(/compute/i)).toBeInTheDocument()
    expect(screen.getByText(/does not wake sleeping sessions/i)).toBeInTheDocument()
    expect(screen.getByTestId('session-action-confirm')).toHaveTextContent('Stop session')

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i })
    await user.click(cancelBtn)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('renders revoke warning text explaining AC7 consequences (approvals, background work, no snapshot, new sessions allowed)', () => {
    render(
      <SessionActionModal
        visible
        action="revoke"
        sessionId="sess-200"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(
      screen.getByText(/Are you sure you want to revoke session sess-200/i)
    ).toBeInTheDocument()
    expect(screen.getByTestId('session-action-confirm')).toHaveTextContent('Revoke session')
    expect(screen.getByText(/pending approvals/i)).toBeInTheDocument()
    expect(screen.getByText(/no new recovery snapshot/i)).toBeInTheDocument()
    expect(screen.getByText(/new sessions/i)).toBeInTheDocument()
  })

  it('renders AC8 bulk-all disclosures covering all projects/pages, new sessions warning, and stopped resumable sessions for Revoke all (CR-012)', () => {
    render(
      <SessionActionModal
        visible
        action="revoke"
        scope="all"
        scopeLabel="5 eligible sessions across all projects and pages"
        count={5}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(
      screen.getByText(/all projects and pages regardless of active filters/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/new sessions can still start if enabled/i)).toBeInTheDocument()
    expect(screen.getByText(/previously stopped resumable sessions/i)).toBeInTheDocument()
  })

  it('locks confirm button while async onConfirm is in-flight via useInFlightGuard', async () => {
    const user = userEvent.setup()
    let resolveConfirm!: () => void
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve
        })
    )

    render(
      <SessionActionModal
        visible
        action="stop"
        sessionId="sess-300"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />
    )

    const confirmBtn = screen.getByTestId('session-action-confirm')
    expect(confirmBtn).toBeEnabled()

    await user.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(confirmBtn).toBeDisabled()

    await user.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledTimes(1)

    resolveConfirm()
    await waitFor(() => {
      expect(confirmBtn).toBeEnabled()
    })
  })

  it('respects external confirmDisabled prop', () => {
    render(
      <SessionActionModal
        visible
        action="revoke"
        sessionId="sess-400"
        confirmDisabled
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(screen.getByTestId('session-action-confirm')).toBeDisabled()
  })
})
