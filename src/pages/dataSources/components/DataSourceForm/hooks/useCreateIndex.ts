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

import { useState } from 'react'
import { UseFormSetError } from 'react-hook-form'

import {
  DEFAULT_XWIKI_WIKI,
  INDEX_TYPE_CODE,
  INDEX_TYPES,
  IndexType,
  SHAREPOINT_AUTH_TYPES,
} from '@/constants/dataSources'
import { MASKED_VALUE } from '@/constants/settings'
import { PROVIDER_FIELD_TYPES } from '@/pages/dataSources/constants'
import { dataSourceStore } from '@/store/dataSources'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'

import { FormValues } from './useEditPopupForm'
import { FULL_REINDEX } from '../DataSourceForm'
import { isSharePointReadOnlyChanged } from '../utils/sharepointRecovery'

interface UseIndexCreationProps {
  setError?: UseFormSetError<FormValues>
  onClose?: () => void
  setIsSubmitting: (isSubmitting: boolean) => void
  index?: DataSourceDetailsResponse | null
  /** Called when the save API answers with an error, instead of closing the form. */
  onSaveFailed?: () => void | Promise<void>
}

interface IndexEditContext {
  isEditMode: boolean
  isReindex: boolean
  hasProjectChanged: boolean
}

const getJiraCustomFields = (values: FormValues): string[] =>
  (values.jiraCustomFields ?? []).map((field) => field?.trim() ?? '').filter(Boolean)

const getIndexEditContext = (
  index: DataSourceDetailsResponse | null | undefined,
  values: FormValues
): IndexEditContext => {
  const isEditMode = !!index
  const isReindex = values.reindexOnEdit === FULL_REINDEX
  const hasProjectChanged = isEditMode && values.projectName !== index?.project_name

  return { isEditMode, isReindex, hasProjectChanged }
}

const hasSourceChanged = (values: FormValues, index: DataSourceDetailsResponse): boolean =>
  values.repoLink !== (index.link ?? '') ||
  values.branch !== (index.branch ?? '') ||
  (values.filesFilter || '') !== (index.files_filter || '') ||
  (values.setting_id ?? '') !== (index.setting_id ?? '')

const getBaseRequestFields = (
  values: FormValues,
  index: DataSourceDetailsResponse | null | undefined,
  hasProjectChanged: boolean
) => ({
  name: values.name,
  description: values.description,
  project_name: hasProjectChanged && index ? index.project_name : values.projectName,
  project_space_visible: values.projectSpaceVisible,
  embedding_model: values.embeddingsModel,
  guardrail_assignments: values.guardrail_assignments,
  cron_expression: values.cronExpression,
  timezone: values.timezone || undefined,
  ...(hasProjectChanged && { new_project_name: values.projectName }),
})

