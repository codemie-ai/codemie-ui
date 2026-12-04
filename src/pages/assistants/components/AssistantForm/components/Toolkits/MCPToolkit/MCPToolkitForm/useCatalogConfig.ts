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

import { mcpStore } from '@/store/mcp'
import { MCPServerConfig } from '@/types/entity/mcp'

export type CatalogConfigStatus = 'idle' | 'loading' | 'loaded' | 'error'

interface CatalogConfigState {
  mcpConfigId?: string | null
  catalogConfig?: MCPServerConfig
  status: CatalogConfigStatus
}

// Derived synchronously from the cache so a cached entry is "loaded" on the first render, and an
// uncached one is "loading" before any effect runs.
const getInitialState = (mcpConfigId?: string | null): CatalogConfigState => {
  if (!mcpConfigId) return { mcpConfigId, status: 'idle' }

  const cached = mcpStore.getCachedConfig(mcpConfigId)
  return cached
    ? { mcpConfigId, catalogConfig: cached.config, status: 'loaded' }
    : { mcpConfigId, status: 'loading' }
}

/** Loads the catalog entry a server references, from the store cache or the API. */
export const useCatalogConfig = (mcpConfigId?: string | null) => {
  const [state, setState] = useState(() => getInitialState(mcpConfigId))

  useEffect(() => {
    let cancelled = false
    const initial = getInitialState(mcpConfigId)
    setState(initial)

    if (mcpConfigId && initial.status === 'loading') {
      mcpStore
        .getConfig(mcpConfigId)
        .then((entry) => {
          if (!cancelled) {
            setState({ mcpConfigId, catalogConfig: entry.config, status: 'loaded' })
          }
        })
        .catch(() => {
          if (!cancelled) setState({ mcpConfigId, status: 'error' })
        })
    }

    return () => {
      cancelled = true
    }
  }, [mcpConfigId])

  // A render right after the id changed must not expose the previous entry.
  return state.mcpConfigId === mcpConfigId ? state : getInitialState(mcpConfigId)
}
