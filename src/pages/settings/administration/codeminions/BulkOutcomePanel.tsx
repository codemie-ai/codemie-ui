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

import { FC, useMemo } from 'react'

import Button from '@/components/Button'
import { ButtonSize, ButtonType } from '@/constants'
import type { BulkOutcomeFilter, BulkPollErrorState } from '@/store/codeminionsAdminOperations'
import type {
  ActionOutcome,
  AdminBulkCounts,
  AdminBulkOperationResponse,
  AdminBulkResultItem,
} from '@/types/entity/codeminionAdmin'
import { cn } from '@/utils/utils'

export interface BulkOutcomeRow {
  targetId: string
  outcome: ActionOutcome
  reason: string | null
  retryable: boolean
  status?: string | null
  revoked?: boolean | null
  shutdownConfirmed?: boolean | null
}

export interface BulkOutcomePanelProps {
  title?: string
  targetLabel?: string
  operation?: AdminBulkOperationResponse | null
  results?: readonly AdminBulkResultItem[]
  rows?: readonly BulkOutcomeRow[]
  outcomeFilter?: BulkOutcomeFilter
  onOutcomeFilterChange?: (outcome: BulkOutcomeFilter) => void
  onPageChange?: (page: number) => void
  isPolling?: boolean
  pollError?: BulkPollErrorState | null
  resultsLoading?: boolean
  resultsError?: string | null
  retrying?: boolean
  onRetryUnfinished?: () => void
  onDismiss?: () => void
  className?: string
}

const OUTCOME_LABELS: Record<ActionOutcome, string> = {
  completed: 'Completed',
  pending: 'Pending',
  skipped: 'Skipped',
  failed: 'Failed',
}

const OUTCOME_BADGE_CLASSES: Record<ActionOutcome, string> = {
  completed: 'bg-success-secondary/20 text-success-primary border-success-secondary/40',
  failed: 'bg-failed-secondary/20 text-failed-secondary border-failed-secondary/40',
  skipped: 'bg-surface-base-tertiary text-text-secondary border-border-structural',
  pending: 'bg-aborted-primary/20 text-text-primary border-aborted-primary/50',
}

const FILTER_OPTIONS: readonly { value: BulkOutcomeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'failed', label: 'Failed' },
  { value: 'pending', label: 'Pending' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'completed', label: 'Completed' },
]

export const toBulkOutcomeRow = (item: AdminBulkResultItem): BulkOutcomeRow => ({
  targetId: item.session_id,
  outcome: item.outcome,
  reason: item.reason,
  retryable: item.retryable,
  status: item.status,
  revoked: item.revoked,
  shutdownConfirmed: item.shutdown_confirmed,
})

const getFilterCount = (counts: AdminBulkCounts, filter: BulkOutcomeFilter): number => {
  if (filter === 'all') {
    return counts.completed + counts.pending + counts.skipped + counts.failed
  }
  return counts[filter]
}

const formatResultsRange = (
  rowCount: number,
  page: number,
  perPage: number,
  totalResults: number
): string => {
  if (totalResults <= 0 || rowCount <= 0) {
    return `Showing 0 of ${Math.max(0, totalResults)}`
  }
  const start = page * perPage + 1
  const end = Math.min(totalResults, start + rowCount - 1)
  return `Showing ${start}–${end} of ${totalResults}`
}

interface BulkOutcomeFilterBarProps {
  counts: AdminBulkCounts
  activeFilter: BulkOutcomeFilter
  onChange: (outcome: BulkOutcomeFilter) => void
}

const BulkOutcomeFilterBar: FC<BulkOutcomeFilterBarProps> = ({
  counts,
  activeFilter,
  onChange,
}) => (
  <fieldset
    className="m-0 mt-2 flex flex-wrap items-center gap-1.5 border-0 p-0"
    aria-label="Filter bulk outcomes"
  >
    {FILTER_OPTIONS.map((option) => {
      const active = activeFilter === option.value
      const count = getFilterCount(counts, option.value)
      return (
        <button
          key={option.value}
          type="button"
          data-testid={`bulk-outcome-filter-${option.value}`}
          aria-pressed={active}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded border px-2 py-0.5 text-xs transition-colors',
            active
              ? 'border-accent-primary bg-accent-primary/15 font-medium text-text-primary'
              : 'border-border-structural bg-surface-base-primary text-text-secondary hover:text-text-primary'
          )}
        >
          {option.label} ({count})
        </button>
      )
    })}
  </fieldset>
)

interface BulkOutcomePaginationBarProps {
  page: number
  totalPages: number
  rangeLabel: string
  loading?: boolean
  onPageChange?: (page: number) => void
}

