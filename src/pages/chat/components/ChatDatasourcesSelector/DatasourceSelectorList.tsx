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

import React, { useMemo } from 'react'

import { Checkbox } from '@/components/form/Checkbox'
import Spinner from '@/components/Spinner'
import { ContextOverrideItem } from '@/utils/chatStorageUtils'
import { humanize } from '@/utils/helpers'
import { cn } from '@/utils/utils'

interface DatasourceSelectorListProps {
  datasources: ContextOverrideItem[]
  selectedIds: string[]
  onToggle: (datasource: ContextOverrideItem) => void
  loading?: boolean
}

const DatasourceSelectorList: React.FC<DatasourceSelectorListProps> = ({
  datasources,
  selectedIds,
  onToggle,
  loading = false,
}) => {
  const selectedIdsSet = useMemo(() => new Set(selectedIds), [selectedIds])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Spinner rootClassName="min-h-0" className="w-6 h-6" />
      </div>
    )
  }

  if (datasources.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-48 text-text-secondary">
        <p className="text-sm">No datasources available</p>
        <p className="text-xs mt-1">Only datasources with completed indexing are listed</p>
      </div>
    )
  }

  return (
    <div className="max-h-64 overflow-y-auto border border-border-primary rounded-lg divide-y divide-border-primary">
      {datasources.map((datasource) => {
        const isSelected = selectedIdsSet.has(datasource.id)
        return (
          <label
            key={datasource.id}
            className={cn(
              'flex items-center gap-3 p-3 cursor-pointer hover:bg-surface-hover transition-colors',
              isSelected && 'bg-surface-elevated'
            )}
          >
            <Checkbox
              checked={isSelected}
              onChange={() => onToggle(datasource)}
              rootClassName="shrink-0"
            />
            <span className="flex-1 min-w-0 text-sm font-medium text-text-primary truncate">
              {datasource.name}
            </span>
            <span className="shrink-0 px-2 py-0.5 rounded-full uppercase text-xs text-text-quaternary border border-border-subtle bg-not-started-tertiary">
              {humanize(datasource.context_type)}
            </span>
          </label>
        )
      })}
    </div>
  )
}

DatasourceSelectorList.displayName = 'DatasourceSelectorList'

export default DatasourceSelectorList
