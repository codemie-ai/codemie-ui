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
import type { ExtendedWorkflowExecutionState } from '@/types/entity/workflow'

import { extractStateName } from './extractStateName'

type RunState = Pick<ExtendedWorkflowExecutionState, 'id' | 'name' | 'resolvedId' | 'started_at'>

const latest = (candidates: RunState[]): string | null =>
  candidates.reduce<RunState | null>((best, s) => {
    if (!best) return s
    if (!s.started_at || !best.started_at) return s
    return s.started_at >= best.started_at ? s : best
  }, null)?.id ?? null

/**
 * Resolves a node id or name to the state record id of its latest run. Ids (record id or
 * resolvedId) win over names; names also match iteration children ("x N of M"). Null if no run.
 */
export const findLatestRun = (nameOrId: string, states: RunState[]): string | null => {
  const byId = states.filter((s) => s.id === nameOrId || s.resolvedId === nameOrId)
  if (byId.length) return latest(byId)
  return latest(states.filter((s) => s.name === nameOrId || extractStateName(s.name) === nameOrId))
}
