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

import { CohortAttribute } from '@/types/entity/cohort'

export type { CohortAttribute, CohortFilters } from '@/types/entity/cohort'

export const COHORT_ATTRIBUTES: { key: CohortAttribute; label: string; onCreatePage: boolean }[] = [
  { key: 'country', label: 'Country', onCreatePage: true },
  { key: 'job_title', label: 'Job title', onCreatePage: true },
  { key: 'primary_skill', label: 'Primary skill', onCreatePage: true },
  { key: 'job_title_group', label: 'Job title group', onCreatePage: false },
]
