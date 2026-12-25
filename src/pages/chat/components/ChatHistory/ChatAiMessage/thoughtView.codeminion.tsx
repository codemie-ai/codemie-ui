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

import TextBlock from '@/components/markdown/TextBlock'
import { StatusEnum } from '@/components/StatusIndicator'
import ApprovalRequest from '@/components/Thought/ApprovalRequest'
import { ThoughtView } from '@/components/Thought/Thought'
import { ThoughtIcon, ThoughtStatus } from '@/components/Thought/ThoughtHeader'
import { Thought, ThoughtAuthorType } from '@/types/entity/conversation'
import { displayUrl, formatApprovalScope, gatewayRecordRequest } from '@/utils/codeminionCards'
import {
  AGENT_TEXT_ID,
  backgroundTaskMeta,
  isBackgroundDelivery,
  isBackgroundRunning,
  isBackgroundStep,
  NESTED_TEXT_ID,
  SETUP_ID,
  splitGatewayMark,
} from '@/utils/codeminionSteps'
import { groupGatewayChildren } from '@/utils/gatewayGrouping'

/** Context from the parent message passed to a step view. */
export interface StepViewContext {
  inProgress: boolean
  isOnWaitingPath: boolean
}

/** Neutral non-Success badge for non-empty background delivery wrapper thoughts. */
const BACKGROUND_DELIVERY_STATUS: ThoughtStatus = {
  status: StatusEnum.NotStarted,
  label: 'Update',
}

/** Resolves the terminal badge status and label for a finished background step. */
const resolveBackgroundStatus = (thought: Thought): ThoughtStatus | undefined => {
  const meta = backgroundTaskMeta(thought)
  if (!meta || isBackgroundRunning(thought)) return undefined
  if (meta.state === 'failed' || thought.error) {
    return { status: StatusEnum.Error, label: 'Failed' }
  }
  if (meta.state === 'stopped' || thought.aborted) {
    return { status: StatusEnum.Warning, label: 'Stopped' }
  }
  if (meta.state === 'completed') {
    return { status: StatusEnum.Success, label: 'Success' }
  }
  return { status: StatusEnum.NotStarted, label: 'Ended' }
}

/** How a CodeMinion's steps read in its chat: the `codeminion` step view of createThoughtView */

const isGatewayApproval = (thought: Thought): boolean =>
  thought.source === 'gateway' && thought.metadata?.kind === 'codeminion_approval'

// The scope of a gateway approval: its metadata, else the JSON input the gateway sent
const approvalScope = (thought: Thought): unknown => {
  if (thought.metadata?.scope) return thought.metadata.scope
  try {
    return JSON.parse(thought.input_text ?? '')
  } catch {
    return null
  }
}

// A refused gateway request: the native error state, in place of a ✗ in the title
const DENIED_GATEWAY_STATUS: ThoughtStatus = { status: StatusEnum.Error, label: 'Denied' }

const SETUP_PART_ICONS: [RegExp, ThoughtIcon][] = [
  // A later setup run numbers its steps: `setup:2:clone:app`
  [/^setup(:\d+)?:clone(:|$)/, 'clone'],
  [/^setup(:\d+)?:plugins?(:|$)/, 'plugins'],
  [/^setup(:\d+)?:script(:|$)/, 'script'],
  [/^setup(:\d+)?$/, 'setup'],
]

const AGENT_PREFIX = 'agent:'
const THINKING_SUFFIX = ':thinking'

// A subagent's thinking, under its tool call: `agent:<call>:thinking`
const isSubagentThinking = (id: string): boolean =>
  id.startsWith(AGENT_PREFIX) &&
  id.endsWith(THINKING_SUFFIX) &&
  id.length > AGENT_PREFIX.length + THINKING_SUFFIX.length

const parseInput = (inputText: string | undefined): Record<string, unknown> | null => {
  if (!inputText?.startsWith('{')) return null
  try {
    const input = JSON.parse(inputText)
    return input && typeof input === 'object' && !Array.isArray(input) ? input : null
  } catch {
    return null
  }
}

// A subagent is Claude Code's Task call: its arguments carry the task and the prompt
const subagentTask = (input: Record<string, unknown> | null) =>
  input && typeof input.description === 'string' && typeof input.prompt === 'string'
    ? {
        description: input.description,
        prompt: input.prompt,
        type: typeof input.subagent_type === 'string' ? input.subagent_type : null,
      }
    : null

const FENCE = '```'
const FENCE_LANGUAGE = /^[\w-]*$/

// Claude Code wraps a shell call's output in a code fence; the result shows the lines it holds,
// the closing fence absent while the output still streams. Null when the output is not fenced
export const unfenceToolOutput = (message: string | undefined): string | null => {
  if (!message?.startsWith(FENCE)) return null
  const firstLineEnd = message.indexOf('\n')
  if (firstLineEnd < 0 || !FENCE_LANGUAGE.test(message.slice(FENCE.length, firstLineEnd))) {
    return null
  }
  const body = message.slice(firstLineEnd + 1)
  const trimmed = body.trimEnd()
  if (!trimmed.endsWith(FENCE)) return body
  const content = trimmed.slice(0, -FENCE.length)
  return content.endsWith('\n') ? content.slice(0, -1) : content
}

