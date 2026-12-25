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

import { forwardRef, ReactNode, useImperativeHandle, useMemo, useState } from 'react'

import Markdown from '@/components/markdown/Markdown'
import TextBlock from '@/components/markdown/TextBlock'
import { Thought as ThoughtType } from '@/types/entity/conversation'
import { GatewayChildRow, isGatewaySummary } from '@/utils/gatewayGrouping'
import { cn } from '@/utils/utils'

import GatewayHostSummary from './GatewayHostSummary'
import ThoughtHeader, { ThoughtIcon, ThoughtStatus } from './ThoughtHeader'
import ThoughtMessage from './ThoughtMessage'

export interface ThoughtView {
  forceExpanded?: boolean
  /** Overrides whether the card is pinned open; omitted preserves forceExpanded || isInProgress */
  pinExpanded?: boolean
  hidden?: boolean
  footer?: ReactNode
  status?: ThoughtStatus
  /** Shown in place of `input_text`, in the header and the body */
  inputText?: string
  /** Shown in the body's Input in place of the text: what a gateway approval asks to allow */
  inputNode?: ReactNode
  /** Marks a record CodeMie verified (a gateway thought) */
  verified?: boolean
  /** Shown in place of `author_name` */
  title?: string
  /** Shown as the result in place of `message` */
  message?: string
  icon?: ThoughtIcon
  /** Folds a long result as a long tool output folds (a setup log) */
  collapsible?: boolean
  /** Shown as plain text in its place, with no row: an agent's text between its steps */
  asText?: boolean
  /** The published files an `asText` reply may link to; a turn file outside it renders as text */
  listedArtifactIds?: ReadonlySet<string>
  /** The body reads Input, then the nested steps, then Result; an empty Result is left out */
  callLayout?: boolean
  /** Replaces the nested steps by the rows to show, e.g. one summary per host of allowed reads */
  groupChildren?: (children: ThoughtType[]) => GatewayChildRow[]
}

// The row's shield icon already marks a gateway record; the details say it in words
const VERIFIED_TEXT = 'Verified by the gateway'

interface ThoughtProps {
  thought: ThoughtType
  isEmbedded?: boolean
  defaultExpanded?: boolean
  headerBadge?: ReactNode
  getView?: (thought: ThoughtType) => ThoughtView
}

export interface ThoughtRef {
  expand: () => void
  collapse: () => void
}

const Thought = forwardRef<ThoughtRef, ThoughtProps>(
  ({ thought, isEmbedded, defaultExpanded = false, headerBadge, getView }, ref) => {
    const [isExpanded, setIsExpanded] = useState(defaultExpanded)

    useImperativeHandle(ref, () => ({
      expand: () => setIsExpanded(true),
      collapse: () => setIsExpanded(false),
    }))

    const isInProgress = thought.in_progress
    const view = getView?.(thought)
    const groupChildren = view?.groupChildren
    const childRows = useMemo(
      () => groupChildren?.(thought.children ?? []),
      [groupChildren, thought.children]
    )
    const pinned = view?.pinExpanded ?? (!!view?.forceExpanded || isInProgress)
    const showContent = pinned || isExpanded

    if (view?.hidden) return null
    if (view?.asText)
      return (
        <div className="text-sm px-1" data-thought-id={thought.id}>
          <Markdown content={thought.message ?? ''} listedArtifactIds={view.listedArtifactIds} />
        </div>
      )

    const shown = {
      ...thought,
      ...(view?.inputText !== undefined && { input_text: view.inputText }),
      ...(view?.title !== undefined && { author_name: view.title }),
      ...(view?.message !== undefined && { message: view.message }),
    }

    const renderChild = (child: ThoughtType) => (
      <Thought isEmbedded key={child.id} thought={child} getView={getView} />
    )
    const children = !!thought.children?.length && (
      <div className="flex flex-col gap-2">
        {(childRows ?? thought.children).map((row) =>
          isGatewaySummary(row) ? (
            <GatewayHostSummary key={row.key} summary={row} renderRow={renderChild} />
          ) : (
            renderChild(row)
          )
        )}
      </div>
    )
    const input = shown.input_text && (
      <div className="flex flex-col gap-2 text-sm">
        <div className="text-text-quaternary font-medium">Input:</div>
        <div className="bg-surface-base-secondary p-3 rounded-lg border break-words">
          {view?.inputNode ?? <TextBlock text={shown.input_text} />}
        </div>
      </div>
    )

    return (
      <div className="flex flex-col" data-thought-id={thought.id}>
        <ThoughtHeader
          thought={shown}
          isExpanded={isExpanded || !!view?.forceExpanded}
          isEmbedded={isEmbedded}
          isInProgress={isInProgress}
          isOpen={showContent}
          canToggle={!pinned}
          setIsExpanded={setIsExpanded}
          headerBadge={headerBadge}
          status={view?.status}
          icon={view?.icon}
        />

        {showContent && (
          <div
            className={cn(
              'flex flex-col gap-4 p-4 border shadow-sm border-t-border-structural/50 border-border-structural bg-surface-base-primary rounded-b-lg',
              'border-t-0',
              isEmbedded && 'bg-surface-base-secondary'
            )}
          >
            {!view?.callLayout && children}
            {input}
            {view?.callLayout && children}

            {(!view?.callLayout || !!shown.message) && (
              <div className="flex flex-col gap-2 text-sm">
                <div className="text-text-quaternary font-medium">Result:</div>
                <ThoughtMessage thought={shown} collapsible={view?.collapsible} />
              </div>
            )}

            {view?.verified && <div className="text-xs text-text-quaternary">{VERIFIED_TEXT}</div>}

            {view?.footer}
          </div>
        )}
      </div>
    )
  }
)

export default Thought
