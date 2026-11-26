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

import InfoSvg from '@/assets/icons/info.svg?react'
import ProgressBar from '@/components/ProgressBar/ProgressBar'
import {
  DataSourceStatusItem,
  getDataSourceStatusInfo,
} from '@/pages/dataSources/utils/dataSourceStatus'
import { isSharePointIndex } from '@/utils/indexing'
import { cn } from '@/utils/utils'

interface Props {
  item: DataSourceStatusItem
  /** Show a SharePoint error text inline under the badge (details page). The list keeps the tooltip only. */
  inlineError?: boolean
}

const DataSourceStatus: FC<Props> = ({ item, inlineError = false }) => {
  const { title, classes, dotColor, isProviderInProgress, isTag, isInProgress } =
    getDataSourceStatusInfo(item)
  const showErrorText = inlineError && isSharePointIndex(item) && item.error && !!item.text

  return (
    <div data-onboarding="datasource-status-badge" className="flex flex-col gap-1 items-start">
      <div className="flex items-center gap-2">
        {isTag && (
          <div
            className={cn(
              'inline-flex flex-row gap-1.5 uppercase text-[10px] border-1 rounded-full  h-[17px] justify-center items-center font-semibold px-2',
              classes
            )}
          >
            <div className={cn('w-[7px] h-[7px] rounded-full', dotColor)} />
            <div className="leading-[13px] text-nowrap">{title}</div>
          </div>
        )}
        {item.error && (
          <span
            data-pr-tooltip={item.text}
            data-pr-position="left"
            className="target-tooltip cursor-pointer"
          >
            <InfoSvg className="text-failed-secondary" />
          </span>
        )}

        {isInProgress && !isProviderInProgress && (
          <ProgressBar value={item.current_state} max={item.complete_state} />
        )}
      </div>
      {showErrorText && (
        <p
          data-testid="datasource-status-error-text"
          className="max-w-xl text-xs text-failed-secondary [overflow-wrap:anywhere]"
        >
          {item.text}
        </p>
      )}
    </div>
  )
}

export default DataSourceStatus