// A tool call reads as a call: its command or arguments compact in the row and in full as the input; a subagent
// is titled by its task, with the prompt it was given as the input
const applyCallView = (view: ThoughtView, thought: Thought): void => {
  view.callLayout = true
  const unfenced = unfenceToolOutput(thought.message)
  if (unfenced !== null) view.message = unfenced
  const input = parseInput(thought.input_text)
  const task = subagentTask(input)
  if (task) {
    const type = task.type && task.type !== 'general-purpose' ? `${task.type} · ` : ''
    view.title = `Subagent · ${type}${task.description}`
    view.inputText = task.prompt
    view.inputNode = <TextBlock className="break-words" text={task.prompt} collapsible />
    return
  }
  // A call's first frame may carry `{}` before its arguments arrive: no input yet
  if (input && !Object.keys(input).length) {
    view.inputText = ''
    return
  }
  if (input) {
    // A shell call reads as its command; any other call as its arguments on one line
    view.inputText = typeof input.command === 'string' ? input.command : JSON.stringify(input)
    view.inputNode = (
      <TextBlock className="break-all" text={JSON.stringify(input, null, 2)} collapsible />
    )
  }
}

// A subagent is a tool call holding the subagent's own text or thinking
const isSubagent = (thought: Thought): boolean =>
  !!thought.children?.some(
    (child) => child.id === `${thought.id}:message` || child.id === `${thought.id}:thinking`
  )

const codeMinionIcon = (thought: Thought): ThoughtIcon => {
  const bgMeta = backgroundTaskMeta(thought)
  if (bgMeta) {
    return bgMeta.kind === 'subagent' || isSubagent(thought) ? 'subagent' : 'tool'
  }
  if (isBackgroundDelivery(thought)) return 'tool'
  if (thought.source === 'gateway') return 'gateway'
  const setupPart = SETUP_PART_ICONS.find(([id]) => id.test(thought.id))
  if (setupPart) return setupPart[1]
  if (isSubagentThinking(thought.id)) return 'subagent'
  return isSubagent(thought) || subagentTask(parseInput(thought.input_text)) ? 'subagent' : 'tool'
}

// A gateway record shows its request: the line in the row, the exchange in the body, the outcome as
// the result once decided (its ✓/✗ mark, or the record done); headers and body appear once the
// gateway sends them in `metadata.request`
const applyGatewayRecordView = (
  view: ThoughtView,
  thought: Thought,
  outcome: { decided: boolean; refused: boolean }
): void => {
  const record = gatewayRecordRequest(thought)
  if (!record) return
  view.inputText = `${record.method} ${displayUrl(record.url)}`
  view.inputNode = (
    <ApprovalRequest
      kind="http_write"
      scope={{ method: record.method, url: record.url }}
      request={thought.metadata?.request}
    />
  )
  if (!outcome.decided) view.message = ''
  else if (record.reason) view.message = `Refused: ${record.reason}`
  else view.message = outcome.refused ? 'Refused' : 'Allowed'
}

// The request a gateway approval carries: its metadata's, else the one inside its scope
const approvalRequest = (thought: Thought, rawScope: unknown): unknown => {
  if (thought.metadata?.request) return thought.metadata.request
  return rawScope && typeof rawScope === 'object' && 'request' in rawScope
    ? rawScope.request
    : undefined
}

const metadataText = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

// A CodeMinion gateway thought is verified; its approval shows the scope in place of the raw input.
// Background steps and deliveries are never styled as gateway-verified shield cards.
const applyGatewayView = (view: ThoughtView, thought: Thought): void => {
  if (thought.source !== 'gateway' || isBackgroundStep(thought) || isBackgroundDelivery(thought)) {
    return
  }
  view.verified = true
  // The outcome shows once, in the status: the title loses its ✓/✗
  const split = thought.author_name ? splitGatewayMark(thought.author_name) : null
  const refused = split?.mark === '✗'
  if (split) {
    view.title = split.title
    if (refused && !thought.in_progress) view.status = DENIED_GATEWAY_STATUS
  }
  if (!isGatewayApproval(thought)) {
    applyGatewayRecordView(view, thought, { decided: !!split || !thought.in_progress, refused })
    return
  }
  const rawScope = approvalScope(thought)
  const scope = formatApprovalScope(rawScope)
  if (scope) view.inputText = scope
  const { metadata } = thought
  view.inputNode = (
    <ApprovalRequest
      kind={metadataText(metadata?.approval_kind)}
      scope={rawScope}
      request={approvalRequest(thought, rawScope)}
      integrationName={metadataText(metadata?.integration_name)}
    />
  )
}

const applyBackgroundView = (
  view: ThoughtView,
  thought: Thought,
  context?: StepViewContext
): boolean => {
  if (isBackgroundDelivery(thought)) {
    if (!thought.message?.trim()) {
      view.hidden = true
      return true
    }
    view.status = BACKGROUND_DELIVERY_STATUS
    return false
  }
  if (!isBackgroundStep(thought)) return false
  if (context && !context.inProgress && !context.isOnWaitingPath && isBackgroundRunning(thought)) {
    view.pinExpanded = false
  }
  const outcome = resolveBackgroundStatus(thought)
  if (outcome) view.status = outcome
  return false
}

// What a CodeMinion step shows: text in its place, or a call (its icon, arguments, a setup log's
// fold), background task outcome/delivery handling, and for the gateway, its verified record or card
export const applyCodeMinionView = (
  view: ThoughtView,
  thought: Thought,
  context?: StepViewContext
): void => {
  // The agent's text between its steps, a subagent's own text included, reads as text in its place
  if (
    thought.author_type === ThoughtAuthorType.Text ||
    AGENT_TEXT_ID.test(thought.id) ||
    NESTED_TEXT_ID.test(thought.id)
  ) {
    view.asText = true
    return
  }
  if (applyBackgroundView(view, thought, context)) return
  view.icon = codeMinionIcon(thought)
  applyCallView(view, thought)
  if (SETUP_ID.test(thought.id)) {
    view.collapsible = true
    // A setup step folds its allowed reads per host; the other steps keep every record
    view.groupChildren = (children) => groupGatewayChildren(children, thought.id)
  }
  applyGatewayView(view, thought)
}
