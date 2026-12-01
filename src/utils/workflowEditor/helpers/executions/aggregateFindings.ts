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
import type { ExtendedWorkflowExecutionState, RuntimeFinding } from '@/types/entity/workflow'

export type FindingCount = { count: number; hasStrict: boolean }

export interface FindingsAggregate {
  /** Findings per execution state record id (a row), own findings only. */
  byStateRecord: Map<string, FindingCount>
  /** Findings per node (finding.stateId), summed over every run of the node. */
  byNode: Map<string, FindingCount>
  nodesWithFindings: number
  total: number
}

type RowState = Pick<
  ExtendedWorkflowExecutionState,
  'id' | 'name' | 'resolvedId' | 'iteration_number'
>

const bump = (map: Map<string, FindingCount>, key: string, strict: boolean) => {
  const current = map.get(key) ?? { count: 0, hasStrict: false }
  map.set(key, { count: current.count + 1, hasStrict: current.hasStrict || strict })
}

const matchesIteration = (state: RowState, iterationKey: string): boolean => {
  if (!iterationKey) return state.iteration_number == null
  return state.name === iterationKey || String(state.iteration_number) === iterationKey
}

const findRow = (finding: RuntimeFinding, states: RowState[]): RowState | undefined => {
  if (finding.executionStateId) {
    const byId = states.find((s) => s.id === finding.executionStateId)
    if (byId) return byId
  }
  return states.find(
    (s) => s.resolvedId === finding.stateId && matchesIteration(s, finding.iterationKey)
  )
}

/**
 * Counts findings per row and per node. A finding with no matching row still counts toward the
 * total and its node. Pure: memoize on [findings, states].
 */
export const aggregateFindings = (
  findings: RuntimeFinding[],
  states: RowState[]
): FindingsAggregate => {
  const byStateRecord = new Map<string, FindingCount>()
  const byNode = new Map<string, FindingCount>()

  findings.forEach((finding) => {
    const strict = finding.mode === 'strict'
    bump(byNode, finding.stateId, strict)
    const row = findRow(finding, states)
    if (row) bump(byStateRecord, row.id, strict)
  })

  return { byStateRecord, byNode, nodesWithFindings: byNode.size, total: findings.length }
}

/** Findings that belong to one row (state record), matched the same way as the counts. */
export const findingsForRecord = (
  findings: RuntimeFinding[],
  states: RowState[],
  recordId: string
): RuntimeFinding[] => findings.filter((f) => findRow(f, states)?.id === recordId)
