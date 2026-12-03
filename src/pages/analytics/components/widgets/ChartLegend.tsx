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

import { FC, ReactNode } from 'react'

import { cn } from '@/utils/utils'

export interface ChartLegendItem {
  label: string
  value: number
  formattedValue: string
  color: string
  // Next to the value, e.g. a pricing warning of this item.
  marker?: ReactNode
}

interface ChartLegendProps {
  items: ChartLegendItem[]
  // Legend under the chart: spans the card and scrolls within the height its parent leaves.
  fullWidth?: boolean
}

/**
 * Reusable chart legend component
 * Displays legend items as a table with color indicators, labels, and values
 */
const ChartLegend: FC<ChartLegendProps> = ({ items, fullWidth = false }) => {
  return (
    <div
      className={cn(
        'flex-1 flex flex-col min-w-0 overflow-hidden',
        fullWidth ? 'min-h-0 w-full' : 'justify-center max-w-md'
      )}
    >
      <div
        // show-scroll turns the app-wide hidden scrollbar on; its thumb is too close to the card colour.
        className={cn(
          'overflow-y-auto',
          fullWidth
            ? 'show-scroll min-h-0 pr-2 [&::-webkit-scrollbar-thumb]:!bg-icon-tertiary [scrollbar-color:theme(colors.icon.tertiary)_transparent]'
            : 'max-h-[360px]'
        )}
      >
        <div className="space-y-2">
          {items.map((item, index) => (
            <div
              key={index}
              className="flex items-center gap-2 text-xs overflow-hidden"
              title={`${item.label}: ${item.formattedValue}`}
            >
              {/* Color box */}
              <div
                className="w-3 h-3 rounded-sm flex-shrink-0"
                style={{ backgroundColor: item.color }}
              />
              {/* Label - truncated */}
              <div className="flex-1 min-w-0 overflow-hidden">
                <div className="truncate text-text-primary">{item.label}</div>
              </div>
              {/* Value - always visible */}
              <div className="flex flex-shrink-0 items-center gap-1 font-medium text-text-primary whitespace-nowrap">
                {item.marker}
                {item.formattedValue}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default ChartLegend
