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

import StopSvg from '@/assets/icons/stop.svg?react'
import Button from '@/components/Button'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationStateStore } from '@/store/conversationState'
import { stopPhase, type StopPhase } from '@/store/conversationStream'

interface CodeMinionStopButtonProps {
  chatId: string
}

const PHASE_LABELS: Record<NonNullable<StopPhase>, string> = {
  stopping: 'Stopping…',
  after_step: 'Stopping after the current step',
}

/**
 * Stops the conversation through its one stop, as the prompt's Stop does; visible while the
 * conversation state can stop, a stop is under way, or this tab has a request in flight. During a
 * stop phase of a session that can no longer be stopped it is disabled and says so.
 */
const CodeMinionStopButton: FC<CodeMinionStopButtonProps> = ({ chatId }) => {
  const { byChat } = useSnapshot(conversationStateStore)
  const { chatAbortControllers } = useSnapshot(chatGenerationStore)
  const isMobileLayout = useIsMobileLayout()

  const state = byChat[chatId]
  const phase = stopPhase(state)
  if (!state?.can_stop && !chatAbortControllers[chatId] && !phase) return null

  const stopping = !!phase && !state?.can_stop
  const label = stopping ? PHASE_LABELS[phase] : 'Stop'

  return (
    <Button
      variant="secondary"
      aria-label={label}
      data-tooltip-id="react-tooltip"
      data-tooltip-content={label}
      disabled={stopping}
      onClick={() => chatGenerationStore.stopChatGeneration(chatId)}
    >
      <StopSvg aria-hidden="true" />
      {!isMobileLayout && label}
    </Button>
  )
}

export default CodeMinionStopButton
