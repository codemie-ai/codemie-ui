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

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal/ConfirmationModal'
import InfoWarning from '@/components/InfoWarning/InfoWarning'
import Table from '@/components/Table/Table'
import { ButtonSize, ButtonType, InfoWarningType } from '@/constants'
import { useAbortController } from '@/hooks/useAbortController'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useInFlightGuard } from '@/hooks/useInFlightGuard'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import {
  CodeMinionsAdminError,
  codeminionsAdminOperationsStore,
  getAccessScopeKey,
} from '@/store/codeminionsAdminOperations'
import type {
  AdminAccess,
  AdminSnapshotItem,
  AdminSnapshotsFilter,
  SnapshotRowState,
} from '@/types/entity/codeminionAdmin'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { formatWithPreference } from '@/utils/helpers'

import { DEFAULT_PAGE, type SnapshotsUrlFilterState, VALID_SNAPSHOT_STATES } from './urlFilters'

const DEBOUNCE_DELAY_MS = 300

export type AdminSnapshotRow = AdminSnapshotItem

export interface SnapshotsTabProps {
  access: AdminAccess | null
  filters: SnapshotsUrlFilterState
  onFiltersChange: (next: SnapshotsUrlFilterState) => void
  onViewSession: (sessionId: string) => void
  refreshNonce?: number
}

const formatTimestamp = (value?: string | null): string =>
  formatWithPreference(value, { placeholder: '—' })

