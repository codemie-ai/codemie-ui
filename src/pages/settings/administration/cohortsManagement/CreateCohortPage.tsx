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

import { FC, useState } from 'react'

import { COHORTS_PATH } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { cohortsStore } from '@/store/cohorts'

import CohortForm from './components/CohortForm'
import { useCohortStatusWatch } from './hooks/useCohortStatusWatch'

const CreateCohortPage: FC = () => {
  const router = useVueRouter()
  const [submitting, setSubmitting] = useState(false)

  useCohortStatusWatch()

  const leave = () => router.push(COHORTS_PATH)

  const content = (
    <CohortForm
      submitLabel={(count) => `Create (${count})`}
      submitErrorFallback="Failed to create cohort"
      leaveMessage="You have not created this cohort yet. Discard it before leaving?"
      submitting={submitting}
      onSubmittingChange={setSubmitting}
      onSubmit={async (name, selection) => {
        await cohortsStore.createCohort({ name, ...selection })
      }}
      onLeave={leave}
    />
  )

  return (
    <SettingsLayout
      contentTitle="New cohort"
      content={content}
      onBack={() => !submitting && leave()}
    />
  )
}

export default CreateCohortPage
