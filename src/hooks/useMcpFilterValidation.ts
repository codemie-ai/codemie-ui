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

import { HTTP_STATUS } from '@/constants'
import { MCP_FILTER_INVALID_MESSAGE } from '@/constants/mcp'
import { mcpStore } from '@/store/mcp'

/**
 * True when `reason` carries a 404/not-found signal from the API layer (api.get rejects with
 * the Response itself — see src/utils/api.ts `makeRequest`). Any other rejection (network error,
 * 5xx, abort) is a transient failure, not proof the id is invalid.
 */
const isNotFoundError = (reason: unknown): boolean =>
  reason instanceof Response && reason.status === HTTP_STATUS.NOT_FOUND

/**
 * Validates that every `mcp_config_ids` value selected via the Assistants/Skills/Workflows filter
 * (either from the URL or persisted state) still resolves to an MCP configuration the current user can access.
 * An unknown or inaccessible id must surface as a distinct empty state rather than a silently
 * unfiltered list — see EPMCDME-15653.
 *
 * Favorites never applies `mcp_config_ids`, so with `isFavorites` nothing is validated and no
 * message is returned (an unknown id must not explain an empty Favorites list).
 */
export const useMcpFilterValidation = (
  mcpConfigIds?: string[],
  isFavorites = false
): { invalidMcpFilter: boolean; invalidMcpMessage: string | undefined } => {
  const [invalidMcpFilter, setInvalidMcpFilter] = useState(false)
  const idsKey = useMemo(
    () => JSON.stringify(isFavorites ? [] : (mcpConfigIds ?? []).filter(Boolean)),
    [mcpConfigIds, isFavorites]
  )

  useEffect(() => {
    const ids = JSON.parse(idsKey) as string[]
    let cancelled = false

    if (ids.length === 0) {
      setInvalidMcpFilter(false)
      return () => {
        cancelled = true
      }
    }

    Promise.allSettled(
      ids.map((id) => Promise.resolve(mcpStore.getCachedConfig(id) ?? mcpStore.getConfig(id)))
    ).then((results) => {
      if (cancelled) return
      const hasNotFound = results.some(
        (result) => result.status === 'rejected' && isNotFoundError(result.reason)
      )
      setInvalidMcpFilter(hasNotFound)
    })

    return () => {
      cancelled = true
    }
  }, [idsKey])

  return {
    invalidMcpFilter,
    invalidMcpMessage: invalidMcpFilter ? MCP_FILTER_INVALID_MESSAGE : undefined,
  }
}