const formatLiteralError = (error: unknown): string => {
  if (error instanceof CodeMinionsAdminError) {
    if (error.code && !error.message.includes(error.code)) {
      return `${error.code}: ${error.message}`
    }
    return error.message
  }
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

const canDeleteSnapshotRow = (row: AdminSnapshotItem, writeAllowed: boolean): boolean =>
  writeAllowed && Boolean(row.can_delete)

const buildApiSnapshotsFilter = (filters: SnapshotsUrlFilterState): AdminSnapshotsFilter => {
  const apiFilter: AdminSnapshotsFilter = {
    page: filters.page,
    per_page: filters.per_page,
  }

  if (filters.unassigned) {
    apiFilter.unassigned = true
  } else if (filters.project) {
    apiFilter.project = filters.project
  }

  if (filters.initiator) {
    apiFilter.initiator = filters.initiator
  }

  if (filters.session_id) {
    apiFilter.session_id = filters.session_id
  }

  if (filters.state.length === 1) {
    apiFilter.state = filters.state[0]
  } else if (filters.state.length > 1) {
    apiFilter.state = filters.state
  }

  return apiFilter
}

const renderSnapshotIdCell = (row: AdminSnapshotRow) => (
  <span className="font-ui-code text-xs text-text-primary">{row.id}</span>
)

const renderSnapshotSessionIdCell = (
  row: AdminSnapshotRow,
  onViewSession: (sessionId: string) => void
) =>
  row.session_id ? (
    <button
      type="button"
      className="font-ui-code text-xs text-accent-primary underline-offset-2 hover:underline"
      onClick={(e) => {
        e.stopPropagation()
        if (row.session_id) {
          onViewSession(row.session_id)
        }
      }}
    >
      {row.session_id}
    </button>
  ) : (
    <span className="text-xs text-text-secondary">—</span>
  )

const renderSnapshotProjectCell = (row: AdminSnapshotRow) => (
  <span className="text-xs text-text-primary">
    {row.project?.trim() ? row.project_name || row.project : 'Unassigned'}
  </span>
)

const renderSnapshotCodeminionCell = (row: AdminSnapshotRow) => (
  <span className="text-xs text-text-secondary">
    {row.codeminion_name || row.assistant_id || '—'}
  </span>
)

const renderSnapshotInitiatorCell = (row: AdminSnapshotRow) => (
  <span className="text-xs text-text-primary">
    {row.initiator_name || row.initiator_email || row.initiator_id}
  </span>
)

const renderSnapshotTakenAtCell = (row: AdminSnapshotRow) => (
  <span className="text-xs text-text-secondary">{formatTimestamp(row.taken_at)}</span>
)

const renderSnapshotReasonCell = (row: AdminSnapshotRow) => (
  <span className="text-xs text-text-secondary">{row.reason || '—'}</span>
)

const renderSnapshotStateCell = (row: AdminSnapshotRow) => (
  <span className="rounded border border-border-structural bg-surface-base-tertiary px-1.5 py-0.5 text-xs">
    {row.state}
  </span>
)

const renderSnapshotActionsCell = (
  row: AdminSnapshotRow,
  writeAllowed: boolean,
  openDeleteModal: (snapshotId: string) => void
) => {
  if (!canDeleteSnapshotRow(row, writeAllowed)) {
    return null
  }

  return (
    <Button
      variant={ButtonType.DELETE}
      size={ButtonSize.SMALL}
      onClick={(e) => {
        e.stopPropagation()
        openDeleteModal(row.id)
      }}
    >
      Delete
    </Button>
  )
}

const createSnapshotsCustomRenderColumns = ({
  writeAllowed,
  onViewSession,
  openDeleteModal,
}: {
  writeAllowed: boolean
  onViewSession: (sessionId: string) => void
  openDeleteModal: (snapshotId: string) => void
}) => ({
  id: renderSnapshotIdCell,
  session_id: (row: AdminSnapshotRow) => renderSnapshotSessionIdCell(row, onViewSession),
  project: renderSnapshotProjectCell,
  codeminion: renderSnapshotCodeminionCell,
  initiator: renderSnapshotInitiatorCell,
  taken_at: renderSnapshotTakenAtCell,
  reason: renderSnapshotReasonCell,
  state: renderSnapshotStateCell,
  actions: (row: AdminSnapshotRow) => renderSnapshotActionsCell(row, writeAllowed, openDeleteModal),
})

const SnapshotsTab: FC<SnapshotsTabProps> = ({
  access,
  filters,
  onFiltersChange,
  onViewSession,
  refreshNonce = 0,
}) => {
  const { execute } = useAbortController()
  const { inFlight: deleteInFlight, tryBegin: tryBeginDelete, end: endDelete } = useInFlightGuard()
  const fetchGenRef = useRef<number>(0)

  const [items, setItems] = useState<AdminSnapshotItem[]>([])
  const [total, setTotal] = useState<number>(0)
  const [totalPages, setTotalPages] = useState<number>(1)
  const [loading, setLoading] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState<number>(0)

  const [initiatorDraft, setInitiatorDraft] = useState<string>(filters.initiator ?? '')
  const [sessionIdDraft, setSessionIdDraft] = useState<string>(filters.session_id ?? '')

  const [pendingDeleteSnapshotId, setPendingDeleteSnapshotId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    setInitiatorDraft(filters.initiator ?? '')
  }, [filters.initiator])

  useEffect(() => {
    setSessionIdDraft(filters.session_id ?? '')
  }, [filters.session_id])

  const applyTextDrafts = useCallback(() => {
    const nextInitiator = initiatorDraft.trim() || undefined
    const nextSessionId = sessionIdDraft.trim() || undefined

    if (nextInitiator === filters.initiator && nextSessionId === filters.session_id) {
      return
    }

    onFiltersChange({
      ...filters,
      page: DEFAULT_PAGE,
      initiator: nextInitiator,
      session_id: nextSessionId,
    })
  }, [initiatorDraft, sessionIdDraft, filters, onFiltersChange])

  const textDraftTuple = useMemo(
    () => ({ initiator: initiatorDraft, session_id: sessionIdDraft }),
    [initiatorDraft, sessionIdDraft]
  )

  useDebouncedApply(textDraftTuple, DEBOUNCE_DELAY_MS, applyTextDrafts)

  const accessScopeKey = useMemo(() => getAccessScopeKey(access), [access])
  const [trackedAccessScopeKey, setTrackedAccessScopeKey] = useState<string>(accessScopeKey)

  if (trackedAccessScopeKey !== accessScopeKey) {
    setTrackedAccessScopeKey(accessScopeKey)
    setItems([])
    setTotal(0)
    setTotalPages(1)
    setPendingDeleteSnapshotId(null)
    setDeleteError(null)
  }

  const fetchSnapshots = useCallback(async () => {
    fetchGenRef.current += 1
    const gen = fetchGenRef.current
    setLoading(true)
    setLoadError(null)
    try {
      const apiFilters = buildApiSnapshotsFilter(filters)
      const result = await execute((signal) =>
        codeminionsAdminOperationsStore.listSnapshots(apiFilters, { signal })
      )
      if (result === null || gen !== fetchGenRef.current) return

      setItems(result.items)
      setTotal(result.total)
      setTotalPages(Math.max(1, result.total_pages || 1))
    } catch (error) {
      if (gen !== fetchGenRef.current) return
      setLoadError(formatLiteralError(error))
    } finally {
      if (gen === fetchGenRef.current) {
        setLoading(false)
      }
    }
  }, [execute, filters])

  useEffect(() => {
    fetchSnapshots()
  }, [fetchSnapshots, reloadTick, refreshNonce, accessScopeKey])

  const writeAllowed = useMemo(() => {
    if (access) {
      return access.can_write
    }
    return items.some((row) => canDeleteSnapshotRow(row, true))
  }, [access, items])

  const stateSelectValue = filters.state.length > 0 ? filters.state[0] : ''

  const handleProjectChange = useCallback(
    (rawValue: string) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        project: rawValue || undefined,
        unassigned: undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleUnassignedChange = useCallback(
    (checked: boolean) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        project: checked ? undefined : filters.project,
        unassigned: checked ? true : undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleStateChange = useCallback(
    (rawValue: string) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        state: rawValue ? [rawValue as SnapshotRowState] : [],
      })
    },
    [filters, onFiltersChange]
  )

  const handleClearFilters = useCallback(() => {
    setInitiatorDraft('')
    setSessionIdDraft('')
    onFiltersChange({
      page: DEFAULT_PAGE,
      per_page: filters.per_page,
      project: undefined,
      unassigned: undefined,
      initiator: undefined,
      session_id: undefined,
      state: [],
    })
  }, [filters.per_page, onFiltersChange])

  const handlePaginationChange = useCallback(
    (nextPage: number, nextPerPage?: number) => {
      onFiltersChange({
        ...filters,
        page: nextPage,
        per_page: nextPerPage ?? filters.per_page,
      })
    },
    [filters, onFiltersChange]
  )

  const openDeleteModal = useCallback((snapshotId: string) => {
    setDeleteError(null)
    setPendingDeleteSnapshotId(snapshotId)
  }, [])

  const handleCancelDelete = useCallback(() => {
    if (deleteInFlight) return
    setPendingDeleteSnapshotId(null)
    setDeleteError(null)
  }, [deleteInFlight])

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteSnapshotId) return
    if (!tryBeginDelete()) return
    setDeleteError(null)
    try {
      await codeminionsAdminOperationsStore.deleteSnapshot(pendingDeleteSnapshotId)
      setPendingDeleteSnapshotId(null)
      setReloadTick((prev) => prev + 1)
    } catch (error) {
      setDeleteError(formatLiteralError(error))
    } finally {
      endDelete()
    }
  }, [pendingDeleteSnapshotId, tryBeginDelete, endDelete])

  const columnDefinitions = useMemo<ColumnDefinition[]>(
    () => [
      { key: 'id', label: 'Snapshot ID', type: DefinitionTypes.Custom },
      { key: 'session_id', label: 'Session ID', type: DefinitionTypes.Custom },
      { key: 'project', label: 'Project', type: DefinitionTypes.Custom },
      { key: 'codeminion', label: 'CodeMinion', type: DefinitionTypes.Custom },
      { key: 'initiator', label: 'Initiator', type: DefinitionTypes.Custom },
      { key: 'taken_at', label: 'Creation time', type: DefinitionTypes.Custom },
      { key: 'reason', label: 'Reason', type: DefinitionTypes.Custom },
      { key: 'state', label: 'State', type: DefinitionTypes.Custom },
      ...(writeAllowed ? [{ key: 'actions', label: 'Actions', type: DefinitionTypes.Custom }] : []),
    ],
    [writeAllowed]
  )

  const customRenderColumns = useMemo(
    () =>
      createSnapshotsCustomRenderColumns({
        writeAllowed,
        onViewSession,
        openDeleteModal,
      }),
    [writeAllowed, onViewSession, openDeleteModal]
  )

  return (
    <div className="flex flex-col gap-3" data-testid="codeminions-snapshots-tab">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>Project</span>
          <select
            aria-label="Project filter"
            value={filters.project ?? ''}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All projects</option>
            {(access?.projects ?? []).map((proj) => (
              <option key={proj.name} value={proj.name}>
                {proj.display_name || proj.name}
              </option>
            ))}
          </select>
        </label>

        {Boolean(access?.can_view_unassigned) && (
          <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border-structural bg-surface-base-primary px-2.5 text-xs text-text-primary">
            <input
              type="checkbox"
              aria-label="Unassigned filter"
              checked={Boolean(filters.unassigned)}
              onChange={(e) => handleUnassignedChange(e.target.checked)}
            />
            <span>Unassigned</span>
          </label>
        )}

        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>Initiator</span>
          <input
            type="text"
            value={initiatorDraft}
            onChange={(e) => setInitiatorDraft(e.target.value)}
            placeholder="Filter by initiator..."
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2.5 text-xs text-text-primary"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>Session ID</span>
          <input
            type="text"
            value={sessionIdDraft}
            onChange={(e) => setSessionIdDraft(e.target.value)}
            placeholder="Filter by session ID..."
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2.5 text-xs text-text-primary"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>State</span>
          <select
            aria-label="State filter"
            value={stateSelectValue}
            onChange={(e) => handleStateChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All states</option>
            {VALID_SNAPSHOT_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </label>

        <Button variant={ButtonType.TERTIARY} size={ButtonSize.SMALL} onClick={handleClearFilters}>
          Clear filters
        </Button>
      </div>

      {loadError && (
        <TableLoadErrorBanner
          title="Failed to load CodeMinions snapshots."
          detail={loadError}
          onRetry={() => setReloadTick((prev) => prev + 1)}
          testId="snapshots-load-error-banner"
        />
      )}

      <Table<AdminSnapshotRow>
        ariaLabel="CodeMinions snapshots"
        idPath="id"
        rowTestIdPrefix="codeminion-snapshot-row"
        items={items}
        loading={loading}
        columnDefinitions={columnDefinitions}
        customRenderColumns={customRenderColumns}
        pagination={{
          page: filters.page,
          totalPages,
          perPage: filters.per_page,
          totalCount: total,
        }}
        showTotalCount
        onPaginationChange={handlePaginationChange}
      />

      {pendingDeleteSnapshotId && (
        <ConfirmationModal
          visible
          header="Delete snapshot"
          message={`Are you sure you want to permanently delete snapshot ${pendingDeleteSnapshotId}?`}
          confirmText="Delete snapshot"
          cancelText="Cancel"
          confirmButtonType={ButtonType.DELETE}
          confirmDisabled={deleteInFlight}
          confirmTestId="snapshot-delete-confirm"
          cancelTestId="snapshot-delete-cancel"
          hideIcon
          onCancel={handleCancelDelete}
          onConfirm={handleConfirmDelete}
        >
          <InfoWarning
            type={InfoWarningType.ERROR}
            header="Permanent deletion"
            message="Deleting this snapshot is irreversible and permanently removes the recovery option and continuation state for the associated session."
            className="mt-2"
          />
          {deleteError && (
            <p
              role="alert"
              data-testid="snapshot-delete-error"
              className="mt-2 rounded border border-failed-secondary/40 bg-failed-secondary/10 px-2.5 py-1.5 text-xs text-failed-secondary"
            >
              {deleteError}
            </p>
          )}
        </ConfirmationModal>
      )}
    </div>
  )
}

export default SnapshotsTab
