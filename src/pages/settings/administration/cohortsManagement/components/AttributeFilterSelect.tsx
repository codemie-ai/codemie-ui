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
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import MultiSelect from '@/components/form/MultiSelect/MultiSelect'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import { cohortsStore } from '@/store/cohorts'
import { cohortErrorMessage } from '@/utils/cohortErrorMessage'

import { COHORT_ATTRIBUTES, CohortAttribute } from '../cohortAttributes'

const DEBOUNCE_MS = 500

interface AttributeFilterSelectProps {
  attribute: CohortAttribute
  value: string[]
  onChange: (values: string[]) => void
}

const AttributeFilterSelect: FC<AttributeFilterSelectProps> = ({ attribute, value, onChange }) => {
  const [query, setQuery] = useState('')
  const [fetched, setFetched] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const label = COHORT_ATTRIBUTES.find((a) => a.key === attribute)?.label ?? attribute

  const search = useCallback(
    async (q: string) => {
      requestIdRef.current += 1
      const requestId = requestIdRef.current
      setLoading(true)
      try {
        const values = await cohortsStore.getEnrichmentValues(attribute, q)
        if (requestId === requestIdRef.current) {
          setFetched(values)
          setError(null)
        }
      } catch (e) {
        if (requestId === requestIdRef.current) {
          setFetched([])
          setError(cohortErrorMessage(e, 'Please try again.'))
        }
      } finally {
        if (requestId === requestIdRef.current) setLoading(false)
      }
    },
    [attribute]
  )

  useEffect(() => {
    setQuery('')
    search('')
  }, [search])

  const runSearch = useCallback(() => {
    search(query)
  }, [search, query])

  useDebouncedApply(query, DEBOUNCE_MS, runSearch)

  const options = useMemo(() => {
    const extra = value.filter((v) => !fetched.includes(v))
    return [...extra, ...fetched].map((v) => ({ label: v, value: v }))
  }, [fetched, value])

  return (
    <>
      <MultiSelect
        label={label}
        placeholder={`Select ${label.toLowerCase()}`}
        filterPlaceholder={`Search ${label.toLowerCase()}`}
        value={value}
        options={options}
        onChange={(e) => onChange((e.value as string[] | undefined) ?? [])}
        onFilter={setQuery}
        loading={loading}
        serverSideFilter
        preserveOptionOrder
        showCheckbox
        panelSize="md"
        fullWidth
      />
      {error && (
        <TableLoadErrorBanner
          title={`Failed to load ${label.toLowerCase()} values.`}
          detail={error}
          onRetry={() => search(query)}
        />
      )}
    </>
  )
}

export default AttributeFilterSelect
