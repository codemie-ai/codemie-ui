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

import { useRef, useState } from 'react'

import CheckSvg from '@/assets/icons/check.svg?react'
import CrossSvg from '@/assets/icons/cross.svg?react'
import Button from '@/components/Button'
import { StatusEnum } from '@/components/StatusIndicator'
import { ThoughtView } from '@/components/Thought/Thought'
import { ThoughtStatus, WAITING_THOUGHT_STATUS } from '@/components/Thought/ThoughtHeader'
import { ButtonSize, ButtonType } from '@/constants'
import { chatGenerationStore } from '@/store/chatGeneration'
import { ToolCallAction } from '@/types/chatGeneration'
import { ChatMessage, Thought } from '@/types/entity/conversation'
import {
  canDecide,
  collectAncestorIds,
  collectDecidableSteps,
  findPath,
  nextUndecidedStep,
} from '@/utils/thoughtTree'
import { toThoughtName } from '@/utils/workflowStopPayload'

import { applyCodeMinionView, type StepViewContext } from './thoughtView.codeminion'

interface ThoughtViewOptions {
  message: ChatMessage
  hideToolOutputs: boolean
  // False on shared pages, in workflow chats and on any message other than the last history
  // item, which is the only one decideToolCall can decide
  canShowDecision: boolean
  // Local Allow/Deny choices per waiting step id, before the batch is sent
  choices: Record<string, ToolCallAction>
  // Set while the run waits for a sign-in: the raw node name from the stop payload
  stoppedStepName?: string | null
  // How the message's own assistant shows its steps (messageFeatures(chat, message).stepView)
  stepView?: string
  // The message is the chat's latest entry while a CodeMinion question is open
  openQuestion?: boolean
}

// The step views beside the default one, keyed by messageFeatures' stepView
const STEP_VIEWS: Record<
  string,
  (view: ThoughtView, thought: Thought, context: StepViewContext) => void
> = {
  codeminion: applyCodeMinionView,
}

// Labels for a locally chosen step before the send: a view override, so the workflow drawer and
// getThoughtStatus are unaffected (spec rule 7)
const CHOSEN_THOUGHT_STATUS: Record<ToolCallAction, ThoughtStatus> = {
  [ToolCallAction.ALLOW]: { status: StatusEnum.NotStarted, label: 'Allowed' },
  [ToolCallAction.DENY]: { status: StatusEnum.NotStarted, label: 'Denied' },
}

// An ancestor of a step still running inside the in-progress entry, such as a sent allowed step
// (spec rule 6): its own in_progress was cleared when the pause ended
const RUNNING_ANCESTOR_STATUS: ThoughtStatus = {
  status: StatusEnum.InProgress,
  label: 'In Progress',
}

// Brings the next undecided step into view after a click; a no-op when there is none. The id is
// backend-supplied, so it is compared as an attribute value and never interpolated into a selector
const scrollToThought = (id: string | undefined): void => {
  if (!id) return
  Array.from(document.querySelectorAll<HTMLElement>('[data-thought-id]'))
    .find((element) => element.dataset.thoughtId === id)
    ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
}

// A decision that returns a promise holds the buttons until it settles: released on failure,
// kept on success until the decided thought replaces the card
type DecideHandler = (step: Thought, action: ToolCallAction) => Promise<boolean>

const DecisionButtons = ({
  step,
  disabled,
  onDecide,
}: {
  step: Thought
  disabled: boolean
  onDecide: DecideHandler
}) => {
  const inFlightRef = useRef(false)
  const [isInFlight, setIsInFlight] = useState(false)

  const decide = (action: ToolCallAction) => {
    if (inFlightRef.current) return
    const pending = onDecide(step, action)
    inFlightRef.current = true
    setIsInFlight(true)
    pending.then((decided) => {
      if (decided) return
      inFlightRef.current = false
      setIsInFlight(false)
    })
  }

  return (
    <div className="flex justify-end gap-2">
      <Button
        type={ButtonType.DELETE}
        size={ButtonSize.MEDIUM}
        disabled={disabled || isInFlight}
        onClick={() => decide(ToolCallAction.DENY)}
      >
        <CrossSvg className="w-4 h-4" />
        Deny
      </Button>
      <Button
        type={ButtonType.PRIMARY}
        size={ButtonSize.MEDIUM}
        disabled={disabled || isInFlight}
        onClick={() => decide(ToolCallAction.ALLOW)}
      >
        <CheckSvg className="w-4 h-4" />
        Allow
      </Button>
    </div>
  )
}

interface ThoughtStatusContext {
  canShowDecision: boolean
  choice: ToolCallAction | undefined
  hasRunningDescendant: boolean
  stepStatus: ThoughtStatus | undefined
  isWaiting: boolean
  stoppedStepId: string | undefined
}

