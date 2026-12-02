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

import { FC, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import { analyticsStore } from '@/store/analytics'
import type { AnalyticsQueryParams, TabularResponse } from '@/types/analytics'

import HostedAppsTable, { HostedSort, HostedSortKey } from './HostedAppsTable'
import { toHostedUsageRows } from './hostedUsageRows'
import AnalyticsWidget from '../components/AnalyticsWidget'
import { UA_TABLE_PAGE_OPTIONS } from '../components/usage-attribution/constants'

const STORE_KEY = 'hostedAppsUsage'
const DEFAULT_PER_PAGE = Number(UA_TABLE_PAGE_OPTIONS[0].value)

interface Props {
  filters: AnalyticsQueryParams
}

const HostedAppsUsageWidget: FC<Props> = ({ filters }) => {
  const snap = useSnapshot(analyticsStore)
  const [sort, setSort] = useState<HostedSort>({ key: 'opens', order: 'desc' })
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE)
  const [data, setData] = useState<TabularResponse | null>(null)

  // Serialized so an equal filter object from the parent does not refetch.
  const filterKey = JSON.stringify(filters)
  const stableFilters: AnalyticsQueryParams = useMemo(() => JSON.parse(filterKey), [filterKey])
  // The page belongs to the filters it was chosen under, so a filter change returns to page 0
  // without a request for the old page.
  const [pageState, setPageState] = useState({ key: filterKey, page: 0 })
  const page = pageState.key === filterKey ? pageState.page : 0
  const setPage = (p: number) => setPageState({ key: filterKey, page: p })

  // Drop the previous selection's rows the moment the filters change, so counts from a
  // prior audience never sit under a new selection while its request is in flight
  // (same pattern as HostedUsageTab, which clears its result on view change).
  useEffect(() => {
    setData(null)
  }, [filterKey])

  useEffect(() => {
    let current = true
    analyticsStore
      .fetchHostedAppsUsage({ ...stableFilters, sort: sort.key, page, per_page: perPage })
      .then((result) => {
        if (current && result) setData(result)
      })
    return () => {
      current = false
    }
  }, [stableFilters, sort.key, page, perPage])

  const rows = useMemo(() => (data ? toHostedUsageRows(data) : []), [data])
  const error = snap.error[STORE_KEY]
  const loading = !!snap.loading[STORE_KEY]

  return (
    <AnalyticsWidget
      title="Hosted Applications Usage"
      description="Opens and unique users of hosted applications within the selected filters."
      loading={loading && !data}
      error={error && !data ? { message: error.message } : null}
      expandable={false}
    >
      <div className="flex flex-col gap-3">
        {error && data && <p className="text-xs text-failed-secondary">{error.message}</p>}
        {data && !rows.length && !error && (
          <p className="text-sm text-text-quaternary">No hosted applications in your scope.</p>
        )}
        <HostedAppsTable
          rows={rows}
          sort={sort}
          onSort={(key: HostedSortKey) => {
            setSort({ key, order: 'desc' })
            setPage(0)
          }}
          pagination={{
            page,
            perPage,
            totalCount: data?.pagination.total_count ?? 0,
            // Pagination passes the current page size with every page click, so a size change is
            // only a different value; it arrives with page 0 from the size selector.
            onChange: (p, pp) => {
              setPage(p)
              if (pp && pp !== perPage) setPerPage(pp)
            },
          }}
        />
      </div>
    </AnalyticsWidget>
  )
}

export default HostedAppsUsageWidget
