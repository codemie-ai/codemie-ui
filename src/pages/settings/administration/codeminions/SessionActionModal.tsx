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

import { FC, useCallback } from 'react'

import ConfirmationModal from '@/components/ConfirmationModal/ConfirmationModal'
import InfoWarning from '@/components/InfoWarning/InfoWarning'
import { ButtonType, InfoWarningType } from '@/constants'
import { useInFlightGuard } from '@/hooks/useInFlightGuard'

export type SessionActionKind = 'stop' | 'revoke'
export type SessionActionScope = 'single' | 'selected' | 'filtered' | 'all'

export interface SessionActionModalProps {
  visible: boolean
  action: SessionActionKind
  scope?: SessionActionScope
  sessionId?: string
  scopeLabel?: string
  count?: number
  confirmDisabled?: boolean
  isSubmitting?: boolean
  errorMessage?: string | null
  onCancel: () => void
  onConfirm: () => Promise<void> | void
}

const formatTargetDescription = (
  sessionId?: string,
  scopeLabel?: string,
  count?: number
): string => {
  if (scopeLabel) return scopeLabel
  if (sessionId) return `session ${sessionId}`
  return `${count ?? 1} session(s)`
}

const getModalCopy = (
  action: SessionActionKind,
  scope?: SessionActionScope,
  sessionId?: string,
  scopeLabel?: string,
  count?: number
) => {
  const isBulkAll = scope === 'all'
  const isBulk =
    isBulkAll ||
    scope === 'selected' ||
    scope === 'filtered' ||
    Boolean(scopeLabel) ||
    (typeof count === 'number' && count > 1)
  const targetDescription = formatTargetDescription(sessionId, scopeLabel, count)

  if (action === 'stop') {
    let header = 'Stop session'
    if (isBulkAll) {
      header = 'Stop all sessions'
    } else if (isBulk) {
      header = 'Stop sessions'
    }
    const baseWarning =
      'Stopping ends active work including background work and releases compute. The owner may continue from a retained recovery snapshot while eligible. Stop does not wake sleeping sessions or promise recovery without a usable snapshot.'
    const bulkAllWarning =
      ' This covers all projects and pages regardless of active filters. New sessions can still start if enabled.'
    return {
      header,
      message: `Are you sure you want to stop ${targetDescription}?`,
      confirmText: header,
      confirmButtonType: ButtonType.PRIMARY,
      warningType: InfoWarningType.WARNING,
      warningHeader: isBulkAll ? 'Stopping all eligible sessions' : 'Stopping active runtimes',
      warningMessage: isBulkAll ? `${baseWarning}${bulkAllWarning}` : baseWarning,
    }
  }

  let header = 'Revoke session'
  if (isBulkAll) {
    header = 'Revoke all sessions'
  } else if (isBulk) {
    header = 'Revoke sessions'
  }
  const baseWarning =
    'Revoking is permanent: affected sessions lose continuation rights, pending approvals close, running and background work terminates, and no new recovery snapshot is created. Revocation alone does not block new sessions.'
  const bulkAllWarning =
    ' This covers all projects and pages regardless of active filters, includes previously stopped resumable sessions, and new sessions can still start if enabled.'
  return {
    header,
    message: `Are you sure you want to revoke ${targetDescription}?`,
    confirmText: header,
    confirmButtonType: ButtonType.DELETE,
    warningType: InfoWarningType.ERROR,
    warningHeader: isBulkAll ? 'Permanent installation-wide revocation' : 'Permanent revocation',
    warningMessage: isBulkAll ? `${baseWarning}${bulkAllWarning}` : baseWarning,
  }
}

const SessionActionModal: FC<SessionActionModalProps> = ({
  visible,
  action,
  scope,
  sessionId,
  scopeLabel,
  count,
  confirmDisabled = false,
  isSubmitting = false,
  errorMessage = null,
  onCancel,
  onConfirm,
}) => {
  const { inFlight, tryBegin, end } = useInFlightGuard()
  const locked = confirmDisabled || isSubmitting || inFlight

  const copy = getModalCopy(action, scope, sessionId, scopeLabel, count)

  const handleConfirm = useCallback(async () => {
    if (confirmDisabled || isSubmitting) return
    if (!tryBegin()) return
    try {
      await onConfirm()
    } finally {
      end()
    }
  }, [confirmDisabled, isSubmitting, tryBegin, onConfirm, end])

  const handleCancel = useCallback(() => {
    if (inFlight || isSubmitting) return
    onCancel()
  }, [inFlight, isSubmitting, onCancel])

  return (
    <ConfirmationModal
      visible={visible}
      header={copy.header}
      message={copy.message}
      confirmText={copy.confirmText}
      cancelText="Cancel"
      confirmButtonType={copy.confirmButtonType}
      confirmDisabled={locked}
      confirmTestId="session-action-confirm"
      cancelTestId="session-action-cancel"
      hideIcon
      onCancel={handleCancel}
      onConfirm={handleConfirm}
    >
      <InfoWarning
        type={copy.warningType}
        header={copy.warningHeader}
        message={copy.warningMessage}
        className="mt-2"
      />
      {errorMessage && (
        <p
          role="alert"
          data-testid="session-action-error"
          className="mt-2 rounded border border-failed-secondary/40 bg-failed-secondary/10 px-2.5 py-1.5 text-xs text-failed-secondary"
        >
          {errorMessage}
        </p>
      )}
    </ConfirmationModal>
  )
}

export default SessionActionModal
