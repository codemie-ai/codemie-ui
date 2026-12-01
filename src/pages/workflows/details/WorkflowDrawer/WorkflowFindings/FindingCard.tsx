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

import StatusBadge from '@/components/StatusBadge'
import type { RuntimeFinding } from '@/types/entity/workflow'
import { cn } from '@/utils/utils'
import { ISSUE_SEVERITY } from '@/utils/workflowEditor/helpers/issueSeverity'

import { provenanceText } from './provenanceText'

const MODE_OUTCOME = { warn: 'WARNING', strict: 'ERROR' } as const

interface FindingCardProps {
  finding: RuntimeFinding
  /** Resolves a provenance node name to a state record id, or null when it has no run. */
  resolveNode?: (name: string) => string | null
  onSelectNode?: (stateId: string) => void
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex gap-2 text-xs">
    <span className="shrink-0 text-text-quaternary">{label}</span>
    <span className="min-w-0 max-h-20 overflow-y-auto break-words whitespace-pre-wrap">
      {value}
    </span>
  </div>
)

const FindingCard = ({ finding, resolveNode, onSelectNode }: FindingCardProps) => {
  const severity = ISSUE_SEVERITY[MODE_OUTCOME[finding.mode] ?? 'ERROR']
  const provenance = finding.provenance ? provenanceText(finding.provenance) : null

  return (
    <li
      data-testid={`finding-card-${finding.id}`}
      className={cn('flex flex-col gap-2 rounded-xl border p-3', severity.borderClass)}
    >
      <div className="flex items-center gap-2">
        <StatusBadge status={severity.badgeStatus} text={finding.mode} />
      </div>
      <h4 className="text-sm font-semibold break-words">{finding.message}</h4>
      {finding.field && <Row label="Field" value={finding.field} />}
      <Row label="Expected" value={finding.expected} />
      <Row label="Actual" value={finding.actual} />
      {provenance && (
        <p className="text-xs text-text-quaternary">
          {provenance.segments.map((segment, i) => {
            if ('text' in segment) return segment.text
            const target = resolveNode?.(segment.node) ?? null
            if (!target || !onSelectNode) return segment.node
            return (
              <button
                // eslint-disable-next-line react/no-array-index-key
                key={i}
                type="button"
                className="underline hover:text-text-primary"
                onClick={() => onSelectNode(target)}
              >
                {segment.node}
              </button>
            )
          })}
        </p>
      )}
    </li>
  )
}

export default FindingCard
