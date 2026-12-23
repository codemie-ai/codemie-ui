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

import { Cohort } from '@/store/cohorts'

const CohortStatusCell: FC<{ cohort: Cohort }> = ({ cohort }) => {
  if (cohort.status === 'Creating') {
    return <span className="text-text-quaternary">Creating</span>
  }
  if (cohort.status === 'Failed') {
    return (
      <span className="text-failed-secondary">
        <span className="font-semibold">Failed</span>
        {cohort.failure_reason && <span className="block text-xs">{cohort.failure_reason}</span>}
      </span>
    )
  }
  return null
}

export default CohortStatusCell
