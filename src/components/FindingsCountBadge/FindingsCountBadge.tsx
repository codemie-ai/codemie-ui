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

interface FindingsCountBadgeProps {
  count: number
  hasStrict: boolean
  className?: string
}

/** Runtime-finding count chip: red when any finding is strict, amber otherwise. Null at 0. */
const FindingsCountBadge: FC<FindingsCountBadgeProps> = ({ count, hasStrict, className }) => {
  if (count <= 0) return null

  const severity = ISSUE_SEVERITY[hasStrict ? 'ERROR' : 'WARNING']

  return (
    <span
      className={cn(
        'shrink-0 rounded-full border px-1.5 py-px text-[11px] leading-4',
        severity.borderClass,
        hasStrict ? 'text-text-error' : 'text-aborted-primary',
        className
      )}
    >
      {count} {count === 1 ? 'finding' : 'findings'}
    </span>
  )
}

export default FindingsCountBadge
