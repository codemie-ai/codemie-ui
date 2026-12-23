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

import {
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
} from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { cn } from '@/utils/utils'

export enum CohortDetailsTab {
  Overview = 'overview',
  Members = 'members',
  Models = 'models',
}

export const COHORT_DETAILS_TABS: ReadonlyArray<{
  id: CohortDetailsTab
  label: string
  route: string
}> = [
  { id: CohortDetailsTab.Overview, label: 'Overview', route: COHORTS_MANAGEMENT_OVERVIEW },
  { id: CohortDetailsTab.Members, label: 'Members', route: COHORTS_MANAGEMENT_MEMBERS },
  { id: CohortDetailsTab.Models, label: 'Models', route: COHORTS_MANAGEMENT_MODELS },
]

export const getCohortDetailsTab = (routeName: string): CohortDetailsTab =>
  COHORT_DETAILS_TABS.find((tab) => tab.route === routeName)?.id ?? CohortDetailsTab.Overview

interface Props {
  cohortId: string
  activeTab: CohortDetailsTab
}

const CohortDetailsNavigation: FC<Props> = ({ cohortId, activeTab }) => {
  const router = useVueRouter()

  return (
    <nav
      aria-label="Cohort sections"
      className="sticky top-0 z-20 -mx-6 shrink-0 border-b border-border-structural bg-surface-base-primary px-6"
    >
      <div className="flex gap-1 overflow-x-auto">
        {COHORT_DETAILS_TABS.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'shrink-0 px-2 pt-2 pb-4 text-sm text-text-primary border-b-2 border-transparent transition-colors hover:border-text-secondary focus-visible:rounded-md focus-visible:border-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text-primary',
                isActive &&
                  'border-text-primary hover:border-text-primary font-semibold cursor-default focus-visible:border-text-primary'
              )}
              onClick={() => {
                if (!isActive) router.push({ name: tab.route, params: { cohortId } })
              }}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export default CohortDetailsNavigation
