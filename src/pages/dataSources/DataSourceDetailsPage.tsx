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

import React, { useCallback, useEffect, useRef, useState } from 'react'

import PageLayout from '@/components/Layouts/Layout'
import Sidebar from '@/components/Sidebar'
import Spinner from '@/components/Spinner'
import { DATASOURCES } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { dataSourceStore } from '@/store/dataSources'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'
import { navigateBack } from '@/utils/helpers'
import { isSharePointIndex } from '@/utils/indexing'

import DataSourceDetails from './components/DataSourceDetails'
import { REFRESH_TIMEOUT } from './utils/dataSourceStatus'

// Not getDataSourceStatusInfo().isInProgress: it is false while Queued and Fetching.
const shouldPoll = (details: DataSourceDetailsResponse | null) =>
  !!details && isSharePointIndex(details) && !details.completed && !details.error

const DataSourceDetailsPage: React.FC = () => {
  const router = useVueRouter()
  const [isLoading, setIsLoading] = useState(true)
  const [dataSource, setDataSource] = useState<DataSourceDetailsResponse | null>(null)

  const handleBack = () => {
    navigateBack(DATASOURCES)
  }

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Bumped on unmount and on id change: a request started earlier must not set state or re-queue.
  const generationRef = useRef(0)
  const lastDetailsRef = useRef<DataSourceDetailsResponse | null>(null)

  const loadDataSource = useCallback(
    async (quiet = false) => {
      const generation = generationRef.current
      const isStale = () => generation !== generationRef.current

      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
      if (!quiet) setIsLoading(true)

      const dataSourceId = router.currentRoute.value.params.id as string
      let details: DataSourceDetailsResponse | null = null
      try {
        details = dataSourceId
          ? await dataSourceStore.getIndexDetails(dataSourceId, { quiet })
          : null
        if (isStale()) return
        if (details) setDataSource(details)
      } catch {
        if (isStale()) return
        // A failed refresh keeps what is on screen; a failed first load clears it.
        details = quiet ? lastDetailsRef.current : null
        setDataSource(details)
      } finally {
        if (!quiet && !isStale()) setIsLoading(false)
      }
      if (isStale()) return

      lastDetailsRef.current = details
      if (shouldPoll(details)) {
        pollTimerRef.current = setTimeout(() => loadDataSource(true), REFRESH_TIMEOUT)
      }
    },
    [router.currentRoute.value.params.id]
  )

  useEffect(() => {
    loadDataSource()

    return () => {
      generationRef.current += 1
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
    }
  }, [loadDataSource])

  return (
    <div className="flex h-full">
      <Sidebar title="View DataSource" description="View your data source datails">
        <></>
      </Sidebar>
      <PageLayout title="Data Source Details" onBack={handleBack}>
        {isLoading && (
          <div className="flex justify-center m-40">
            <Spinner />
          </div>
        )}
        {!isLoading && dataSource && (
          <div className="w-full">
            <DataSourceDetails dataSource={dataSource} />
          </div>
        )}
      </PageLayout>
    </div>
  )
}

export default DataSourceDetailsPage
