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

import { useState, useCallback, useMemo, FC } from 'react'
import { useSnapshot } from 'valtio'

import CopySvg from '@/assets/icons/copy.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import ExportSvg from '@/assets/icons/export.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import OpenSvg from '@/assets/icons/open.svg?react'
import ReindexSvg from '@/assets/icons/reindex.svg?react'
import ConfirmationModal from '@/components/ConfirmationModal'
import NavigationMore from '@/components/NavigationMore'
import { ButtonType } from '@/constants'
import { INDEX_TYPES, SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { useVueRouter } from '@/hooks/useVueRouter'
import { userStore } from '@/store'
import { dataSourceStore } from '@/store/dataSources'
import { DataSource } from '@/types/entity/dataSource'
import { dataSourceNameId } from '@/utils/ariaIds'
import { canDelete, canEdit } from '@/utils/entity'
import { copyToClipboard } from '@/utils/helpers'

import DataSourceDeleteModal from './DataSourceDeleteModal'
import SharePointReindexAuthPopup from './SharePointReindexAuthPopup'
import { canCloneDataSource, hasCreatableProject } from '../utils/canCloneDataSource'
import {
  canFullReindex,
  canIncrementalReindex,
  canResumeIndexing,
  canForceReindex,
  isSharePointMicrosoftAuth,
  performFullReindex,
  performIncrementalReindex,
  performResumeIndexing,
} from '../utils/dataSourceUtils'

interface Props {
  item: DataSource
}

const DataSourceActions: FC<Props> = ({ item }) => {
  const router = useVueRouter()
  const { user } = useSnapshot(userStore) as typeof userStore
  const {
    exportDatasource,
    resumeKBIndex,
    reindexProviderIndex,
    resumeApplicationIndex,
    updateKBIndex,
    reIndexKBIndex,
    updateApplicationIndex,
    reindexMarketplace,
  } = useSnapshot(dataSourceStore) as typeof dataSourceStore

  const [isDeleteVisible, setIsDeleteVisible] = useState(false)
  const [isReindexConfirmationVisible, setIsReindexConfirmationVisible] = useState(false)
  const [isResumeConfirmationVisible, setIsResumeConfirmationVisible] = useState(false)
  const [spOauthVisible, setSpOauthVisible] = useState(false)
  const [isCodeMieOAuthFlagOn, isCodeMieOAuthLoaded] = useFeatureFlag(
    'features:sharepointCodeMieOAuth'
  )
  // The CodeMie sign-in runs the PKCE flow, which the backend answers with 503 when it is off.
  const [isSharePointPkceAvailable] = useFeatureFlag(FEATURE_FLAGS.SHAREPOINT_PKCE)
  const isCodeMieOAuthEnabled = isCodeMieOAuthFlagOn && isSharePointPkceAvailable

  const handleSpOauthSuccess = useCallback(
    (accessToken: string) => {
      const customClientId =
        item.sharepoint?.auth_type === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
          ? item.sharepoint?.oauth_client_id || undefined
          : undefined
      const customTenantId =
        item.sharepoint?.auth_type === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
          ? item.sharepoint?.oauth_tenant_id || undefined
          : undefined
      updateKBIndex(
        INDEX_TYPES.SHAREPOINT,
        {
          name: item.repo_name,
          project_name: item.project_name,
          site_url: item.sharepoint?.site_url ?? '',
          auth_type:
            item.sharepoint?.auth_type ??
            (isCodeMieOAuthLoaded && isCodeMieOAuthEnabled
              ? SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE
              : SHAREPOINT_AUTH_TYPES.INTEGRATION),
          access_token: accessToken,
          oauth_client_id: customClientId,
          oauth_tenant_id: customTenantId,
        },
        true
      )
    },
    [item, updateKBIndex, isCodeMieOAuthEnabled, isCodeMieOAuthLoaded]
  )

  const canIncrementalReindexItem = useMemo(() => canIncrementalReindex(item), [item])
  const canFullReindexItem = useMemo(() => canFullReindex(item), [item])
  const canResumeIndexingItem = useMemo(
    () => canResumeIndexing(item, user!.isAdmin),
    [item, user!.isAdmin]
  )
  const canForceReindexItem = useMemo(() => canForceReindex(item), [item])

  const incrementalReindex = useCallback(() => {
    performIncrementalReindex(item, updateKBIndex, updateApplicationIndex)
  }, [item])

  const forceReindex = useCallback(() => {
    setIsReindexConfirmationVisible(true)
  }, [])

  const fullReindex = useCallback(() => {
    if (isSharePointMicrosoftAuth(item)) {
      setSpOauthVisible(true)
    } else {
      setIsReindexConfirmationVisible(true)
    }
  }, [item])

  const showResumeConfirmation = useCallback(() => {
    setIsResumeConfirmationVisible(true)
  }, [])

  const confirmFullReindex = useCallback(() => {
    setIsReindexConfirmationVisible(false)
    performFullReindex(
      item,
      reIndexKBIndex,
      updateKBIndex,
      updateApplicationIndex,
      reindexProviderIndex,
      reindexMarketplace
    )
  }, [item])

  const confirmResume = useCallback(() => {
    setIsResumeConfirmationVisible(false)
    performResumeIndexing(item, resumeApplicationIndex, resumeKBIndex)
  }, [item])

  const copyDatasourceId = useCallback((datasource) => {
    copyToClipboard(datasource.id, 'Datasource Id copied to clipboard')
  }, [])

  const exportDatasourceItem = useCallback((datasource) => {
    exportDatasource(datasource.id, datasource.repo_name || datasource.full_name)
  }, [])

  const menuActions = [
    {
      title: 'View Details',
      icon: <InfoSvg />,
      onClick: () => router.push({ name: 'data-source-details', params: { id: item.id } }),
    },
    {
      title: 'Edit',
      icon: <EditSvg />,
      hidden: !canEdit(item),
      onClick: () => router.push(`/data-sources/${item.id}/edit`),
    },
    {
      title: 'Clone',
      icon: <CopySvg />,
      hidden: !canCloneDataSource(item, { hasCreatableProject: hasCreatableProject(user) }),
      onClick: () => router.push(`/data-sources/${item.id}/clone`),
    },
    {
      title: 'Incremental Index',
      icon: <ReindexSvg />,
      hidden: !canIncrementalReindexItem,
      onClick: incrementalReindex,
    },
    {
      title: 'Full Reindex',
      icon: <ReindexSvg />,
      hidden: !canFullReindexItem,
      onClick: fullReindex,
    },
    {
      title: 'Resume Indexing',
      icon: <ReindexSvg />,
      hidden: !canResumeIndexingItem,
      onClick: showResumeConfirmation,
    },
    {
      title: 'Force Reindex',
      icon: <ReindexSvg />,
      hidden: !canForceReindexItem,
      onClick: forceReindex,
    },
    {
      title: 'Copy ID',
      icon: <CopySvg />,
      onClick: () => copyDatasourceId(item),
    },
    {
      title: 'Export',
      icon: <ExportSvg />,
      onClick: () => exportDatasourceItem(item),
    },
    {
      title: 'Delete',
      icon: <DeleteSvg />,
      hidden: !canDelete(item),
      onClick: () => setIsDeleteVisible(true),
    },
  ]

  if (item.aice_datasource_id && item.completed) {
    menuActions.push({
      title: 'Open in AICE',
      icon: <OpenSvg />,
      onClick: () => {
        router.push({
          name: 'application-iframe',
          params: { slug: 'aice' },
          query: { path: `/workspace/${item.aice_datasource_id}/code` },
        })
      },
    })
  }

  return (
    <div className="flex justify-end">
      <div data-onboarding="datasource-actions-menu">
        <NavigationMore
          hideOnClickInside
          items={menuActions}
          contextId={dataSourceNameId(item.id)}
        ></NavigationMore>
      </div>

      <DataSourceDeleteModal
        item={item}
        visible={isDeleteVisible}
        onHide={() => setIsDeleteVisible(false)}
      />

      <ConfirmationModal
        visible={isReindexConfirmationVisible}
        onCancel={() => setIsReindexConfirmationVisible(false)}
        header="Reindex Data Source?"
        message="Are you sure you want to reindex this data source?"
        confirmText="Confirm"
        onConfirm={confirmFullReindex}
        confirmButtonType={ButtonType.BASE}
      />

      <ConfirmationModal
        visible={isResumeConfirmationVisible}
        onCancel={() => setIsResumeConfirmationVisible(false)}
        header="Resume Data Source indexing?"
        message="Are you sure you want to resume indexing for this data source?"
        confirmText="Confirm"
        confirmButtonType={ButtonType.BASE}
        onConfirm={confirmResume}
      />

      <SharePointReindexAuthPopup
        item={item}
        readOnly={item.sharepoint?.read_only}
        visible={spOauthVisible}
        onHide={() => setSpOauthVisible(false)}
        onSuccess={handleSpOauthSuccess}
      />
    </div>
  )
}

export default DataSourceActions
