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
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import DatePicker from '@/components/form/DatePicker/DatePicker'
import BulkActions from '@/components/Table/BulkActions'
import Table from '@/components/Table/Table'
import { ButtonSize, ButtonType } from '@/constants'
import { useAbortController } from '@/hooks/useAbortController'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useScopedTableSelection } from '@/hooks/useScopedTableSelection'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import {
  type BulkOutcomeFilter,
  type BulkPollErrorState,
  CodeMinionsAdminError,
  codeminionsAdminOperationsStore,
  getAccessScopeKey,
} from '@/store/codeminionsAdminOperations'
import type {
  AdminAccess,
  AdminBulkPreviewResponse,
  AdminBulkSessionFilters,
  AdminSessionItem,
  AdminSessionsFilter,
  SessionStatus,
} from '@/types/entity/codeminionAdmin'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { formatWithPreference } from '@/utils/helpers'

import BulkOutcomePanel from './BulkOutcomePanel'
import SessionActionModal, { type SessionActionKind } from './SessionActionModal'
import {
  DEFAULT_PAGE,
  getSessionsFilterKey,
  type SessionsUrlFilterState,
  VALID_SESSION_STATUSES,
} from './urlFilters'

const DEBOUNCE_DELAY_MS = 300
const UNASSIGNED_PROJECT_VALUE = '__unassigned__'

export type AdminSessionRow = AdminSessionItem

export interface SessionsTabProps {
  access: AdminAccess | null
  filters: SessionsUrlFilterState
  onFiltersChange: (next: SessionsUrlFilterState) => void
  onViewSnapshots: (sessionId: string) => void
  refreshNonce?: number
}

interface PendingModalState {
  mode: 'single' | 'bulk'
  action: SessionActionKind
  sessionId?: string
  scope?: 'selected' | 'filtered'
  excludedCount?: number
}

const formatBulkModalScopeLabel = (
  pendingModal: PendingModalState | null,
  bulkPreview: AdminBulkPreviewResponse | null,
  fallbackScopeText: string
): string => {
  if (!bulkPreview) return fallbackScopeText
  const countsText = `${bulkPreview.eligible_count} eligible (${bulkPreview.ineligible_count} ineligible)`
  if (pendingModal?.scope === 'filtered') {
    const excludedCount = pendingModal.excludedCount ?? 0
    const excludedText = excludedCount > 0 ? `, ${excludedCount} excluded` : ''
    return `All matching sessions (current filters${excludedText}) — ${countsText}`
  }
  return `Checked sessions — ${countsText}`
}

const formatTimestamp = (value?: string | null): string =>
  formatWithPreference(value, { placeholder: '—' })

const formatErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

const canStopSessionRow = (row: AdminSessionItem, writeAllowed: boolean): boolean =>
  writeAllowed && Boolean(row.can_stop)

const canRevokeSessionRow = (row: AdminSessionItem, writeAllowed: boolean): boolean =>
  writeAllowed && Boolean(row.can_revoke)

interface BaseSessionFilters {
  revoked?: boolean
  unassigned?: boolean
  project?: string
  initiator?: string
  codeminion?: string
  session_id?: string
  started_from?: string
  started_to?: string
}

const buildBaseSessionsFilter = (filters: SessionsUrlFilterState): BaseSessionFilters => {
  const baseFilter: BaseSessionFilters = {}

  if (filters.revoked !== undefined) {
    baseFilter.revoked = filters.revoked
  }

  if (filters.unassigned) {
    baseFilter.unassigned = true
  } else if (filters.project) {
    baseFilter.project = filters.project
  }

  if (filters.initiator) {
    baseFilter.initiator = filters.initiator
  }

  if (filters.codeminion) {
    baseFilter.codeminion = filters.codeminion
  }

  if (filters.session_id) {
    baseFilter.session_id = filters.session_id
  }

  if (filters.started_from) {
    baseFilter.started_from = filters.started_from
  }

  if (filters.started_to) {
    baseFilter.started_to = filters.started_to
  }

  return baseFilter
}

