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

import { useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import { SkillCategoriesStatus } from '@/pages/skills/utils/skillCategories'
import { skillsStore } from '@/store/skills'

type SkillCategoryOption = { label: string; value: string }

// Several components on one screen ask for the list at once: they share one request, so a failure
// shows one error toast, not one per instance.
let inFlightRequest: Promise<unknown> | null = null

const loadSkillCategories = (): Promise<unknown> => {
  if (!inFlightRequest) {
    inFlightRequest = skillsStore.fetchSkillCategories().finally(() => {
      inFlightRequest = null
    })
  }
  return inFlightRequest
}

/**
 * The platform categories for skills: the options, and whether the list has settled. The cached
 * list may predate a change, so the status follows the fetch started on mount, not the cache.
 * With `enabled: false` nothing is fetched and the status is pending, also after a disable that
 * follows a settled fetch, so a reopened modal waits for a fresh list.
 */
export const useSkillCategories = ({ enabled = true }: { enabled?: boolean } = {}): {
  options: SkillCategoryOption[]
  status: SkillCategoriesStatus
} => {
  const { skillCategories } = useSnapshot(skillsStore)
  const [status, setStatus] = useState<SkillCategoriesStatus>('pending')

  useEffect(() => {
    let cancelled = false
    // A component that is always mounted but shows the list only sometimes (a closed modal) must
    // not fetch it once per instance.
    setStatus('pending')
    if (enabled) {
      loadSkillCategories()
        .then(() => !cancelled && setStatus('ready'))
        .catch(() => !cancelled && setStatus('failed'))
    }
    return () => {
      cancelled = true
    }
  }, [enabled])

  const options = useMemo(
    () => skillCategories.map(({ label, value }) => ({ label, value })),
    [skillCategories]
  )

  return { options, status }
}
