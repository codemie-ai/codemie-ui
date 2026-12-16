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

import { useState, useEffect, useMemo } from 'react'

import { ASSISTANT_INDEX_SCOPES } from '@/constants/assistants'
import { useCoreAvailable } from '@/hooks/useFeatureFlags'
import { assistantsStore } from '@/store/assistants'
import { dataSourceStore } from '@/store/dataSources'
import { workflowsStore } from '@/store/workflows'

type ResourceOption = { label: string; value: string }

export function useResourceOptions(
  resourceType: string,
  project?: string,
  search?: string,
  perPage?: number,
  selectedId?: string
): {
  options: ResourceOption[]
  loading: boolean
} {
  const [options, setOptions] = useState<ResourceOption[]>([])
  const [loading, setLoading] = useState(false)
  const [loadedType, setLoadedType] = useState<string | null>(null)
  const [pinned, setPinned] = useState<(ResourceOption & { type: string }) | null>(null)
  const isCoreOn = useCoreAvailable()

  useEffect(() => {
    // assistants and workflows are core-only: no request when core is off
    if (!resourceType || (!isCoreOn && resourceType !== 'datasource')) {
      setOptions([])
      setLoading(false)
      return () => {}
    }
    let cancelled = false
    setLoading(true)
    setLoadedType(null)
    const fetchOptions = async () => {
      try {
        let mapped: ResourceOption[] = []
        if (resourceType === 'assistant') {
          const data = await assistantsStore.getAssistantOptions(search ?? '', {
            project,
            ...(perPage ? { per_page: perPage } : {}),
          })
          mapped = data.map((item: { id: string; name: string }) => ({
            label: item.name,
            value: String(item.id),
          }))
        } else if (resourceType === 'workflow') {
          const data = await workflowsStore.getWorkflowOptions({ search, project })
          mapped = data.map((item: { id: string; name: string }) => ({
            label: item.name,
            value: String(item.id),
          }))
        } else if (resourceType === 'datasource') {
          const data = await dataSourceStore.getDataSourceOptions({ project, query: search })
          mapped = data.map((item: { id: string; repo_name: string }) => ({
            label: item.repo_name,
            value: String(item.id),
          }))
        }
        if (!cancelled) setOptions(mapped)
      } catch {
        if (!cancelled) setOptions([])
      } finally {
        if (!cancelled) {
          setLoading(false)
          setLoadedType(resourceType)
        }
      }
    }
    fetchOptions()
    return () => {
      cancelled = true
    }
  }, [resourceType, project, search, perPage, isCoreOn])

  const inPage = !!selectedId && options.some((o) => o.value === selectedId)

  // Resolve the stored assistant or workflow by id when it is outside the fetched page
  useEffect(() => {
    if (!['assistant', 'workflow'].includes(resourceType) || !isCoreOn || !selectedId) {
      setPinned(null)
      return () => {}
    }
    if (
      loadedType !== resourceType ||
      inPage ||
      (pinned?.value === selectedId && pinned.type === resourceType)
    )
      return () => {}
    let cancelled = false
    const resolve = async () => {
      let label = selectedId
      try {
        const data =
          resourceType === 'workflow'
            ? await workflowsStore.getWorkflowOptions({ ids: [selectedId] })
            : await assistantsStore.getAssistantOptions(
                '',
                { ids: [selectedId] },
                ASSISTANT_INDEX_SCOPES.ALL
              )
        const found = data.find((item: { id: string }) => String(item.id) === selectedId)
        if (found?.name) label = found.name
      } catch {
        // fall back to the id as label
      }
      if (!cancelled) setPinned({ label, value: selectedId, type: resourceType })
    }
    resolve()
    return () => {
      cancelled = true
    }
  }, [resourceType, selectedId, isCoreOn, loadedType, inPage, pinned?.value, pinned?.type])

  const mergedOptions = useMemo(
    () =>
      pinned && pinned.value === selectedId && pinned.type === resourceType && !inPage
        ? [...options, { label: pinned.label, value: pinned.value }]
        : options,
    [options, pinned, selectedId, inPage, resourceType]
  )

  return { options: mergedOptions, loading }
}