const isFailureOrStopStatus = (status: ThoughtStatus | undefined): status is ThoughtStatus =>
  status?.status === StatusEnum.Error || status?.status === StatusEnum.Warning

// Status precedence:
// chosen > running > step failure/stop/denied > thought error/abort > running descendant > waiting > step status > stoppedStepId
const resolveThoughtStatus = (
  thought: Thought,
  {
    canShowDecision,
    choice,
    hasRunningDescendant,
    stepStatus,
    isWaiting,
    stoppedStepId,
  }: ThoughtStatusContext
): ThoughtStatus | undefined => {
  if (canShowDecision && choice) return CHOSEN_THOUGHT_STATUS[choice]
  if (thought.in_progress) return undefined
  if (isFailureOrStopStatus(stepStatus)) return stepStatus
  if (thought.error || thought.aborted) return undefined
  if (hasRunningDescendant) return RUNNING_ANCESTOR_STATUS
  if (isWaiting) return WAITING_THOUGHT_STATUS
  if (stepStatus) return stepStatus
  if (thought.id === stoppedStepId) return WAITING_THOUGHT_STATUS
  return undefined
}

export const createThoughtView = ({
  message,
  hideToolOutputs,
  canShowDecision,
  choices,
  stoppedStepName,
  stepView,
  openQuestion = false,
}: ThoughtViewOptions): ((thought: Thought) => ThoughtView) => {
  const { thoughts } = message
  const waiting = collectDecidableSteps(thoughts)
  const applyStepView = stepView ? STEP_VIEWS[stepView] : undefined

  // Every waiting step keeps its ancestor chain visible and Waiting
  const waitingIds = new Set(waiting.map((step) => step.id))
  const waitingPathIds = new Set<string>()
  const waitingAncestorIds = new Set<string>()
  waiting.forEach((step) => {
    const stepPath = findPath(thoughts, step.id)
    stepPath.forEach((t) => waitingPathIds.add(t.id))
    stepPath.slice(0, -1).forEach((ancestor) => waitingAncestorIds.add(ancestor.id))
  })

  // Keep running ancestors tracked even post-turn so running background descendants show In Progress
  const runningAncestorIds = collectAncestorIds(thoughts, (t) => Boolean(t.in_progress))

  // A sign-in stop leaves the stopped step with no error or abort flag, so it would read Success.
  // The payload names the node raw. A live thought carries the backend's title-cased name, a
  // reloaded one the raw state id, so both sides are normalised. A step that is not found gets no
  // override. A step can repeat in one turn: the last one stopped.
  const stoppedThoughtName = stoppedStepName ? toThoughtName(stoppedStepName) : null
  const stoppedStepId = stoppedThoughtName
    ? (thoughts ?? []).findLast((t) => toThoughtName(t.author_name ?? '') === stoppedThoughtName)
        ?.id
    : undefined

  // One decision per click, the same for an assistant's tool call and a CodeMinion approval: the
  // store sends it and shows a refusal, the buttons are released on it; the view scrolls on
  const decideHandler = (step: Thought, action: ToolCallAction): Promise<boolean> => {
    const next = nextUndecidedStep(waiting, choices, step.id)
    const pending = chatGenerationStore.decideToolCall(step.id, action).then(
      () => true,
      () => false
    )
    scrollToThought(next?.id)
    return pending
  }

  return (thought) => {
    const view: ThoughtView = {}
    // Every waiting chain stays open until the batch is sent, so a chosen step keeps showing
    // Allowed or Denied instead of collapsing into its container
    const isOnWaitingPath = waitingPathIds.has(thought.id)
    const hasRunningDescendant = runningAncestorIds.has(thought.id)

    if (isOnWaitingPath || (message.inProgress && hasRunningDescendant)) view.forceExpanded = true
    if (hideToolOutputs) view.hidden = !isOnWaitingPath

    applyStepView?.(view, thought, {
      inProgress: Boolean(message.inProgress),
      isOnWaitingPath,
    })
    const stepStatus = view.status

    const isWaitingStep = waitingIds.has(thought.id)
    const choice = isWaitingStep ? choices[thought.id] : undefined
    if (canShowDecision && isWaitingStep && !choice) {
      view.footer = (
        <DecisionButtons
          step={thought}
          disabled={!canDecide(message, openQuestion)}
          onDecide={decideHandler}
        />
      )
    }

    const isWaiting =
      waiting.length > 0 && !choice && (waitingAncestorIds.has(thought.id) || !thought.message)

    view.status = resolveThoughtStatus(thought, {
      canShowDecision,
      choice,
      hasRunningDescendant,
      stepStatus,
      isWaiting,
      stoppedStepId,
    })

    return view
  }
}