const buildBulkSessionsFilter = (filters: SessionsUrlFilterState): AdminBulkSessionFilters => {
  const apiFilter: AdminBulkSessionFilters = buildBaseSessionsFilter(filters)

  if (filters.status.length > 0) {
    apiFilter.statuses = [...filters.status]
  }

  return apiFilter
}

const buildApiSessionsFilter = (filters: SessionsUrlFilterState): AdminSessionsFilter => {
  const apiFilter: AdminSessionsFilter = {
    page: filters.page,
    per_page: filters.per_page,
    ...buildBaseSessionsFilter(filters),
  }

  if (filters.status.length === 1) {
    apiFilter.status = filters.status[0]
  } else if (filters.status.length > 1) {
    apiFilter.status = filters.status
  }

  return apiFilter
}

const formatLatestSnapshot = (row: AdminSessionItem): string => {
  if (!row.latest_snapshot_state) return '—'
  if (row.latest_snapshot_reason) {
    return `${row.latest_snapshot_reason} · ${row.latest_snapshot_state}`
  }
  return row.latest_snapshot_state
}

const executeSingleSessionAction = async (
  action: SessionActionKind,
  sessionId: string
): Promise<void> => {
  if (action === 'stop') {
    await codeminionsAdminOperationsStore.stopSession(sessionId)
    return
  }
  await codeminionsAdminOperationsStore.revokeSession(sessionId)
}

const renderSessionIdCell = (row: AdminSessionItem) => (
  <span className="font-ui-code text-xs text-text-primary">{row.id}</span>
)

const renderSessionStatusCell = (row: AdminSessionItem) => (
  <div className="flex flex-wrap items-center gap-1.5">
    <span className="rounded border border-border-structural bg-surface-base-tertiary px-1.5 py-0.5 text-xs">
      {row.status}
    </span>
    {row.revoked && (
      <span className="rounded border border-failed-secondary/40 bg-failed-secondary/10 px-1.5 py-0.5 text-xs text-failed-secondary">
        Revoked
      </span>
    )}
  </div>
)

const renderSessionProjectCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-primary">
    {row.project?.trim() ? row.project_name || row.project : 'Unassigned'}
  </span>
)

const renderSessionInitiatorCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-primary">
    {row.initiator_name || row.initiator_email || row.initiator_id}
  </span>
)

const renderSessionCodeminionCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-secondary">
    {row.codeminion_name || row.assistant_id || '—'}
  </span>
)

const renderSessionCreatedAtCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-secondary">{formatTimestamp(row.created_at)}</span>
)

const renderSessionUpdatedAtCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-secondary">{formatTimestamp(row.updated_at)}</span>
)

const renderSessionLatestSnapshotCell = (row: AdminSessionItem) => (
  <span className="text-xs text-text-primary">{formatLatestSnapshot(row)}</span>
)

const renderSessionActionsCell = (
  row: AdminSessionItem,
  writeAllowed: boolean,
  onViewSnapshots: (sessionId: string) => void,
  openSingleModal: (action: SessionActionKind, sessionId: string) => void
) => {
  const allowStop = canStopSessionRow(row, writeAllowed)
  const allowRevoke = canRevokeSessionRow(row, writeAllowed)

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant={ButtonType.TERTIARY}
        size={ButtonSize.SMALL}
        onClick={(e) => {
          e.stopPropagation()
          onViewSnapshots(row.id)
        }}
      >
        View snapshots
      </Button>
      {allowStop && (
        <Button
          variant={ButtonType.SECONDARY}
          size={ButtonSize.SMALL}
          onClick={(e) => {
            e.stopPropagation()
            openSingleModal('stop', row.id)
          }}
        >
          Stop
        </Button>
      )}
      {allowRevoke && (
        <Button
          variant={ButtonType.DELETE}
          size={ButtonSize.SMALL}
          onClick={(e) => {
            e.stopPropagation()
            openSingleModal('revoke', row.id)
          }}
        >
          Revoke
        </Button>
      )}
    </div>
  )
}

