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

import { SCHEDULE_PRESETS, SharePointAuthType } from '@/constants/dataSources'
import { PROVIDER_FIELD_TYPES } from '@/pages/dataSources/constants'
import type { CreatedBy, PaginatedResponse } from '@/types/common'

import { EntityGuardrailAssignment } from './guardrail'

export enum OAuthStatus {
  IDLE = 'idle',
  WAITING = 'waiting',
  SUCCESS = 'success',
  ERROR = 'error',
}

export enum OAuthProvider {
  GOOGLE = 'Google',
  MICROSOFT = 'Microsoft',
  GITLAB = 'GitLab',
  JIRA = 'Jira',
  CONFLUENCE = 'Confluence',
}

export interface OAuthInitiateResponse {
  auth_url: string
  state: string
}

export interface OAuthStatusResponse {
  status: 'pending' | 'success' | 'error'
  message?: string
}

export interface GoogleOAuthStatusResponse extends OAuthStatusResponse {
  email?: string
}

export interface SharePointOAuthStatusResponse extends OAuthStatusResponse {
  access_token?: string
  username?: string
}

export interface GitLabOAuthStatusResponse extends OAuthStatusResponse {
  instance_url?: string
  username?: string
  email?: string
}

export interface GitLabOAuthInitiateResponse extends OAuthInitiateResponse {
  instance_url?: string
}

/** Response of `connect` for an existing shared integration — carries the setting it targets. */
export interface GitLabOAuthConnectResponse extends GitLabOAuthInitiateResponse {
  setting_id: string
}

/** The calling user's own connection state for a shared GitLab integration. */
export interface GitLabConnectionStatusResponse {
  status: 'connected' | 'not_connected'
  username: string
}

/** App credentials the admin enters in the Jira OAuth integration form. */
export interface JiraOAuthInitiatePayload {
  client_id?: string
  client_secret?: string
}

export type JiraOAuthInitiateResponse = OAuthInitiateResponse

export interface JiraOAuthConnectResponse extends OAuthInitiateResponse {
  setting_id: string
}

export interface JiraOAuthStatusResponse extends OAuthStatusResponse {
  username?: string
  email?: string
}

/** The calling user's own connection state for a shared Jira integration. */
export interface JiraConnectionStatusResponse {
  status: 'connected' | 'not_connected'
  username: string
}

/** App credentials the admin enters in the Confluence OAuth integration form. */
export interface ConfluenceOAuthInitiatePayload {
  client_id?: string
  client_secret?: string
}

export type ConfluenceOAuthInitiateResponse = OAuthInitiateResponse

export interface ConfluenceOAuthConnectResponse extends OAuthInitiateResponse {
  setting_id: string
}

export interface ConfluenceOAuthStatusResponse extends OAuthStatusResponse {
  username?: string
  email?: string
}

/** The calling user's own connection state for a shared Confluence integration. */
export interface ConfluenceConnectionStatusResponse {
  status: 'connected' | 'not_connected'
  username: string
}

/** App credentials the admin enters in the integration form, forwarded to `initiate`. */
export interface GitLabOAuthInitiatePayload {
  client_id?: string
  client_secret?: string
  instance_url?: string
}

export type SharePointOAuthInitiateResponse = OAuthInitiateResponse

export interface DeviceCodeState {
  userCode: string
  verificationUri: string
  deviceCode: string
  interval: number
  message: string
}

export interface SharePointDeviceCodeInitiateResponse {
  user_code: string
  verification_uri: string
  device_code: string
  interval?: number
  message?: string
}

export interface SharePointDeviceCodePollResponse {
  status: 'pending' | 'success' | 'error'
  access_token?: string
  username?: string
  message?: string
  slow_down?: boolean
}

// A Jira field available for custom-field indexing (GET v1/index/jira/fields)
export interface JiraFieldOption {
  id: string
  name: string
  custom: boolean
  type?: string | null
}

// Schedule types
export type SchedulePreset = (typeof SCHEDULE_PRESETS)[keyof typeof SCHEDULE_PRESETS]

