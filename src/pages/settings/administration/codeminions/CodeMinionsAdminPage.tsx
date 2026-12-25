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
import { useNavigate, useSearchParams } from 'react-router'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import InfoWarning from '@/components/InfoWarning/InfoWarning'
import Tabs, { type Tab } from '@/components/Tabs/Tabs'
import { ButtonSize, ButtonType, InfoWarningType } from '@/constants'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import {
  codeminionsAdminOperationsStore,
  getAccessScopeKey,
} from '@/store/codeminionsAdminOperations'
import type { AdminAccess, AdminBulkPreviewResponse } from '@/types/entity/codeminionAdmin'

import SessionActionModal, { type SessionActionKind } from './SessionActionModal'
import SessionsTab from './SessionsTab'
import SnapshotsTab from './SnapshotsTab'
import {
  buildSessionSnapshotsJumpParams,
  buildTabSwitchParams,
  type CodeMinionsAdminTab,
  DEFAULT_PAGE,
  parseAdminTab,
  parseSessionsUrlFilters,
  parseSnapshotsUrlFilters,
  type SessionsUrlFilterState,
  type SnapshotsUrlFilterState,
  serializeSessionsUrlFilters,
  serializeSnapshotsUrlFilters,
} from './urlFilters'

const ACCESS_REVALIDATE_INTERVAL_MS = 30_000

const formatErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