const createSessionsCustomRenderColumns = ({
  writeAllowed,
  onViewSnapshots,
  openSingleModal,
}: {
  writeAllowed: boolean
  onViewSnapshots: (sessionId: string) => void
  openSingleModal: (action: SessionActionKind, sessionId: string) => void
}) => ({
  id: renderSessionIdCell,
  status: renderSessionStatusCell,
  project: renderSessionProjectCell,
  initiator: renderSessionInitiatorCell,
  codeminion: renderSessionCodeminionCell,
  created_at: renderSessionCreatedAtCell,
  updated_at: renderSessionUpdatedAtCell,
  latest_snapshot: renderSessionLatestSnapshotCell,
  actions: (row: AdminSessionItem) =>
    renderSessionActionsCell(row, writeAllowed, onViewSnapshots, openSingleModal),
})

const SessionsTab: FC<SessionsTabProps> = ({
  access,
  filters,
  onFiltersChange,
  onViewSnapshots,
  refreshNonce = 0,
}) => {
  const { bulk } = useSnapshot(codeminionsAdminOperationsStore)
  const { execute } = useAbortController()
  const fetchGenRef = useRef<number>(0)
  const previewGenRef = useRef<number>(0)
  const prevBulkPendingRef = useRef<boolean>(false)
  const lastRecoveredScopeKeyRef = useRef<string | null>(null)

  const [items, setItems] = useState<AdminSessionItem[]>([])
  const [total, setTotal] = useState<number>(0)
  const [totalPages, setTotalPages] = useState<number>(1)
  const [loading, setLoading] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState<number>(0)

  const [sessionIdDraft, setSessionIdDraft] = useState<string>(filters.session_id ?? '')
  const [initiatorDraft, setInitiatorDraft] = useState<string>(filters.initiator ?? '')

  const [pendingModal, setPendingModal] = useState<PendingModalState | null>(null)
  const [bulkPreview, setBulkPreview] = useState<AdminBulkPreviewResponse | null>(null)
  const [bulkPreviewLoading, setBulkPreviewLoading] = useState<boolean>(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [retryingBulk, setRetryingBulk] = useState<boolean>(false)
  const [retryError, setRetryError] = useState<BulkPollErrorState | null>(null)

  useEffect(() => {
    setSessionIdDraft(filters.session_id ?? '')
  }, [filters.session_id])

  useEffect(() => {
    setInitiatorDraft(filters.initiator ?? '')
  }, [filters.initiator])

  const applyTextDrafts = useCallback(() => {
    const nextSessionId = sessionIdDraft.trim() || undefined
    const nextInitiator = initiatorDraft.trim() || undefined

    if (nextSessionId === filters.session_id && nextInitiator === filters.initiator) {
      return
    }

    onFiltersChange({
      ...filters,
      page: DEFAULT_PAGE,
      session_id: nextSessionId,
      initiator: nextInitiator,
    })
  }, [sessionIdDraft, initiatorDraft, filters, onFiltersChange])

  const textDraftTuple = useMemo(
    () => ({
      session_id: sessionIdDraft,
      initiator: initiatorDraft,
    }),
    [sessionIdDraft, initiatorDraft]
  )

  useDebouncedApply(textDraftTuple, DEBOUNCE_DELAY_MS, applyTextDrafts)

  const accessScopeKey = useMemo(() => getAccessScopeKey(access), [access])
  const [trackedAccessScopeKey, setTrackedAccessScopeKey] = useState<string>(accessScopeKey)
  const prevModalScopeKeyRef = useRef<string>(accessScopeKey)

  if (trackedAccessScopeKey !== accessScopeKey) {
    setTrackedAccessScopeKey(accessScopeKey)
    setItems([])
    setTotal(0)
    setTotalPages(1)
    setPendingModal(null)
    setBulkPreview(null)
    setBulkPreviewLoading(false)
    setModalError(null)
  }

  useEffect(() => {
    if (prevModalScopeKeyRef.current === accessScopeKey) return
    prevModalScopeKeyRef.current = accessScopeKey
    previewGenRef.current += 1
  }, [accessScopeKey])

  const filterKey = useMemo(
    () => `${getSessionsFilterKey(filters)}::${accessScopeKey}`,
    [filters, accessScopeKey]
  )

  const fetchSessions = useCallback(async () => {
    fetchGenRef.current += 1
    const gen = fetchGenRef.current
    setLoading(true)
    setLoadError(null)
    try {
      const apiFilters = buildApiSessionsFilter(filters)
      const result = await execute((signal) =>
        codeminionsAdminOperationsStore.listSessions(apiFilters, { signal })
      )
      if (result === null || gen !== fetchGenRef.current) return

      setItems(result.items)
      setTotal(result.total)
      setTotalPages(Math.max(1, result.total_pages || 1))
    } catch (error) {
      if (gen !== fetchGenRef.current) return
      setLoadError(formatErrorMessage(error))
    } finally {
      if (gen === fetchGenRef.current) {
        setLoading(false)
      }
    }
  }, [execute, filters])

  useEffect(() => {
    fetchSessions()
  }, [fetchSessions, reloadTick, refreshNonce, accessScopeKey])

  useEffect(() => {
    if (!access?.can_read || lastRecoveredScopeKeyRef.current === accessScopeKey) return
    const isScopeChange = lastRecoveredScopeKeyRef.current !== null
    lastRecoveredScopeKeyRef.current = accessScopeKey
    const { activeOperation, isPolling } = codeminionsAdminOperationsStore.bulk
    if (!isScopeChange && activeOperation && (isPolling || activeOperation.counts.pending === 0)) {
      return
    }
    codeminionsAdminOperationsStore.recoverActiveBulkOperation().catch(() => {})
  }, [access?.can_read, accessScopeKey])

  const isBulkPending = (bulk.activeOperation?.counts.pending ?? 0) > 0

  useEffect(() => {
    if (prevBulkPendingRef.current && !isBulkPending && bulk.activeOperation) {
      setReloadTick((prev) => prev + 1)
    }
    prevBulkPendingRef.current = isBulkPending
  }, [isBulkPending, bulk.activeOperation])

  const writeAllowed = useMemo(() => {
    if (access) {
      return access.can_write
    }
    return items.some((row) => canStopSessionRow(row, true) || canRevokeSessionRow(row, true))
  }, [access, items])

  const isRowSelectable = useCallback(
    (row: AdminSessionItem) =>
      canStopSessionRow(row, writeAllowed) || canRevokeSessionRow(row, writeAllowed),
    [writeAllowed]
  )

  const getRowId = useCallback((row: AdminSessionItem) => row.id, [])

  const selection = useScopedTableSelection<AdminSessionItem, string>({
    items,
    getId: getRowId,
    isRowSelectable,
    totalCount: total,
    filterKey,
  })

  const statusSelectValue = filters.status.length > 0 ? filters.status[0] : ''

  let revokedSelectValue = ''
  if (filters.revoked === true) {
    revokedSelectValue = 'true'
  } else if (filters.revoked === false) {
    revokedSelectValue = 'false'
  }

  const projectSelectValue = useMemo(() => {
    if (filters.unassigned) return UNASSIGNED_PROJECT_VALUE
    return filters.project ?? ''
  }, [filters.project, filters.unassigned])

  const handleStatusChange = useCallback(
    (rawValue: string) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        status: rawValue ? [rawValue as SessionStatus] : [],
      })
    },
    [filters, onFiltersChange]
  )

  const handleRevokedChange = useCallback(
    (rawValue: string) => {
      let nextRevoked: boolean | undefined
      if (rawValue === 'true') {
        nextRevoked = true
      } else if (rawValue === 'false') {
        nextRevoked = false
      }
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        revoked: nextRevoked,
      })
    },
    [filters, onFiltersChange]
  )

  const handleProjectChange = useCallback(
    (rawValue: string) => {
      if (rawValue === UNASSIGNED_PROJECT_VALUE) {
        onFiltersChange({
          ...filters,
          page: DEFAULT_PAGE,
          project: undefined,
          unassigned: true,
        })
        return
      }

      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        project: rawValue || undefined,
        unassigned: undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleCodeminionChange = useCallback(
    (rawValue: string) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        codeminion: rawValue || undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleStartedFromChange = useCallback(
    (value: string | null) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        started_from: value ?? undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleStartedToChange = useCallback(
    (value: string | null) => {
      onFiltersChange({
        ...filters,
        page: DEFAULT_PAGE,
        started_to: value ?? undefined,
      })
    },
    [filters, onFiltersChange]
  )

  const handleClearFilters = useCallback(() => {
    setSessionIdDraft('')
    setInitiatorDraft('')
    onFiltersChange({
      page: DEFAULT_PAGE,
      per_page: filters.per_page,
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

  const openSingleModal = useCallback((action: SessionActionKind, sessionId: string) => {
    setModalError(null)
    setBulkPreview(null)
    setBulkPreviewLoading(false)
    setPendingModal({ mode: 'single', action, sessionId })
  }, [])

  const closeModal = useCallback(() => {
    previewGenRef.current += 1
    setPendingModal(null)
    setBulkPreview(null)
    setBulkPreviewLoading(false)
    setModalError(null)
  }, [])

  const openBulkModal = useCallback(
    async (action: SessionActionKind) => {
      previewGenRef.current += 1
      const reqGen = previewGenRef.current
      const scopeSnapshot = selection.scope
      const idsSnapshot = [...selection.selectedIdList]
      const excludedSnapshot = [...selection.excludedIdList]

      setModalError(null)
      setBulkPreview(null)
      setBulkPreviewLoading(true)
      setPendingModal({
        mode: 'bulk',
        action,
        scope: scopeSnapshot,
        excludedCount: excludedSnapshot.length,
      })

      try {
        const preview = await codeminionsAdminOperationsStore.previewBulk({
          action,
          scope: scopeSnapshot,
          ...(scopeSnapshot === 'selected'
            ? { session_ids: idsSnapshot }
            : {
                filters: buildBulkSessionsFilter(filters),
                ...(excludedSnapshot.length > 0 ? { excluded_session_ids: excludedSnapshot } : {}),
              }),
        })
        if (previewGenRef.current === reqGen) {
          if (preview === null) {
            closeModal()
          } else {
            setBulkPreview(preview)
          }
        }
      } catch (error) {
        if (previewGenRef.current === reqGen) {
          setModalError(formatErrorMessage(error))
        }
      } finally {
        if (previewGenRef.current === reqGen) {
          setBulkPreviewLoading(false)
        }
      }
    },
    [selection.scope, selection.selectedIdList, selection.excludedIdList, filters, closeModal]
  )

  const handleConfirmModal = useCallback(async () => {
    if (!pendingModal) return
    setModalError(null)

    try {
      if (pendingModal.mode === 'single' && pendingModal.sessionId) {
        await executeSingleSessionAction(pendingModal.action, pendingModal.sessionId)
      } else if (pendingModal.mode === 'bulk') {
        if (!bulkPreview?.operation_id || bulkPreview.eligible_count <= 0) {
          return
        }
        setRetryError(null)
        await codeminionsAdminOperationsStore.executeBulk({
          operation_id: bulkPreview.operation_id,
        })
        selection.clearSelection()
      }

      closeModal()
      setReloadTick((prev) => prev + 1)
    } catch (error) {
      setModalError(formatErrorMessage(error))
    }
  }, [pendingModal, bulkPreview, selection, closeModal])

  const handleBulkOutcomeFilterChange = useCallback((outcome: BulkOutcomeFilter) => {
    setRetryError(null)
    codeminionsAdminOperationsStore.setBulkResultsFilter(outcome).catch(() => {
      // Error state is recorded on codeminionsAdminOperationsStore.bulk.resultsError.
    })
  }, [])

  const handleBulkOutcomePageChange = useCallback((page: number) => {
    setRetryError(null)
    codeminionsAdminOperationsStore.setBulkResultsPage(page).catch(() => {
      // Error state is recorded on codeminionsAdminOperationsStore.bulk.resultsError.
    })
  }, [])

  const handleRetryUnfinished = useCallback(async () => {
    const operationId = bulk.activeOperation?.operation_id
    if (!operationId) return
    setRetryingBulk(true)
    setRetryError(null)
    try {
      await codeminionsAdminOperationsStore.retryBulkOperation(operationId)
      setReloadTick((prev) => prev + 1)
    } catch (error) {
      setRetryError({
        status: error instanceof CodeMinionsAdminError ? error.status : 0,
        code: error instanceof CodeMinionsAdminError ? error.code : null,
        message: formatErrorMessage(error),
        isTimeout: error instanceof CodeMinionsAdminError ? error.isTimeout : false,
      })
    } finally {
      setRetryingBulk(false)
    }
  }, [bulk.activeOperation?.operation_id])

  const columnDefinitions = useMemo<ColumnDefinition[]>(
    () => [
      ...(writeAllowed
        ? [{ key: 'selection', type: DefinitionTypes.Selection, headClassNames: 'w-[40px]' }]
        : []),
      { key: 'id', label: 'Session ID', type: DefinitionTypes.Custom },
      { key: 'status', label: 'Status', type: DefinitionTypes.Custom },
      { key: 'project', label: 'Project', type: DefinitionTypes.Custom },
      { key: 'initiator', label: 'Initiator', type: DefinitionTypes.Custom },
      { key: 'codeminion', label: 'CodeMinion', type: DefinitionTypes.Custom },
      { key: 'created_at', label: 'Started', type: DefinitionTypes.Custom },
      { key: 'updated_at', label: 'Updated', type: DefinitionTypes.Custom },
      { key: 'latest_snapshot', label: 'Latest snapshot', type: DefinitionTypes.Custom },
      { key: 'actions', label: 'Actions', type: DefinitionTypes.Custom },
    ],
    [writeAllowed]
  )

  const customRenderColumns = useMemo(
    () =>
      createSessionsCustomRenderColumns({
        writeAllowed,
        onViewSnapshots,
        openSingleModal,
      }),
    [writeAllowed, onViewSnapshots, openSingleModal]
  )

  let bulkActionsSelectionLabel: string | undefined
  let bulkScopeText = `${selection.selectedCount} selected`
  if (selection.isAllMatching) {
    const excludedCount = selection.excludedIdList.length
    bulkActionsSelectionLabel =
      excludedCount > 0
        ? `All ${selection.matchingCount} matching sessions (${excludedCount} excluded)`
        : `All ${selection.matchingCount} matching sessions`
    bulkScopeText = `${bulkActionsSelectionLabel} — eligible count confirmed before action`
  }

  const bulkModalScopeLabel = formatBulkModalScopeLabel(pendingModal, bulkPreview, bulkScopeText)

  const bulkConfirmDisabled =
    pendingModal?.mode === 'bulk' &&
    (bulkPreviewLoading || !bulkPreview?.operation_id || bulkPreview.eligible_count <= 0)

  const showSessionBulkOutcome = Boolean(bulk.activeOperation)

  return (
    <div className="flex flex-col gap-3" data-testid="codeminions-sessions-tab">
      <div className="flex flex-wrap items-end gap-2">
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
          <span>Status</span>
          <select
            aria-label="Status filter"
            value={statusSelectValue}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All statuses</option>
            {VALID_SESSION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>Revoked</span>
          <select
            aria-label="Revoked filter"
            value={revokedSelectValue}
            onChange={(e) => handleRevokedChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All</option>
            <option value="true">Revoked</option>
            <option value="false">Not revoked</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-text-secondary">
          <span>Project</span>
          <select
            aria-label="Project filter"
            value={projectSelectValue}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All projects</option>
            {(access?.projects ?? []).map((proj) => (
              <option key={proj.name} value={proj.name}>
                {proj.display_name || proj.name}
              </option>
            ))}
            {Boolean(access?.can_view_unassigned) && (
              <option value={UNASSIGNED_PROJECT_VALUE}>Unassigned</option>
            )}
          </select>
        </label>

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
          <span>CodeMinion</span>
          <select
            aria-label="CodeMinion filter"
            value={filters.codeminion ?? ''}
            onChange={(e) => handleCodeminionChange(e.target.value)}
            className="h-8 rounded-md border border-border-structural bg-surface-base-primary px-2 text-xs text-text-primary"
          >
            <option value="">All CodeMinions</option>
            {(access?.codeminions ?? []).map((cm) => (
              <option key={cm.id} value={cm.id}>
                {cm.name || cm.id}
              </option>
            ))}
            {filters.codeminion &&
              !(access?.codeminions ?? []).some((cm) => cm.id === filters.codeminion) && (
                <option value={filters.codeminion}>{filters.codeminion}</option>
              )}
          </select>
        </label>

        <div className="w-40">
          <DatePicker
            id="sessions-started-from"
            label="Started from"
            value={filters.started_from ?? null}
            onChange={handleStartedFromChange}
            placeholder="From date"
          />
        </div>

        <div className="w-40">
          <DatePicker
            id="sessions-started-to"
            label="Started to"
            value={filters.started_to ?? null}
            onChange={handleStartedToChange}
            placeholder="To date"
          />
        </div>

        <Button variant={ButtonType.TERTIARY} size={ButtonSize.SMALL} onClick={handleClearFilters}>
          Clear filters
        </Button>
      </div>

      {writeAllowed && selection.selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <BulkActions {...selection.bulkActionsProps} selectionLabel={bulkActionsSelectionLabel}>
            <span
              data-testid="sessions-selection-scope"
              className="self-center px-1 text-xs text-text-secondary"
            >
              {bulkScopeText}
            </span>
            {selection.canSelectAllMatching && (
              <Button
                variant={ButtonType.TERTIARY}
                size={ButtonSize.SMALL}
                onClick={selection.selectAllMatching}
              >
                {`Select all matching (${total})`}
              </Button>
            )}
            <Button
              variant={ButtonType.SECONDARY}
              size={ButtonSize.SMALL}
              onClick={() => openBulkModal('stop')}
            >
              Stop selected
            </Button>
            <Button
              variant={ButtonType.DELETE}
              size={ButtonSize.SMALL}
              onClick={() => openBulkModal('revoke')}
            >
              Revoke selected
            </Button>
          </BulkActions>
        </div>
      )}

      {loadError && (
        <TableLoadErrorBanner
          title="Failed to load CodeMinions sessions."
          detail={loadError}
          onRetry={() => setReloadTick((prev) => prev + 1)}
          testId="sessions-load-error-banner"
        />
      )}

      {showSessionBulkOutcome && (
        <BulkOutcomePanel
          title={
            bulk.activeOperation?.action === 'revoke'
              ? 'Bulk revoke sessions outcome'
              : 'Bulk stop sessions outcome'
          }
          targetLabel="Session"
          operation={bulk.activeOperation}
          outcomeFilter={bulk.resultsOutcomeFilter}
          onOutcomeFilterChange={handleBulkOutcomeFilterChange}
          onPageChange={handleBulkOutcomePageChange}
          isPolling={bulk.isPolling}
          pollError={bulk.pollError ?? retryError}
          resultsLoading={bulk.resultsLoading}
          resultsError={bulk.resultsError}
          retrying={retryingBulk}
          onRetryUnfinished={handleRetryUnfinished}
          onDismiss={() => {
            setRetryError(null)
            codeminionsAdminOperationsStore.clearBulkState()
          }}
        />
      )}

      <Table<AdminSessionItem>
        ariaLabel="CodeMinions sessions"
        idPath="id"
        rowTestIdPrefix="codeminion-session-row"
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
        {...(writeAllowed ? selection.tableProps : {})}
      />

      {pendingModal && (
        <SessionActionModal
          visible
          action={pendingModal.action}
          scope={pendingModal.mode === 'single' ? 'single' : pendingModal.scope}
          sessionId={pendingModal.mode === 'single' ? pendingModal.sessionId : undefined}
          scopeLabel={pendingModal.mode === 'bulk' ? bulkModalScopeLabel : undefined}
          count={pendingModal.mode === 'bulk' ? bulkPreview?.eligible_count : 1}
          confirmDisabled={bulkConfirmDisabled}
          errorMessage={modalError}
          onCancel={closeModal}
          onConfirm={handleConfirmModal}
        />
      )}
    </div>
  )
}

export default SessionsTab
