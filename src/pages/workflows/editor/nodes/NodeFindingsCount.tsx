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

import { cn } from '@/utils/utils'
import { ISSUE_SEVERITY } from '@/utils/workflowEditor/helpers/issueSeverity'

export interface NodeFindings {
  count: number
  hasStrict: boolean
}

/** Runtime-finding count at a node's top-left corner: red when any finding is strict, else amber. */
const NodeFindingsCount: FC<{ findings?: NodeFindings }> = ({ findings }) => {
  if (!findings || findings.count <= 0) return null

  const severity = ISSUE_SEVERITY[findings.hasStrict ? 'ERROR' : 'WARNING']

  return (
    <span
      data-testid="node-findings-count"
      title={`${findings.count} contract ${findings.count === 1 ? 'finding' : 'findings'}`}
      className={cn(
        'absolute -top-2.5 left-3 z-10 rounded-full border bg-surface-base-chat px-1.5 text-[11px] leading-4',
        severity.borderClass,
        findings.hasStrict ? 'text-text-error' : 'text-aborted-primary'
      )}
    >
      {findings.count}
    </span>
  )
}

export default NodeFindingsCount
