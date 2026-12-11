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

import StatusBadge from '@/components/StatusBadge'
import { StatusEnum } from '@/components/StatusBadge/StatusBadge'
import { conversationStateStore } from '@/store/conversationState'
import { codeminionDetail, codeminionLifecycle, stateInfo } from '@/utils/codeminionChat'
import { formatDateTime } from '@/utils/helpers'

const LIFECYCLE_BADGES = {
  sleeping: { status: StatusEnum.NotStarted, text: 'Sleeping' },
  waking: { status: StatusEnum.InProgress, text: 'Waking' },
  recovering: { status: StatusEnum.Warning, text: 'Recovering' },
} as const

interface CodeMinionStatusBadgeProps {
  chatId: string
}

/** The conversation's state in plain words; follows the latest `conversation_state`, never polls */
const CodeMinionStatusBadge: FC<CodeMinionStatusBadgeProps> = ({ chatId }) => {
  const { byChat } = useSnapshot(conversationStateStore)
  const state = byChat[chatId]

  if (!state) return null
  const lifecycle = codeminionLifecycle(state)
  if (lifecycle && lifecycle.kind !== 'recovered') {
    return <StatusBadge {...LIFECYCLE_BADGES[lifecycle.kind]} />
  }

  const { label, badge, promptMode } = stateInfo(state)
  // A live session still running its setup (clone, plugins, script) says so
  const settingUp = promptMode === 'send' && codeminionDetail(state).phase === 'setup'
  const main = <StatusBadge status={badge} text={settingUp ? 'Setting up' : label} />
  if (lifecycle?.kind !== 'recovered') return main

  const since = lifecycle.snapshotTime ? ` from ${formatDateTime(lifecycle.snapshotTime)}` : ''
  return (
    <div className="flex items-center gap-2">
      {main}
      <StatusBadge status={StatusEnum.Success} text={`Recovered${since}`} />
    </div>
  )
}

export default CodeMinionStatusBadge
