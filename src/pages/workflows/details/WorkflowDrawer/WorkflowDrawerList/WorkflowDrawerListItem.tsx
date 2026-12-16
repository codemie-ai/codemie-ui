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

import { useEffect, useRef, useState } from 'react'

import ChevronRightSvg from '@/assets/icons/chevron-right.svg?react'
import FindingsCountBadge from '@/components/FindingsCountBadge'
import StatusIndicator from '@/components/StatusIndicator'
import TruncationBadge from '@/components/TruncationBadge'
import { WORKFLOW_STATUS_BADGE_MAPPING } from '@/pages/workflows/constants'
import { computeTimeDifference } from '@/pages/workflows/utils/computeTimeDifference'
import { ExtendedWorkflowExecutionState, WorkflowExecutionStatus } from '@/types/entity'
import { NodeType, NodeTypes } from '@/types/workflowEditor'
import { cn } from '@/utils/utils'

import WorkflowStateIcon from '../../WorkflowStateIcon'

interface WorkflowDrawerListItemProps {
  id: string
  name: string
  type: NodeType
  status?: WorkflowExecutionStatus
  startedAt?: string | null
  completedAt?: string | null
  items?: ExtendedWorkflowExecutionState[]
  stateId: string | null
  onClick: (stateId: string) => void
  nested?: boolean
  truncated?: boolean
  findings?: { count: number; hasStrict: boolean }
  /** Per state-record findings, used for the chips of expanded child rows. */
  findingsByRecord?: Map<string, { count: number; hasStrict: boolean }>
}

const WorkflowDrawerListItem = ({
  id,
  name,
  type,
  status,
  startedAt,
  completedAt,
  items,
  stateId,
  nested,
  onClick,
  truncated,
  findings,
  findingsByRecord,
}: WorkflowDrawerListItemProps) => {
  const [isOpen, setIsOpen] = useState(false)

  // A programmatic selection (summary, provenance link) must not stay hidden in a collapsed group.
  // stateId is a dependency so selecting a different child re-opens a group the user closed.
  const hasSelectedChild = !!stateId && !!items?.some((item) => item.id === stateId)
  useEffect(() => {
    if (hasSelectedChild) setIsOpen(true)
  }, [hasSelectedChild, stateId])

  // Nor scrolled out of the list: a selected row scrolls into view (inside a group, once it opens).
  const isSelected = stateId === id
  const rowRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isSelected) rowRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [isSelected])

  const isSucceeded = status === 'Succeeded'
  const isAborted = status === 'Aborted'
  const isInProgress = status === 'In Progress'
  const isFailed = status === 'Failed'
  const isInterrupted = status === 'Interrupted'
  const isNotStarted = status === 'Not Started'
  const isRecovering = status === 'RECOVERING'
  const isNeedsTriage = status === 'NEEDS_TRIAGE'

  return (
    <div className="flex flex-col gap-1">
      <button
        ref={rowRef}
        onClick={() => {
          if (items) setIsOpen((prev) => !prev)
          else onClick(id)
        }}
        className={cn(
          'flex justify-between rounded-lg items-center gap-4 p-2 text-xs hover:bg-surface-specific-secondary-button-hover transition duration-75 hover:duration-0',
          isSelected && 'bg-surface-specific-button-secondary',
          nested && 'pl-5'
        )}
      >
        <div className="flex items-center overflow-hidden text-nowrap">
          {items ? (
            <ChevronRightSvg className={cn('size-3.5', isOpen && 'rotate-90')} />
          ) : (
            <div className="w-3.5" />
          )}
          <WorkflowStateIcon type={type} className="size-6 min-w-6 ml-1 mr-2" />
          <div className="truncate text-left">{name}</div>
        </div>
        <div className="flex gap-2 items-center text-nowrap">
          {findings && <FindingsCountBadge count={findings.count} hasStrict={findings.hasStrict} />}
          <div
            className={cn(
              'text-text-quaternary',
              isFailed && 'text-text-error',
              isAborted && 'text-aborted-primary',
              isInProgress && 'text-in-progress-primary',
              isInterrupted && 'text-interrupted-primary',
              // Same colours as their StatusIndicator icons (pending and warning styles).
              isRecovering && 'text-interrupted-primary',
              isNeedsTriage && 'text-aborted-primary'
            )}
          >
            {isFailed && 'Failed'}
            {isAborted && 'Aborted'}
            {isInterrupted && 'Interrupted'}
            {isRecovering && 'Recovering'}
            {isNeedsTriage && 'Needs triage'}
            {isNotStarted && 'Not Started'}
            {isSucceeded &&
              startedAt &&
              completedAt &&
              computeTimeDifference(startedAt, completedAt)}
          </div>
          <TruncationBadge truncated={truncated} className="size-4" />
          {status && !isNotStarted && (
            <StatusIndicator
              naked
              status={WORKFLOW_STATUS_BADGE_MAPPING[status]}
              className={cn('size-5 min-w-5 max-w-5', status === 'Aborted' && 'size-4')}
            />
          )}
        </div>
      </button>

      {isOpen &&
        items &&
        items.length > 0 &&
        items
          .sort((a, b) => (a.iteration_number ?? 0) - (b.iteration_number ?? 0))
          .map((state) => (
            <WorkflowDrawerListItem
              key={state.id}
              id={state.id}
              name={state.name}
              type={state.type ?? NodeTypes.ASSISTANT}
              status={state.status}
              startedAt={state.started_at}
              completedAt={state.completed_at}
              stateId={stateId}
              onClick={onClick}
              nested
              truncated={state.truncated}
              findings={findingsByRecord?.get(state.id)}
            />
          ))}
    </div>
  )
}

export default WorkflowDrawerListItem