const BulkOutcomePaginationBar: FC<BulkOutcomePaginationBarProps> = ({
  page,
  totalPages,
  rangeLabel,
  loading = false,
  onPageChange,
}) => (
  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
    <span data-testid="bulk-outcome-range">{rangeLabel}</span>
    {totalPages > 1 && onPageChange && (
      <div className="flex items-center gap-2">
        <Button
          variant={ButtonType.TERTIARY}
          size={ButtonSize.SMALL}
          disabled={loading || page <= 0}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <span data-testid="bulk-outcome-page-indicator">
          Page {page + 1} of {totalPages}
        </span>
        <Button
          variant={ButtonType.TERTIARY}
          size={ButtonSize.SMALL}
          disabled={loading || page + 1 >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    )}
  </div>
)

const BulkOutcomePanel: FC<BulkOutcomePanelProps> = ({
  title = 'Bulk operation outcome',
  targetLabel = 'Session',
  operation,
  results,
  rows: externalRows,
  outcomeFilter = 'all',
  onOutcomeFilterChange,
  onPageChange,
  isPolling = false,
  pollError = null,
  resultsLoading = false,
  resultsError = null,
  retrying = false,
  onRetryUnfinished,
  onDismiss,
  className,
}) => {
  const rows = useMemo<BulkOutcomeRow[]>(() => {
    if (externalRows) {
      return [...externalRows]
    }
    const source = results ?? operation?.results ?? []
    return source.map(toBulkOutcomeRow)
  }, [externalRows, results, operation?.results])

  const counts = useMemo<AdminBulkCounts>(() => {
    if (operation) {
      return operation.counts
    }

    return rows.reduce(
      (acc, row) => {
        acc[row.outcome] += 1
        return acc
      },
      { completed: 0, pending: 0, skipped: 0, failed: 0 }
    )
  }, [rows, operation])

  const hasPending = counts.pending > 0
  const hasUnconfirmedShutdown =
    hasPending || rows.some((row) => row.outcome !== 'skipped' && !row.shutdownConfirmed)
  const hasUnfinished = counts.pending > 0 || counts.failed > 0 || rows.some((row) => row.retryable)

  if (!operation && rows.length === 0) {
    return null
  }

  const page = operation?.page ?? 0
  const perPage = operation?.per_page ?? Math.max(1, rows.length)
  const totalResults = operation?.total_results ?? rows.length
  const totalPages = operation?.total_pages ?? 1
  const showRangeOrPagination =
    totalPages > 1 || totalResults > rows.length || outcomeFilter !== 'all'
  const rangeLabel = formatResultsRange(rows.length, page, perPage, totalResults)

  return (
    <section
      aria-label={title}
      data-testid="bulk-outcome-panel"
      className={cn(
        'mt-3 rounded-lg border border-border-structural bg-surface-base-secondary p-3 text-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold text-text-primary">{title}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-success-secondary/40 bg-success-secondary/10 px-2 py-0.5">
              Completed:{' '}
              <strong data-testid="bulk-outcome-count-completed">{counts.completed}</strong>
            </span>
            <span className="rounded border border-aborted-primary/50 bg-aborted-primary/15 px-2 py-0.5">
              Pending: <strong data-testid="bulk-outcome-count-pending">{counts.pending}</strong>
            </span>
            <span className="rounded border border-border-structural bg-surface-base-tertiary px-2 py-0.5">
              Skipped: <strong data-testid="bulk-outcome-count-skipped">{counts.skipped}</strong>
            </span>
            <span className="rounded border border-failed-secondary/40 bg-failed-secondary/10 px-2 py-0.5">
              Failed: <strong data-testid="bulk-outcome-count-failed">{counts.failed}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onRetryUnfinished && hasUnfinished && (
            <Button
              variant={ButtonType.SECONDARY}
              size={ButtonSize.SMALL}
              disabled={retrying || isPolling}
              onClick={onRetryUnfinished}
            >
              Retry unfinished
            </Button>
          )}
          {onDismiss && (
            <Button variant={ButtonType.TERTIARY} size={ButtonSize.SMALL} onClick={onDismiss}>
              Dismiss
            </Button>
          )}
        </div>
      </div>

      {onOutcomeFilterChange && (
        <BulkOutcomeFilterBar
          counts={counts}
          activeFilter={outcomeFilter}
          onChange={onOutcomeFilterChange}
        />
      )}

      {resultsLoading && (
        <p
          data-testid="bulk-outcome-results-loading"
          aria-live="polite"
          className="mt-2 text-xs text-text-secondary"
        >
          Loading results...
        </p>
      )}

      {resultsError && (
        <p
          role="alert"
          data-testid="bulk-outcome-results-error"
          className="mt-2 rounded border border-failed-secondary/40 bg-failed-secondary/10 px-2.5 py-1.5 text-failed-secondary"
        >
          {resultsError}
        </p>
      )}

      {hasUnconfirmedShutdown && (
        <p
          data-testid="bulk-outcome-pending-notice"
          className="mt-2 rounded border border-aborted-primary/50 bg-aborted-primary/15 px-2.5 py-1.5 text-text-primary"
        >
          Some targets are still pending or failed; shutdown is not yet confirmed for every session.
        </p>
      )}

      {pollError && (
        <p
          role="alert"
          data-testid="bulk-outcome-poll-error"
          className="mt-2 rounded border border-failed-secondary/40 bg-failed-secondary/10 px-2.5 py-1.5 text-failed-secondary"
        >
          {pollError.message}
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-2 max-h-60 overflow-auto rounded border border-border-structural">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border-structural bg-surface-base-tertiary text-text-secondary">
                <th className="px-2.5 py-1.5 font-medium">{targetLabel}</th>
                <th className="px-2.5 py-1.5 font-medium">Outcome</th>
                <th className="px-2.5 py-1.5 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={`${row.targetId}-${index}`}
                  className="border-b border-border-structural/60 last:border-b-0"
                >
                  <td className="px-2.5 py-1.5 font-ui-code text-text-primary">{row.targetId}</td>
                  <td className="px-2.5 py-1.5">
                    <span
                      className={cn(
                        'inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium',
                        OUTCOME_BADGE_CLASSES[row.outcome]
                      )}
                    >
                      {OUTCOME_LABELS[row.outcome]}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5 text-text-secondary">{row.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showRangeOrPagination && (
        <BulkOutcomePaginationBar
          page={page}
          totalPages={totalPages}
          rangeLabel={rangeLabel}
          loading={resultsLoading}
          onPageChange={onPageChange}
        />
      )}
    </section>
  )
}

export default BulkOutcomePanel
