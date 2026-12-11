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

import type { Thought } from '@/types/entity/conversation'

/** CodeMinion step ids: one module owns the grammar the store and the thought view read */

// A CodeMinion process step: it outlives the turn that opened it
export const PROCESS_STEP_ID_REGEX = /^agent:process:[^:]+$/

// The agent's text run between its steps (§7.3), and a subagent's or a process's own, under its parent
export const AGENT_TEXT_ID = /^agent:text:\d+$/
export const NESTED_TEXT_ID = /:text:\d+$/

// A setup step's output is a log: it folds as a long tool output does
export const SETUP_ID = /^setup(:|$)/

const GATEWAY_MARKS = ['✓', '✗'] as const
export type GatewayMark = (typeof GATEWAY_MARKS)[number]

/** A gateway record's title split from the ✓ or ✗ it ends with; null when it ends with neither */
export const splitGatewayMark = (name: string): { title: string; mark: GatewayMark } | null => {
  const mark = GATEWAY_MARKS.find((candidate) => name.endsWith(candidate))
  return mark ? { title: name.slice(0, -mark.length).trimEnd(), mark } : null
}

export const isProcessStep = (thought: Pick<Thought, 'id'>): boolean =>
  PROCESS_STEP_ID_REGEX.test(thought.id)
