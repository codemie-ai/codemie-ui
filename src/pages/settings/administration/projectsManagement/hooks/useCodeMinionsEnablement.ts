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

import { useEffect, useState } from 'react'

import { codeminionsAdminStore } from '@/store/codeminionsAdmin'

interface LoadResult {
  projectName: string
  enabled: boolean
  failed: boolean
}

/**
 * The admin's CodeMinions state for one project, read when the modal opens. A project without a
 * row is off. A result for an earlier project name is never reported for the current one.
 */
export const useCodeMinionsEnablement = (
  visible: boolean,
  projectName: string | undefined,
  active: boolean
) => {
  const [result, setResult] = useState<LoadResult | null>(null)

  useEffect(() => {
    let stale = false
    if (visible && active && projectName) {
      setResult(null)
      codeminionsAdminStore.load().then((ok) => {
        const row = codeminionsAdminStore.rows.find((r) => r.project === projectName)
        if (!stale) setResult({ projectName, enabled: !!row?.enabled, failed: !ok })
      })
    }
    return () => {
      stale = true
    }
  }, [visible, active, projectName])

  const current = result?.projectName === projectName ? result : null
  return {
    /** Shown while loading (disabled) and after a good load; hidden when the load failed */
    show: active && !current?.failed,
    loading: active && !current,
    enabled: current && !current.failed ? current.enabled : undefined,
    /** Why the load failed, kept in the store so the form can say it after the toast is gone */
    error: current?.failed ? codeminionsAdminStore.error : null,
  }
}
