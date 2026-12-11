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

import { useVirtualizer } from '@tanstack/react-virtual'
import { ReactNode, useRef, useState } from 'react'

import type { Thought } from '@/types/entity/conversation'
import type { GatewaySummaryRow } from '@/utils/gatewayGrouping'

const ROW_ESTIMATE_PX = 36
const OVERSCAN_ROWS = 8
const LIST_CLASS = 'max-h-80 overflow-auto'

const requestsLabel = (host: string, count: number) => `${host}: ${count} allowed`
const deniedSuffix = (denied: number) => `, ${denied} denied`

interface GatewayHostSummaryProps {
  summary: GatewaySummaryRow
  /** Renders one folded record; supplied by the caller so this file does not import Thought */
  renderRow: (thought: Thought) => ReactNode
}

/**
 * The allowed reads of one host in one step, folded into a single collapsed row. Expanded, the
 * records sit in their own scroll container and only the visible window is rendered.
 */
export const GatewayHostSummary = ({ summary, renderRow }: GatewayHostSummaryProps) => {
  const [expanded, setExpanded] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: expanded ? summary.thoughts.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    measureElement: (element) => (element as HTMLElement).offsetHeight,
    overscan: OVERSCAN_ROWS,
  })

  const label =
    requestsLabel(summary.host, summary.count) +
    (summary.denied > 0 ? deniedSuffix(summary.denied) : '')

  return (
    <div>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded((on) => !on)}>
        {label}
      </button>
      {expanded && (
        <div ref={scrollRef} className={LIST_CLASS} data-testid="gateway-host-rows">
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((item) => (
              <div
                key={item.key}
                data-index={item.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${item.start}px)`,
                }}
              >
                {renderRow(summary.thoughts[item.index])}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default GatewayHostSummary
