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

import { useEffect } from 'react'

import { fetchMCPAuthStatus } from '@/utils/mcpAuthStatus'

const isMcpAuthenticated = (id: string): Promise<boolean> =>
  fetchMCPAuthStatus(id)
    .then(({ status }) => status === 'authenticated')
    .catch(() => false)

/**
 * The sign-in window has no opener, so no message reaches this page. Instead, when the user comes
 * back to the tab, ask the same status endpoint `watchSignInWindow` uses, and call `onAuthenticated`
 * once any stopped server reports `authenticated`. It never resumes anything.
 */
export const useStopSignInStatus = (
  mcpConfigIds: string[],
  onAuthenticated: () => void,
  enabled: boolean
) => {
  const key = mcpConfigIds.join(',')

  useEffect(() => {
    if (!enabled || !mcpConfigIds.length) return () => undefined

    let cancelled = false
    const check = async () => {
      if (document.visibilityState === 'hidden') return
      const results = await Promise.all(mcpConfigIds.map(isMcpAuthenticated))
      if (!cancelled && results.some(Boolean)) onAuthenticated()
    }

    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, onAuthenticated])
}