export interface SchedulePresetOption {
  value: SchedulePreset
  label: string
}

export interface CronExample {
  expression: string
  description: string
}

export interface DataSource {
  id: string
  project_name: string
  repo_name: string
  index_type: string
  created_by: CreatedBy
  project_space_visible: boolean
  link: string | null
  date: string
  update_date: string
  text: string
  full_name: string
  current_state: number
  complete_state: number
  current__chunks_state: number
  error: boolean
  completed: boolean
  is_fetching: boolean
  is_queued: boolean
  user_abilities: Array<string>
  jira: {
    jql: string
    custom_fields?: string[]
  } | null
  xray: {
    jql: string
  }
  aice_datasource_id?: string
  azure_devops_wiki?: {
    wiki_query?: string
    wiki_name?: string
  }
  azure_devops_work_item?: {
    wiql_query?: string
  }
  xwiki?: {
    space: string
    wiki?: string
  }
  sharepoint?: {
    site_url: string
    include_pages?: boolean
    include_documents?: boolean
    include_lists?: boolean
    files_filter?: string
    auth_type?: SharePointAuthType
    oauth_client_id?: string
    oauth_tenant_id?: string
    read_only?: boolean
  }
  read_only?: boolean | null
  read_only_enforced?: boolean
  cron_expression?: string | null
  timezone?: string | null
  vcs_type?: string
}

export interface DataSourceDetailsResponse {
  id: string
  name: string
  date: string
  update_date: string
  project_name: string
  description: string
  repo_name: string
  index_type: string
  prompt: any
  embeddings_model: string
  summarization_model: string
  current_state: number
  complete_state: number
  current__chunks_state: number
  processed_files: Array<any>
  uploaded_files: string[]
  error: boolean
  completed: boolean
  text: string
  full_name: string
  created_by: CreatedBy
  updated_by?: CreatedBy
  project_space_visible: boolean
  docs_generation: boolean
  branch: string
  link: string
  files_filter: string
  google_doc_link: string
  user_abilities: Array<string>
  confluence: any
  jira: {
    jql: string
    custom_fields?: string[]
  } | null
  xray: any
  azure_devops_wiki: any
  azure_devops_work_item: any
  xwiki?: {
    space: string
    wiki?: string
  }
  sharepoint?: {
    site_url: string
    include_pages?: boolean
    include_documents?: boolean
    include_lists?: boolean
    files_filter?: string
    auth_type?: SharePointAuthType
    oauth_client_id?: string
    oauth_tenant_id?: string
    read_only?: boolean
  }
  is_fetching: boolean
  is_queued: boolean
  setting_id: string
  tokens_usage: {
    input_tokens: number
    output_tokens: number
    money_spent: number
    // Mutually exclusive: pending -> a final cost is coming; unavailable -> none will arrive
    // for this record, and money_spent is only the settled subtotal.
    money_spent_pending?: boolean
    money_spent_unavailable?: boolean
  }
  processing_info: { unique_extensions: Array<string> } & Record<string, unknown>
  provider_fields: any
  guardrail_assignments: EntityGuardrailAssignment[]
  read_only?: boolean | null
  read_only_enforced?: boolean
  cron_expression?: string | null
  timezone?: string | null
  vcs_type?: string
  last_reindex_triggered_at?: string | null
}

export type DatasetResponse = PaginatedResponse<DataSource>

export interface DataProviderField {
  name: string
  description: string
  required: boolean
  parameter_type: (typeof PROVIDER_FIELD_TYPES)[keyof typeof PROVIDER_FIELD_TYPES]
  enum: string[] | null
  multiselect_options: { label: string; value: string }[]
  title?: string | null
  example?: string | null
  default_value?: string | null
}

export interface DataProviderSchema {
  description: string
  parameters: DataProviderField[]
}

export interface DataProvider {
  id: string
  provider_name: string
  name: string
  base_schema: DataProviderSchema
  create_schema: DataProviderSchema
}