const CodeMinionsAdminPage: FC = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { access, accessStatus, accessError, authExpired, counts } = useSnapshot(
    codeminionsAdminOperationsStore
  )

  const [visitAccessVerified, setVisitAccessVerified] = useState<boolean>(false)
  const [sessionsRefreshNonce, setSessionsRefreshNonce] = useState<number>(0)

  const [pendingBulkAllAction, setPendingBulkAllAction] = useState<SessionActionKind | null>(null)
  const [bulkAllPreview, setBulkAllPreview] = useState<AdminBulkPreviewResponse | null>(null)
  const [bulkAllPreviewLoading, setBulkAllPreviewLoading] = useState<boolean>(false)
  const [bulkAllError, setBulkAllError] = useState<string | null>(null)

  const isMountedRef = useRef<boolean>(true)
  const previewRequestIdRef = useRef<number>(0)

  const probeAccess = useCallback(async () => {
    try {
      await codeminionsAdminOperationsStore.fetchAccess()
      if (isMountedRef.current) {
        setVisitAccessVerified(true)
      }
    } catch {
      // Access status, lockout, and error state are owned by codeminionsAdminOperationsStore.
    }
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    probeAccess()

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !codeminionsAdminOperationsStore.authExpired) {
        probeAccess()
      }
    }

    const handleWindowFocus = () => {
      if (!codeminionsAdminOperationsStore.authExpired) {
        probeAccess()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    globalThis.addEventListener('focus', handleWindowFocus)
    const intervalId = globalThis.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !codeminionsAdminOperationsStore.authExpired &&
        codeminionsAdminOperationsStore.accessStatus !== 'forbidden'
      ) {
        probeAccess()
      }
    }, ACCESS_REVALIDATE_INTERVAL_MS)

    return () => {
      isMountedRef.current = false
      globalThis.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      globalThis.removeEventListener('focus', handleWindowFocus)
      codeminionsAdminOperationsStore.stopBulkPolling()
    }
  }, [probeAccess])

  const effectiveAccess: AdminAccess | null =
    !visitAccessVerified ||
    accessStatus === 'forbidden' ||
    accessStatus === 'disabled' ||
    accessStatus === 'error' ||
    authExpired
      ? null
      : access

  useEffect(() => {
    if (accessStatus === 'forbidden') {
      navigate('/settings/administration', { replace: true })
    }
  }, [accessStatus, navigate])

  const activeTab: CodeMinionsAdminTab = useMemo(() => parseAdminTab(searchParams), [searchParams])

  const sessionsFilters = useMemo(() => parseSessionsUrlFilters(searchParams), [searchParams])

  const snapshotsFilters = useMemo(() => parseSnapshotsUrlFilters(searchParams), [searchParams])

  const handleTabChange = useCallback(
    (nextTab: CodeMinionsAdminTab) => {
      setSearchParams(buildTabSwitchParams(searchParams, nextTab), { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const handleSessionsFiltersChange = useCallback(
    (next: SessionsUrlFilterState) => {
      setSearchParams(serializeSessionsUrlFilters(next, { includeTab: true }), { replace: true })
    },
    [setSearchParams]
  )

  const handleSnapshotsFiltersChange = useCallback(
    (next: SnapshotsUrlFilterState) => {
      setSearchParams(serializeSnapshotsUrlFilters(next, { includeTab: true }), { replace: true })
    },
    [setSearchParams]
  )

  const handleViewSnapshots = useCallback(
    (sessionId: string) => {
      setSearchParams(buildSessionSnapshotsJumpParams(sessionId, searchParams), { replace: false })
    },
    [searchParams, setSearchParams]
  )

  const handleViewSession = useCallback(
    (sessionId: string) => {
      setSearchParams(
        serializeSessionsUrlFilters(
          {
            page: DEFAULT_PAGE,
            per_page: snapshotsFilters.per_page,
            session_id: sessionId,
          },
          { includeTab: true }
        ),
        { replace: false }
      )
    },
    [snapshotsFilters.per_page, setSearchParams]
  )

  const closeBulkAllModal = useCallback(() => {
    previewRequestIdRef.current += 1
    setPendingBulkAllAction(null)
    setBulkAllPreview(null)
    setBulkAllError(null)
    setBulkAllPreviewLoading(false)
  }, [])

  const accessScopeKey = useMemo(() => getAccessScopeKey(effectiveAccess), [effectiveAccess])
  const prevAccessScopeKeyRef = useRef<string | null>(null)

  useEffect(() => {
    const prevKey = prevAccessScopeKeyRef.current
    prevAccessScopeKeyRef.current = accessScopeKey
    if (prevKey === null || prevKey === 'none' || prevKey === accessScopeKey) return
    codeminionsAdminOperationsStore.invalidateCounts()
    closeBulkAllModal()
  }, [accessScopeKey, closeBulkAllModal])

  const openBulkAllModal = useCallback(
    async (kind: SessionActionKind) => {
      previewRequestIdRef.current += 1
      const requestId = previewRequestIdRef.current
      setPendingBulkAllAction(kind)
      setBulkAllPreview(null)
      setBulkAllError(null)
      setBulkAllPreviewLoading(true)

      try {
        const preview = await codeminionsAdminOperationsStore.previewBulk({
          action: kind,
          scope: 'all',
        })
        if (previewRequestIdRef.current === requestId) {
          if (preview === null) {
            closeBulkAllModal()
          } else {
            setBulkAllPreview(preview)
          }
        }
      } catch (error) {
        if (previewRequestIdRef.current === requestId) {
          setBulkAllError(formatErrorMessage(error))
        }
      } finally {
        if (previewRequestIdRef.current === requestId) {
          setBulkAllPreviewLoading(false)
        }
      }
    },
    [closeBulkAllModal]
  )

  const handleConfirmBulkAll = useCallback(async () => {
    if (
      !pendingBulkAllAction ||
      !bulkAllPreview?.operation_id ||
      bulkAllPreview.eligible_count <= 0
    ) {
      return
    }
    setBulkAllError(null)
    try {
      await codeminionsAdminOperationsStore.executeBulk({
        operation_id: bulkAllPreview.operation_id,
      })
      closeBulkAllModal()
      setSessionsRefreshNonce((prev) => prev + 1)
    } catch (error) {
      setBulkAllError(formatErrorMessage(error))
    }
  }, [pendingBulkAllAction, bulkAllPreview, closeBulkAllModal])

  const tabs = useMemo<Tab<CodeMinionsAdminTab>[]>(
    () => [
      {
        id: 'sessions',
        testId: 'codeminions-tab-sessions',
        label:
          counts.sessions === null ? (
            'Sessions'
          ) : (
            <span>
              Sessions{' '}
              <span className="text-text-secondary" data-testid="sessions-tab-count">
                ({counts.sessions})
              </span>
            </span>
          ),
        element:
          activeTab === 'sessions' ? (
            <SessionsTab
              access={effectiveAccess}
              filters={sessionsFilters}
              onFiltersChange={handleSessionsFiltersChange}
              onViewSnapshots={handleViewSnapshots}
              refreshNonce={sessionsRefreshNonce}
            />
          ) : null,
      },
      {
        id: 'snapshots',
        testId: 'codeminions-tab-snapshots',
        label:
          counts.snapshots === null ? (
            'Snapshots'
          ) : (
            <span>
              Snapshots{' '}
              <span className="text-text-secondary" data-testid="snapshots-tab-count">
                ({counts.snapshots})
              </span>
            </span>
          ),
        element:
          activeTab === 'snapshots' ? (
            <SnapshotsTab
              access={effectiveAccess}
              filters={snapshotsFilters}
              onFiltersChange={handleSnapshotsFiltersChange}
              onViewSession={handleViewSession}
            />
          ) : null,
      },
    ],
    [
      counts.sessions,
      counts.snapshots,
      activeTab,
      effectiveAccess,
      sessionsFilters,
      handleSessionsFiltersChange,
      handleViewSnapshots,
      sessionsRefreshNonce,
      snapshotsFilters,
      handleSnapshotsFiltersChange,
      handleViewSession,
    ]
  )

  if (accessStatus === 'forbidden') {
    return null
  }

  if (accessStatus === 'disabled') {
    return (
      <SettingsLayout
        allowUnmatchedRoute
        contentTitle="CodeMinions"
        content={
          <div data-testid="codeminions-admin-unavailable" className="max-w-2xl">
            <InfoWarning
              type={InfoWarningType.WARNING}
              header="CodeMinions administration unavailable"
              message="CodeMinions administration is currently unavailable because the feature is disabled or not accessible for your account."
            />
          </div>
        }
      />
    )
  }

  if (authExpired) {
    return (
      <SettingsLayout
        allowUnmatchedRoute
        contentTitle="CodeMinions"
        content={
          <div data-testid="codeminions-auth-expired" className="max-w-2xl">
            <InfoWarning
              type={InfoWarningType.WARNING}
              header="Session expired"
              message="Your authentication session has expired. Please reload the page to sign in again."
            />
          </div>
        }
      />
    )
  }

  if (accessStatus === 'error') {
    return (
      <SettingsLayout
        allowUnmatchedRoute
        contentTitle="CodeMinions"
        content={
          <TableLoadErrorBanner
            title="Failed to verify CodeMinions administration access."
            detail={accessError ?? 'Unable to reach the CodeMinions administration endpoint.'}
            onRetry={() => {
              probeAccess()
            }}
            testId="codeminions-access-error"
          />
        }
      />
    )
  }

  if (!effectiveAccess) {
    return (
      <SettingsLayout
        allowUnmatchedRoute
        contentTitle="CodeMinions"
        content={
          <div data-testid="codeminions-admin-loading" className="py-8 text-sm text-text-secondary">
            Loading CodeMinions administration...
          </div>
        }
      />
    )
  }

  const isFeatureDisabled = !effectiveAccess.feature_enabled

  const showBulkAllActions = activeTab === 'sessions' && Boolean(effectiveAccess.can_bulk_all)

  const headerActions = showBulkAllActions ? (
    <div className="flex items-center gap-2">
      <Button
        variant={ButtonType.SECONDARY}
        size={ButtonSize.SMALL}
        onClick={() => {
          openBulkAllModal('stop')
        }}
      >
        Stop all sessions
      </Button>
      <Button
        variant={ButtonType.DELETE}
        size={ButtonSize.SMALL}
        onClick={() => {
          openBulkAllModal('revoke')
        }}
      >
        Revoke all sessions
      </Button>
    </div>
  ) : undefined

  const bulkAllScopeLabel = bulkAllPreview
    ? `${bulkAllPreview.eligible_count} eligible sessions (${bulkAllPreview.ineligible_count} ineligible) across all projects and pages`
    : 'all sessions across all projects and pages'

  const bulkAllConfirmDisabled =
    bulkAllPreviewLoading || !bulkAllPreview?.operation_id || bulkAllPreview.eligible_count <= 0

  return (
    <SettingsLayout
      allowUnmatchedRoute
      contentTitle="CodeMinions"
      rightContent={headerActions}
      content={
        <div className="flex flex-col gap-4" data-testid="codeminions-admin-page">
          {isFeatureDisabled && (
            <div data-testid="codeminions-feature-disabled-warning">
              <InfoWarning
                type={InfoWarningType.WARNING}
                header="CodeMinions is disabled"
                message="CodeMinions is disabled. New sessions and resumes are blocked. Existing sandboxes may still be running. Administrative actions remain available."
              />
            </div>
          )}

          <Tabs<CodeMinionsAdminTab> tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

          {pendingBulkAllAction && (
            <SessionActionModal
              visible
              action={pendingBulkAllAction}
              scope="all"
              scopeLabel={bulkAllScopeLabel}
              count={bulkAllPreview?.eligible_count}
              confirmDisabled={bulkAllConfirmDisabled}
              errorMessage={bulkAllError}
              onCancel={closeBulkAllModal}
              onConfirm={handleConfirmBulkAll}
            />
          )}
        </div>
      }
    />
  )
}

export default CodeMinionsAdminPage
