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

import {
  ADMINISTRATION_USERS,
  COHORTS_MANAGEMENT,
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
  COST_CENTERS_MANAGEMENT_DETAIL,
  PROJECTS_MANAGEMENT,
} from '@/constants/routes'
import { navigateBack } from '@/utils/helpers'

export const goBackProjectDetails = (defaultPath: string = PROJECTS_MANAGEMENT) => {
  navigateBack(
    defaultPath,
    PROJECTS_MANAGEMENT,
    ADMINISTRATION_USERS,
    COST_CENTERS_MANAGEMENT_DETAIL
  )
}

/** To the list or cohort tab the admin came from; without history, to the cohort's page (listed last). */
export const goBackFromCohortEdit = () => {
  navigateBack(
    COHORTS_MANAGEMENT,
    COHORTS_MANAGEMENT_MEMBERS,
    COHORTS_MANAGEMENT_MODELS,
    COHORTS_MANAGEMENT_OVERVIEW
  )
}
