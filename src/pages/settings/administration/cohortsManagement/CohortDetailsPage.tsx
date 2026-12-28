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

import EditSvg from '@/assets/icons/edit.svg?react'
import Button from '@/components/Button'
import Spinner from '@/components/Spinner'
import { ButtonSize, ButtonType } from '@/constants'
import { COHORTS_MANAGEMENT_EDIT, COHORTS_PATH } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'

import CohortDetailsNavigation, {
  CohortDetailsTab,
  getCohortDetailsTab,
} from './CohortDetailsNavigation'
import CohortMembersSection from './CohortMembersSection'
import CohortModelsSection from './CohortModelsSection'
import CohortOverviewSection from './CohortOverviewSection'
import { useCohortDetail } from './hooks/useCohortDetail'
import { useCohortStatusWatch } from './hooks/useCohortStatusWatch'

/** Every tab route renders this page, so switching tabs keeps the settings layout mounted. */
const CohortDetailsPage: FC = () => {
  const router = useVueRouter()
  const activeTab = getCohortDetailsTab(router.name)
  const { cohortId, cohort, loading, error, reload } = useCohortDetail()

  useCohortStatusWatch(reload)

  const isMembersTab = activeTab === CohortDetailsTab.Members

  // The layout's own box is one screen tall; this one grows with the tab, so the navigation stays stuck.
  const content = (
    <div className="min-h-full">
      <CohortDetailsNavigation cohortId={cohortId} activeTab={activeTab} />
      {error && (
        <TableLoadErrorBanner title="Failed to load cohort." detail={error} onRetry={reload} />
      )}
      {isMembersTab && <CohortMembersSection cohortId={cohortId} cohort={cohort} />}
      {!isMembersTab && loading && !cohort && <Spinner />}
      {cohort && activeTab === CohortDetailsTab.Overview && (
        <CohortOverviewSection cohort={cohort} />
      )}
      {cohort && activeTab === CohortDetailsTab.Models && <CohortModelsSection cohort={cohort} />}
    </div>
  )

  const editButton = cohort?.type === 'custom' && cohort.status !== 'Failed' && (
    <Button
      variant={ButtonType.SECONDARY}
      size={ButtonSize.MEDIUM}
      disabled={cohort.status === 'Creating'}
      onClick={() => router.push({ name: COHORTS_MANAGEMENT_EDIT, params: { cohortId } })}
    >
      <EditSvg />
      Edit Cohort
    </Button>
  )

  return (
    <SettingsLayout
      contentTitle={cohort?.name ?? 'Cohort details'}
      content={content}
      rightContent={editButton}
      onBack={() => router.push(COHORTS_PATH)}
    />
  )
}

export default CohortDetailsPage
