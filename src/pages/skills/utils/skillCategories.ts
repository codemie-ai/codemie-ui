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

import { skillsStore } from '@/store/skills'
import { CategorySource, withoutUnknownCategoryIds } from '@/utils/categoryFilters'

export type SkillCategoriesStatus = 'pending' | 'ready' | 'failed'

/**
 * The skill categories as a shared-helper source. A refresh that fails rejects and shows no toast:
 * the saved-filter cleanup runs in the background and must not bother the user.
 */
export const skillCategorySource: CategorySource = {
  list: () => skillsStore.skillCategories.map(({ value }) => ({ id: value })),
  refresh: () => skillsStore.fetchSkillCategories({ skipErrorHandling: true }),
}

/**
 * The ids that name a platform category. Only a loaded list can say an id is unknown, so until the
 * status is ready (or after a failed load) the ids come back untouched.
 */
export const keepKnownSkillCategoryIds = (
  ids: string[],
  options: { value: string }[],
  status: SkillCategoriesStatus
): string[] => {
  if (status !== 'ready') return ids
  return withoutUnknownCategoryIds(
    ids,
    options.map(({ value }) => ({ id: value }))
  )
}
