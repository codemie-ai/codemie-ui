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

interface FindingsSummaryProps {
  total: number
  nodes: number
  /** Backend dropped_count, never computed by subtraction. */
  dropped: number
  hasStrict: boolean
  onSelect: () => void
}

/** Run-level runtime-finding summary above the node list. Plain text only. */
const FindingsSummary: FC<FindingsSummaryProps> = ({
  total,
  nodes,
  dropped,
  hasStrict,
  onSelect,
}) => {
  if (total <= 0 && dropped <= 0) return null

  const severity = ISSUE_SEVERITY[hasStrict ? 'ERROR' : 'WARNING']

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex flex-col items-start gap-0.5 rounded-lg border p-2 text-left text-xs',
        severity.borderClass,
        hasStrict ? 'text-text-error' : 'text-aborted-primary'
      )}
    >
      <span>
        {total} contract {total === 1 ? 'finding' : 'findings'} on {nodes}{' '}
        {nodes === 1 ? 'node' : 'nodes'}
      </span>
      {dropped > 0 && <span>{dropped} not shown</span>}
    </button>
  )
}

export default FindingsSummary
