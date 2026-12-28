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

import { FC, useCallback, useEffect, useState } from 'react'

import InfoWarning from '@/components/InfoWarning'
import Spinner from '@/components/Spinner'
import { InfoWarningType } from '@/constants'
import { useVueRouter } from '@/hooks/useVueRouter'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import { goBackFromCohortEdit } from '@/pages/settings/administration/utils/goBackAdministration'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { Cohort, cohortsStore } from '@/store/cohorts'
import { cohortErrorMessage } from '@/utils/cohortErrorMessage'

import CohortForm from './components/CohortForm'
import { useCohortStatusWatch } from './hooks/useCohortStatusWatch'

const notEditableReason = (cohort: Cohort): string | null => {
  if (cohort.type === 'predefined') return 'Predefined cohorts cannot be edited.'
  if (cohort.status === 'Creating')
    return 'This cohort is still being created. You can edit it when it is ready.'
  if (cohort.status === 'Failed')
    return 'This cohort failed to be created, so it cannot be edited. Delete it and create it again.'
  return null
}

/** The cohort as the page the admin came from showed it, until its current state is loaded. */
const shownCohort = (id: string): Cohort | null => {
  const { detail, list } = cohortsStore
  const cohort = detail.cohort?.id === id ? detail.cohort : list.find((row) => row.id === id)
  return cohort ? { ...cohort } : null
}

const EditCohort: FC<{ cohortId: string }> = ({ cohortId }) => {
  // Kept here, not read from the store: a reload elsewhere must not replace the form being edited.
  const [cohort, setCohort] = useState(() => shownCohort(cohortId))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      setCohort(await cohortsStore.getCohort(cohortId))
    } catch (e) {
      setError(cohortErrorMessage(e, 'Please try again.'))
    }
  }, [cohortId])

  useEffect(() => {
    load()
  }, [load])

  const reason = cohort && notEditableReason(cohort)

  useCohortStatusWatch(() => {
    if (reason) load()
  })

  const content =
    cohort && !reason && !error ? (
      <CohortForm
        key={cohort.name}
        cohort={cohort}
        submitLabel={() => 'Save'}
        submitErrorFallback="Failed to save cohort"
        leaveMessage="You have unsaved changes to this cohort. Discard them before leaving?"
        submitting={submitting}
        onSubmittingChange={setSubmitting}
        onSubmit={(name, selection) =>
          cohortsStore.updateCohort(cohort.id, {
            ...(name !== cohort.name && { name }),
            ...selection,
          })
        }
        onLeave={goBackFromCohortEdit}
      />
    ) : (
      <div className="pt-4">
        {error && (
          <TableLoadErrorBanner title="Failed to load cohort." detail={error} onRetry={load} />
        )}
        {reason && <InfoWarning type={InfoWarningType.INFO} message={reason} />}
        {!error && !reason && <Spinner />}
      </div>
    )

  return (
    <SettingsLayout
      contentTitle="Edit cohort"
      content={content}
      onBack={() => !submitting && goBackFromCohortEdit()}
    />
  )
}

const EditCohortPage: FC = () => {
  const { cohortId } = useVueRouter().params
  return <EditCohort key={String(cohortId)} cohortId={String(cohortId)} />
}

export default EditCohortPage
