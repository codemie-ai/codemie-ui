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
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout'
import Sidebar from '@/components/Sidebar'
import Spinner from '@/components/Spinner'
import { MODEL_REINDEX_INDEX_TYPES, PLATFORM_INDEX_PREFIX } from '@/constants/dataSources'
import { DATASOURCE_DETAILS, DATASOURCES } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { getDataSourceStatusInfo } from '@/pages/dataSources/utils/dataSourceStatus'
import { dataSourceStore } from '@/store/dataSources'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'
import { canEdit } from '@/utils/entity'
import { navigateBack } from '@/utils/helpers'
import {
  isLLMRoutingIndex,
  isKBIndex,
  isConfluenceIndex,
  isXWikiIndex,
  isJiraIndex,
  isXrayIndex,
  isAzureDevOpsWikiIndex,
  isSharePointIndex,
  isProviderIndex,
  getFullIndexType,
} from '@/utils/indexing'

import DataSourceForm, { DataSourceFormRef } from './components/DataSourceForm/DataSourceForm'

const DataSourceEditPage: FC = () => {
  const router = useVueRouter()
  const id = router.currentRoute.value.params.id as string
  const [dataSource, setDataSource] = useState<DataSourceDetailsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [canFullIndex, setCanFullIndex] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isFormReady, setIsFormReady] = useState(false)
  const [modelChangeBlocked, setModelChangeBlocked] = useState(false)
  const formRef = useRef<DataSourceFormRef>(null)

  const { getIndexDetails } = useSnapshot(dataSourceStore) as typeof dataSourceStore

  const canFullReindex = (item: DataSourceDetailsResponse) => {
    if (!item.completed && !item.error) return false

    const type = item.index_type.startsWith(PLATFORM_INDEX_PREFIX)
      ? item.index_type.slice(PLATFORM_INDEX_PREFIX.length)
      : item.index_type
    if (MODEL_REINDEX_INDEX_TYPES.some((modelType) => getFullIndexType(modelType) === type)) {
      return canEdit(item)
    }

    if (isLLMRoutingIndex(item)) return true
    if (isConfluenceIndex(item)) return true
    if (isXWikiIndex(item)) return true
    if (isJiraIndex(item)) return true
    if (isXrayIndex(item)) return true
    if (isAzureDevOpsWikiIndex(item)) return true
    if (isSharePointIndex(item)) return true
    if (isProviderIndex(item)) return true

    return !isKBIndex(item)
  }

  useEffect(() => {
    const fetchDataSource = async () => {
      if (!id) return

      try {
        setLoading(true)
        const details = await getIndexDetails(id)
        setDataSource(details)
        setCanFullIndex(canFullReindex(details))
      } catch (error) {
        console.error('Error fetching data source:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchDataSource()
  }, [id, getIndexDetails])

  // Re-reads the status after a failed save. Updates only canFullIndex: it never touches
  // `loading` or `dataSource`, so the form keeps the user's typed values and OAuth token.
  const refreshDataSource = useCallback(async () => {
    try {
      const details = await getIndexDetails(id)
      setCanFullIndex(canFullReindex(details))
      return { isFetching: !!details.is_fetching }
    } catch (error) {
      console.error('Error refreshing data source:', error)
      return null
    }
  }, [id, getIndexDetails])

  const modelChangeMessage = useMemo(() => {
    if (canFullIndex) {
      return 'Model changes need a full reindex; use Save & Reindex.'
    }
    if (!dataSource) return 'Model changes need a full reindex.'

    if (!dataSource.completed && !dataSource.error) {
      const status = getDataSourceStatusInfo(dataSource).title.toLowerCase()
      return `Model changes need a full reindex, but not while ${status}.`
    }

    if (!canEdit(dataSource)) {
      return 'Model changes need a full reindex, but your account cannot start one.'
    }

    return 'Model changes need a full reindex, but it is unavailable here.'
  }, [canFullIndex, dataSource])

  const handleClose = () => {
    navigateBack(DATASOURCE_DETAILS, DATASOURCES)
  }

  const onSubmit = () => {
    if (formRef.current) {
      formRef.current.submit()
    }
  }

  const onSubmitReindex = () => {
    if (formRef.current) {
      formRef.current.submitReindex?.()
    }
  }

  const renderHeaderActions = useMemo(
    () => (
      <div className="flex flex-col items-end gap-2">
        <div className="flex gap-x-4">
          <Button variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={isSubmitting || !isFormReady || modelChangeBlocked}
            aria-describedby={modelChangeBlocked ? 'model-change-explanation' : undefined}
            onClick={onSubmit}
          >
            Save
          </Button>
          {canFullIndex && (
            <Button
              variant="primary"
              disabled={isSubmitting || !isFormReady}
              onClick={onSubmitReindex}
            >
              Save & Reindex
            </Button>
          )}
        </div>
        {modelChangeBlocked && (
          <output
            id="model-change-explanation"
            className="block max-w-xl text-left text-sm text-text-tertiary"
          >
            {modelChangeMessage}
          </output>
        )}
      </div>
    ),
    [
      canFullIndex,
      handleClose,
      isSubmitting,
      isFormReady,
      modelChangeBlocked,
      modelChangeMessage,
      onSubmit,
      onSubmitReindex,
    ]
  )

  return (
    <div className="flex h-full">
      <Sidebar
        title="Update DataSource"
        description="Update your data source and start re-indexing"
      >
        <></>
      </Sidebar>
      <PageLayout
        title="Update DataSource"
        onBack={handleClose}
        rightContent={renderHeaderActions}
        limitWidth={true}
      >
        {loading && (
          <div className="mx-auto">
            <Spinner className="mb-24" />
          </div>
        )}
        {!loading && !dataSource && id && <div className="m-auto">Data source not found</div>}
        {!loading && dataSource && id && (
          <DataSourceForm
            isEditing
            index={dataSource}
            onClose={handleClose}
            ref={formRef}
            onSubmittingChange={setIsSubmitting}
            onReadyChange={setIsFormReady}
            onSaveFailed={isSharePointIndex(dataSource) ? refreshDataSource : undefined}
            onModelChangeBlocked={setModelChangeBlocked}
          />
        )}
      </PageLayout>
    </div>
  )
}

export default DataSourceEditPage
