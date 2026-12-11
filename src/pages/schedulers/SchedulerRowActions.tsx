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

import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import NavigationMore from '@/components/NavigationMore'
import { IntegrationOption } from '@/constants/integration'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Scheduler, schedulersStore } from '@/store/schedulers'

interface SchedulerRowActionsProps {
  item: Scheduler
  schedulerType: IntegrationOption
  onRun: (scheduler: Scheduler) => void
  onDelete: (scheduler: Scheduler) => void
}

const SchedulerRowActions = ({
  item,
  schedulerType,
  onRun,
  onDelete,
}: SchedulerRowActionsProps) => {
  const router = useVueRouter()

  const menuItems = [
    {
      title: item.isEnabled ? 'Disable' : 'Enable',
      icon: <InfoSvg />,
      onClick: () => schedulersStore.toggleScheduler(item.id, !item.isEnabled),
    },
    {
      title: 'Run now',
      icon: <InfoSvg />,
      disabled: !item.isEnabled,
      tooltip: item.isEnabled ? undefined : 'Enable the scheduler to run it now',
      onClick: () => onRun(item),
    },
    {
      title: 'View details',
      icon: <InfoSvg />,
      onClick: () => router.push(`/schedulers/${item.id}/runs`),
    },
    {
      title: 'Edit',
      icon: <EditSvg />,
      onClick: () =>
        router.push({
          path:
            schedulerType === IntegrationOption.PROJECT
              ? '/schedulers/project/edit'
              : '/schedulers/user/edit',
          query: {
            project_name: item.project.name,
            credential_type: 'Scheduler',
            alias: item.name,
          },
        }),
    },
    {
      title: 'Delete',
      icon: <DeleteSvg />,
      onClick: () => onDelete(item),
    },
  ]

  return (
    <div className="flex justify-end">
      <NavigationMore hideOnClickInside items={menuItems} />
    </div>
  )
}

export default SchedulerRowActions