export const useIndexCreation = ({
  setError,
  onClose,
  setIsSubmitting,
  index,
  onSaveFailed,
}: UseIndexCreationProps) => {
  const [healthCheckResult, setHealthCheckResult] = useState<Record<string, any>>({})

  const createIndex = async (data: FormValues) => {
    try {
      setIsSubmitting(true)

      const healthCheckOptions =
        {
          [INDEX_TYPES.JIRA]: { jql: data.jql, customFields: getJiraCustomFields(data) },
          [INDEX_TYPES.XRAY]: { jql: data.jql },
          [INDEX_TYPES.CONFLUENCE]: { cql: data.cql },
          [INDEX_TYPES.XWIKI]: { space: data.xwikiSpace, wiki: data.xwikiWiki || undefined },
          [INDEX_TYPES.AZURE_DEVOPS_WIKI]: { wikiQuery: data.wikiQuery, wikiName: data.wikiName },
          [INDEX_TYPES.AZURE_DEVOPS_WORK_ITEM]: { wiqlQuery: data.wiqlQuery },
          [INDEX_TYPES.SVN]: { svn_repo_url: data.repoLink, svn_branch: data.branch },
          [INDEX_TYPES.GIT]: { git_url: data.repoLink },
          [INDEX_TYPES.GIT_FAQ]: { git_url: data.repoLink },
        }[data.indexType] ?? {}

      const response = await dataSourceStore.healthCheckDatasource(
        data.projectName,
        Object.values(INDEX_TYPES).includes(data.indexType as IndexType)
          ? data.indexType
          : 'provider',
        data.setting_id!,
        healthCheckOptions
      )

      setHealthCheckResult(response)

      if (response.implemented) {
        if (response.error?.field_error && setError) {
          setError(response.error.field_error, { message: ' ' })
        }
        if (!response.error) {
          await confirmIndex(data)
        }
      } else {
        await confirmIndex(data)
      }
      setIsSubmitting(false)
    } catch (error) {
      setIsSubmitting(false)
    }
  }
  const confirmIndex = async (values: FormValues) => {
    try {
      const response = await (async () => {
        switch (values.indexType) {
          case INDEX_TYPES.GIT:
            return createOrUpdateGitIndex(values)
          case INDEX_TYPES.FILE:
            return createOrUpdateFilesIndex(values)
          case INDEX_TYPES.GOOGLE:
            return createOrUpdateGoogleIndex(values)
          case INDEX_TYPES.GIT_FAQ:
            return createOrUpdateGitFaqIndex(values)
          case INDEX_TYPES.CONFLUENCE:
            return createOrUpdateConfluenceIndex(values)
          case INDEX_TYPES.XWIKI:
            return createOrUpdateXWikiIndex(values)
          case INDEX_TYPES.JIRA:
            return createOrUpdateJiraIndex(values)
          case INDEX_TYPES.XRAY:
            return createOrUpdateXrayIndex(values)
          case INDEX_TYPES.AZURE_DEVOPS_WIKI:
            return createOrUpdateAzureDevOpsWikiIndex(values)
          case INDEX_TYPES.AZURE_DEVOPS_WORK_ITEM:
            return createOrUpdateAzureDevOpsWorkItemIndex(values)
          case INDEX_TYPES.SHAREPOINT:
            return createOrUpdateSharePointIndex(values)
          case INDEX_TYPES.SVN:
            return createOrUpdateSvnIndex(values)
          default:
            return createOrUpdateProviderIndex(values.indexMetadata, values)
        }
      })()
      if (response?.modelReindexRequired) {
        setError?.('embeddingsModel', {
          message: 'Use Save & Reindex to change the embedding model.',
        })
      } else if (response?.error) {
        await onSaveFailed?.()
      } else {
        onClose?.()
      }
    } catch (error) {
      setIsSubmitting(false)
    }
  }

  const updateModelKBIndex = (
    indexType: string,
    request: Record<string, unknown>,
    fullReindex: boolean,
    values: FormValues
  ) => {
    if (!fullReindex && !index?.embeddings_model && values.embeddingsModel) {
      return dataSourceStore.updateKBIndex(indexType, request, fullReindex, false, true)
    }
    return dataSourceStore.updateKBIndex(indexType, request, fullReindex)
  }

  const createOrUpdateGitIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      branch: values.branch,
      description: values.description,
      filesFilter: values.filesFilter,
      embeddingsModel: values.embeddingsModel,
      indexType: values.repoIndexType,
      link: values.repoLink,
      name: values.name.toLowerCase(),
      projectSpaceVisible: values.projectSpaceVisible,
      reindexOnEdit: values.reindexOnEdit,
      prompt: values.enableCustomPrompts ? values.promptTemplate : undefined,
      summarizationModel: values.summarizationModel,
      docsGeneration: values.docsGeneration,
      setting_id: values.setting_id,
      guardrail_assignments: values.guardrail_assignments,
      cron_expression: values.cronExpression,
      timezone: values.timezone || undefined,
      ...(hasProjectChanged && { new_project_name: values.projectName }),
    }

    if (isEditMode && index) {
      const projectName = hasProjectChanged ? index.project_name : values.projectName
      return dataSourceStore.updateApplicationIndex(
        projectName,
        request.name,
        isReindex,
        {
          ...request,
          // Cleared-but-previously-set integration goes out as '' — undefined would be
          // dropped from the payload and the backend would keep the old integration.
          setting_id: values.setting_id || (index.setting_id ? '' : request.setting_id),
        },
        !values.reindexOnEdit
      )
    }

    return dataSourceStore.createApplicationGitIndex(values.projectName, request)
  }

  const createOrUpdateGitFaqIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    if (isEditMode && index) {
      // Source fields are only accepted by the backend together with full_reindex=true;
      // a metadata-only edit must not carry them (422 otherwise).
      const withReindex = isReindex || hasSourceChanged(values, index)
      const request = {
        ...getBaseRequestFields(values, index, hasProjectChanged),
        ...(withReindex && {
          link: values.repoLink!,
          branch: values.branch!,
          files_filter: values.filesFilter || undefined,
          // An explicitly cleared integration must reach the backend as '' so it can
          // distinguish "remove integration" from "field not sent" (undefined would
          // be dropped from the JSON and silently keep the old integration).
          setting_id: values.setting_id || (index.setting_id ? '' : undefined),
        }),
        cron_expression: values.cronExpression ?? undefined,
      }
      return updateModelKBIndex(INDEX_TYPES.GIT_FAQ, request, withReindex, values)
    }

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      link: values.repoLink!,
      branch: values.branch!,
      files_filter: values.filesFilter || undefined,
      embedding_model: values.embeddingsModel || undefined,
      setting_id: values.setting_id || undefined,
      cron_expression: values.cronExpression ?? undefined,
    }
    return dataSourceStore.createKBIndexGitFaq({ ...request, name: request.name.toLowerCase() })
  }

  const createOrUpdateFilesIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    if (isEditMode) {
      return dataSourceStore.updateKBIndexFiles({
        name: index!.repo_name,
        project_name: hasProjectChanged ? index!.project_name : values.projectName,
        project_space_visible: values.projectSpaceVisible,
        description: values.description,
        uploadedFiles: values.uploadedFiles as string[],
        files: values.files as File[],
        fullReindex: isReindex,
        csv_separator: values.csvSeparator,
        csv_start_row: values.csvStartRow,
        csv_rows_per_document: values.csvRowsPerDocument,
        embedding_model: values.embeddingsModel ?? undefined,
        guardrail_assignments: values.guardrail_assignments,
        new_project_name: hasProjectChanged ? values.projectName : undefined,
        cron_expression: undefined,
      })
    }

    return dataSourceStore.createKBIndexFiles(
      values.name,
      values.projectName,
      values.projectSpaceVisible,
      values.description,
      values.files as File[],
      values.csvSeparator,
      values.csvStartRow,
      values.csvRowsPerDocument,
      values.embeddingsModel ?? undefined,
      values.guardrail_assignments
    )
  }

  const createOrUpdateGoogleIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      googleDoc: values.googleDoc,
      setting_id: values.setting_id || undefined,
    }

    if (isEditMode) {
      return updateModelKBIndex(INDEX_TYPES.GOOGLE, request, isReindex, values)
    }

    return dataSourceStore.createKBIndexGoogleDoc(
      request.name,
      request.project_name,
      request.project_space_visible,
      request.description,
      request.googleDoc as string,
      request.embedding_model as string | undefined,
      request.guardrail_assignments,
      request.cron_expression ?? undefined,
      request.setting_id,
      request.timezone
    )
  }

  const createOrUpdateConfluenceIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      cql: values.cql,
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      return dataSourceStore.updateKBIndex(INDEX_TYPES.CONFLUENCE, request, isReindex)
    }

    return dataSourceStore.createKBIndexConfluence(request)
  }

  const createOrUpdateXWikiIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      space: values.xwikiSpace,
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      // On update an omitted wiki means "keep the stored value", so clearing the
      // field has to send the default explicitly to actually reset it.
      return updateModelKBIndex(
        INDEX_TYPES.XWIKI,
        { ...request, wiki: values.xwikiWiki || DEFAULT_XWIKI_WIKI },
        isReindex,
        values
      )
    }

    // On create an empty wiki must be omitted, not sent as '': the API requires
    // minLength 1 when the key is present, and defaults it to 'xwiki'.
    return dataSourceStore.createKBIndexXWiki({
      ...request,
      wiki: values.xwikiWiki || undefined,
    })
  }

  const createOrUpdateJiraIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      jql: values.jql,
      // Always sent: an empty array clears previously configured custom fields on edit
      custom_fields: getJiraCustomFields(values),
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      return updateModelKBIndex(INDEX_TYPES.JIRA, request, isReindex, values)
    }

    return dataSourceStore.createKBIndexJIRA(
      request.name,
      request.project_name,
      request.project_space_visible,
      request.description,
      request.jql!,
      request.setting_id as string,
      request.embedding_model as string | undefined,
      request.guardrail_assignments,
      request.cron_expression ?? undefined,
      request.timezone,
      request.custom_fields
    )
  }

  const createOrUpdateXrayIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      jql: values.jql,
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      return updateModelKBIndex(INDEX_TYPES.XRAY, request, isReindex, values)
    }

    return dataSourceStore.createKBIndexXray(
      request.name,
      request.project_name,
      request.project_space_visible,
      request.description,
      request.jql!,
      request.setting_id as string,
      request.embedding_model as string | undefined,
      request.guardrail_assignments,
      request.cron_expression ?? undefined,
      request.timezone
    )
  }

  const createOrUpdateAzureDevOpsWikiIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      wiki_query: values.wikiQuery,
      wiki_name: values.wikiName,
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      return updateModelKBIndex(INDEX_TYPES.AZURE_DEVOPS_WIKI, request, isReindex, values)
    }

    return dataSourceStore.createKBIndexAzureDevOpsWiki(
      request.name,
      request.project_name,
      request.project_space_visible,
      request.description,
      request.wiki_query!,
      request.wiki_name,
      request.setting_id as string,
      request.embedding_model as string | undefined,
      request.guardrail_assignments,
      request.cron_expression ?? undefined,
      request.timezone
    )
  }

  const createOrUpdateAzureDevOpsWorkItemIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      wiql_query: values.wiqlQuery,
      setting_id: values.setting_id,
    }

    if (isEditMode) {
      return updateModelKBIndex(INDEX_TYPES.AZURE_DEVOPS_WORK_ITEM, request, isReindex, values)
    }

    return dataSourceStore.createKBIndexAzureDevOpsWorkItem(
      request.name,
      request.project_name,
      request.project_space_visible,
      request.description,
      request.wiql_query ?? '',
      request.setting_id as string,
      request.embedding_model as string | undefined,
      request.guardrail_assignments,
      request.cron_expression ?? undefined,
      request.timezone
    )
  }

  // An edit leaves the mode out unless the user changed it, so saving something else cannot
  // overwrite a mode another owner set in the meantime.
  const getSharePointReadOnlyField = (values: FormValues, isEditMode: boolean) =>
    isEditMode && !isSharePointReadOnlyChanged(values)
      ? undefined
      : values.sharepointReadOnly ?? undefined

  const createOrUpdateSharePointIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)
    const authType = values.sharepointAuthType ?? SHAREPOINT_AUTH_TYPES.INTEGRATION
    const isMicrosoftAuth =
      authType === SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE ||
      authType === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM

    const request = {
      ...getBaseRequestFields(values, index, hasProjectChanged),
      site_url: values.siteUrl,
      include_pages: values.includePages ?? true,
      include_documents: values.includeDocuments ?? true,
      include_lists: values.includeLists ?? true,
      files_filter: values.sharepointFilesFilter ?? '',
      read_only: getSharePointReadOnlyField(values, isEditMode),
      auth_type: authType,
      ...(isMicrosoftAuth
        ? {
            access_token: values.sharepointAccessToken ?? '',
            oauth_client_id:
              authType === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
                ? values.sharepointCustomClientId ?? undefined
                : undefined,
            oauth_tenant_id:
              authType === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
                ? values.sharepointTenantId ?? undefined
                : undefined,
          }
        : { setting_id: values.setting_id }),
    }

    if (isEditMode) {
      return dataSourceStore.updateKBIndex(INDEX_TYPES.SHAREPOINT, request, isReindex)
    }

    return dataSourceStore.createKBIndexSharePoint({
      name: request.name,
      project_name: request.project_name,
      project_space_visible: request.project_space_visible,
      description: request.description,
      site_url: request.site_url!,
      setting_id: isMicrosoftAuth ? '' : values.setting_id ?? '',
      embedding_model: request.embedding_model as string | undefined,
      guardrail_assignments: request.guardrail_assignments,
      cron_expression: request.cron_expression ?? undefined,
      timezone: request.timezone,
      include_pages: request.include_pages,
      include_documents: request.include_documents,
      include_lists: request.include_lists,
      files_filter: request.files_filter,
      read_only: request.read_only,
      auth_type: authType,
      access_token: isMicrosoftAuth ? values.sharepointAccessToken ?? '' : undefined,
      oauth_client_id:
        authType === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
          ? values.sharepointCustomClientId ?? undefined
          : undefined,
      oauth_tenant_id:
        authType === SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM
          ? values.sharepointTenantId ?? undefined
          : undefined,
    })
  }

  const createOrUpdateSvnIndex = async (values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const request = {
      branch: values.branch,
      description: values.description,
      filesFilter: values.filesFilter,
      embeddingsModel: values.embeddingsModel,
      indexType: INDEX_TYPE_CODE,
      link: values.repoLink,
      name: values.name.toLowerCase(),
      projectSpaceVisible: values.projectSpaceVisible,
      setting_id: values.setting_id,
      guardrail_assignments: values.guardrail_assignments,
      cron_expression: values.cronExpression,
      timezone: values.timezone || undefined,
      ...(hasProjectChanged && { new_project_name: values.projectName }),
    }

    if (isEditMode && index) {
      const projectName = hasProjectChanged ? index.project_name : values.projectName
      return dataSourceStore.updateApplicationSvnIndex(
        projectName,
        request.name,
        isReindex,
        request,
        !values.reindexOnEdit
      )
    }

    return dataSourceStore.createApplicationSvnIndex(values.projectName, request)
  }

  const createOrUpdateProviderIndex = async (indexMetadata: any, values: FormValues) => {
    const { isEditMode, isReindex, hasProjectChanged } = getIndexEditContext(index, values)

    const payload = getBaseRequestFields(values, index, hasProjectChanged)

    const providerParams = [
      ...(indexMetadata?.base_schema?.parameters ?? []),
      ...(indexMetadata?.create_schema?.parameters ?? []),
    ]

    for (const param of providerParams) {
      const value = values[param.name]
      // In edit mode, skip secret fields the user didn't change (still masked) so we
      // don't overwrite the stored secret with the mask placeholder.
      if (
        isEditMode &&
        param.parameter_type === PROVIDER_FIELD_TYPES.SECRET &&
        value === MASKED_VALUE
      ) {
        continue
      }
      payload[param.name] = value
    }

    if (isEditMode && index) {
      if (isReindex) return dataSourceStore.reindexProviderIndex(index.id, payload)
      return dataSourceStore.updateProviderIndex(index.id, payload)
    }

    return dataSourceStore.createProviderIndex(
      indexMetadata.toolkit_id,
      indexMetadata.provider_name,
      payload
    )
  }

  return { createIndex, healthCheckResult }
}
