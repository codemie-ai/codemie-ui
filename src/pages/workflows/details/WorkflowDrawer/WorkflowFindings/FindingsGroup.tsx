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

import type { RuntimeFinding } from '@/types/entity/workflow'
import { findLatestRun } from '@/utils/workflowEditor/helpers/executions/findLatestRun'

import FindingCard from './FindingCard'

type RunStates = Parameters<typeof findLatestRun>[1]

const HEADING = { input: 'Input contract', output: 'Output contract' } as const

interface FindingsGroupProps {
  check: 'input' | 'output'
  findings: RuntimeFinding[]
  /** Loaded state list; provenance names are linked only when they resolve here. */
  states?: RunStates
  onSelectNode?: (stateId: string) => void
}

const FindingsGroup = ({ check, findings, states = [], onSelectNode }: FindingsGroupProps) => {
  const shown = findings.filter((f) => f.check === check)
  if (!shown.length) return null

  const ordered = [
    ...shown.filter((f) => f.mode === 'strict'),
    ...shown.filter((f) => f.mode !== 'strict'),
  ]

  return (
    <section className="flex flex-col gap-2 pb-3">
      <h3 className="text-sm font-semibold">
        {`${HEADING[check]} (${shown.length} ${shown.length === 1 ? 'finding' : 'findings'})`}
      </h3>
      <ul className="flex flex-col gap-2">
        {ordered.map((f) => (
          <FindingCard
            key={f.id}
            finding={f}
            resolveNode={(name) => findLatestRun(name, states)}
            onSelectNode={onSelectNode}
          />
        ))}
      </ul>
    </section>
  )
}

export default FindingsGroup
