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
import { FC } from 'react'
import { useSnapshot } from 'valtio'

import { conversationStateStore } from '@/store/conversationState'
import type { Conversation } from '@/types/entity/conversation'
import {
  type CodeMinionLifecycle,
  codeminionDetail,
  codeminionLifecycle,
  limitStopMessage,
} from '@/utils/codeminionChat'
import { formatDateTime } from '@/utils/helpers'
import { cn } from '@/utils/utils'

interface CodeMinionNoticeProps {
  chat: Conversation
}

const STYLES = {
  stopped: 'bg-aborted-primary/20 border-aborted-primary',
  failed: 'bg-failed-secondary/20 border-failed-secondary',
}

const lifecycleMessage = ({ kind, snapshotTime }: CodeMinionLifecycle): string => {
  const from = snapshotTime ? ` of ${formatDateTime(snapshotTime)}` : ''
  if (kind === 'sleeping') return 'The session is asleep.'
  if (kind === 'waking') return 'The session is waking up.'
  if (kind === 'recovering') {
    return `The session's host was lost. It is being restored from the snapshot${from}.`
  }
  return `The session was recovered from the snapshot${from}.`
}

const renderNotice = (message: string, style: string) => (
  <div className="px-6">
    <output
      data-testid="codeminion-notice"
      className={cn(
        'flex items-center justify-between gap-3 p-2 rounded-md border text-xs',
        'max-w-5xl mx-auto',
        style
      )}
    >
      <span>{message}</span>
    </output>
  </div>
)

const formatKeptUntil = (continueUntil?: string | null): string =>
  continueUntil
    ? ` Unpushed work lives only in snapshots and is kept until ${formatDateTime(continueUntil)}.`
    : ''

const formatFailureMessage = (
  failure?: { message?: string | null; reason?: string | null } | null
): string => {
  const parts = ['The session failed.']
  if (failure?.message) parts.push(failure.message)
  if (failure?.reason) parts.push(`Reason: ${failure.reason}`)
  return parts.join(' ')
}

/**
 * What the user can do about the chat's stopped or failed session, from its conversation state. A
 * stopped session is continued by the next message, which the backend delivers as a Continue.
 */
const CodeMinionNotice: FC<CodeMinionNoticeProps> = ({ chat }) => {
  const { byChat } = useSnapshot(conversationStateStore)
  const state = byChat[chat.id]
  const lifecycle = codeminionLifecycle(state)
  if (lifecycle && lifecycle.kind !== 'sleeping') {
    return renderNotice(lifecycleMessage(lifecycle), STYLES.stopped)
  }

  const detail = codeminionDetail(state)
  const {
    continue_until: continueUntil,
    stop_reason: stopReason,
    answer_saved: answerSaved,
    failure,
  } = detail
  const keptUntil = formatKeptUntil(continueUntil)
  if (stopReason === 'limit') {
    const saved = answerSaved ? ' Answer saved. It will be used when the session resumes.' : ''
    return renderNotice(limitStopMessage(detail) + keptUntil + saved, STYLES.stopped)
  }
  if (lifecycle) return renderNotice(lifecycleMessage(lifecycle), STYLES.stopped)
  if (state?.input !== 'continue' && state?.input !== 'closed') return null

  if (state.input === 'continue') {
    return renderNotice(
      'The session is stopped. Send a message to continue it.' + keptUntil,
      STYLES.stopped
    )
  }
  if (stopReason === 'revoked') {
    return renderNotice(
      'An administrator stopped this session. It can no longer be continued.',
      STYLES.stopped
    )
  }

  return renderNotice(formatFailureMessage(failure), STYLES.failed)
}

export default CodeMinionNotice
