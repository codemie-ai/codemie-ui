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

import StatusBadge, { StatusEnum } from '@/components/StatusBadge/StatusBadge'
import { DateContent } from '@/components/Table/TableCell'
import { Scheduler } from '@/store/schedulers'
import { getCronDescription, isValidCronExpression } from '@/utils/cronValidator'

const LAST_RUN_STATUS_MAP: Record<string, (typeof StatusEnum)[keyof typeof StatusEnum]> = {
  completed: StatusEnum.Success,
  failed: StatusEnum.Error,
  running: StatusEnum.InProgress,
  never: StatusEnum.NotStarted,
}

export const renderSchedulerProject = (item: Scheduler) => <span>{item.project.name}</span>

const getScheduleDescription = (cron: string, backendDescription: string): string => {
  if (backendDescription && backendDescription !== cron) return backendDescription
  if (isValidCronExpression(cron)) return getCronDescription(cron)
  return cron
}

export const renderSchedulerSchedule = (item: Scheduler) => (
  <span>{getScheduleDescription(item.schedule.cron, item.schedule.description)}</span>
)

export const renderLastRun = (item: Scheduler) => {
  if (!item.lastRun) {
    return <span className="text-text-secondary">Never run</span>
  }
  return <DateContent rawDate={item.lastRun.startedAt} placeholder="—" />
}

export const renderLastRunStatus = (item: Scheduler) => {
  if (!item.lastRun) {
    return <span className="text-text-secondary">—</span>
  }
  const statusVariant = LAST_RUN_STATUS_MAP[item.lastRun.status] ?? StatusEnum.NotStarted
  return (
    <StatusBadge
      status={statusVariant}
      text={item.lastRun.status}
      className="font-semibold text-[10px]"
    />
  )
}

export const renderNextRun = (item: Scheduler) => (
  <DateContent rawDate={item.schedule.nextRunAt} placeholder="—" />
)

export const renderStatus = (item: Scheduler) => (
  <StatusBadge
    status={item.isEnabled ? StatusEnum.Success : StatusEnum.NotStarted}
    text={item.isEnabled ? 'Enabled' : 'Disabled'}
    className="font-semibold text-[10px]"
  />
)

export const renderResource = (item: Scheduler) => (
  <div className="flex flex-col gap-0.5">
    <span className="text-xs font-medium">{item.resource.name}</span>
    <span className="text-xs text-text-secondary">{item.resource.type}</span>
  </div>
)
