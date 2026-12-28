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

export const CHATS = 'chats'

export const NEW_ASSISTANT = 'new-assistant'
export const NEW_REMOTE_ASSISTANT = 'new-remote-assistant'
export const NEW_CODEMINION = 'new-codeminion'
export const ASSISTANTS_DEFAULT = 'assistants'
export const ASSISTANTS_PROJECT = 'assistants-project'
export const ASSISTANTS_TEMPLATES = 'assistants-templates'
export const ASSISTANTS_MARKETPLACE = 'assistants-marketplace'
export const ASSISTANTS_FAVORITES = 'assistants-favorites'
export const ASSISTANT_DETAILS = 'assistant'
export const ASSISTANT_TEMPLATE_DETAILS = 'assistant-template'
// Human-readable URL routes: /assistants/{project}/{slug}[/edit]
export const ASSISTANT_BY_SLUG = 'assistant-by-slug'
export const EDIT_ASSISTANT_BY_SLUG = 'edit-assistant-by-slug'

export const NEW_WORKFLOW = 'new-workflow'
export const NEW_WORKFLOW_FROM_TEMPLATE = 'new-workflow-from-template'
export const CLONE_WORKFLOW = 'clone-workflow'
export const VIEW_WORKFLOW = 'view-workflow'
export const EDIT_WORKFLOW = 'edit-workflow'
export const VIEW_WORKFLOW_TEMPLATE = 'view-workflow-template'
export const WOKRFLOW_EXECUTIONS = 'workflow-execution'
export const WORKFLOWS_ALL = 'workflows-all'
export const WORKFLOWS_MY = 'workflows-my'
export const WORKFLOWS_TEMPLATES = 'workflows-templates'
export const WORKFLOWS_MARKETPLACE = 'workflows-marketplace'

// Legacy Applications list route: redirects to the canonical `/apps` catalog.
export const APPLICATIONS = 'applications'
export const APPLICATION = 'application'
// Platform (federated / iframe) applications keep their `/applications/...` URLs.
export const APPLICATION_FEDERATION = 'application-federation'
export const APPLICATION_IFRAME = 'application-iframe'
// Applications area under `/apps` (hosted catalog, collections and hosted apps).
export const HOSTED_APPLICATIONS = 'hosted-applications'
export const HOSTED_APPLICATIONS_SHARED = 'hosted-applications-shared'
export const HOSTED_APPLICATIONS_PROJECT = 'hosted-applications-project'
export const HOSTED_APPLICATIONS_MARKETPLACE = 'hosted-applications-marketplace'
export const HOSTED_APPLICATIONS_PLATFORM = 'hosted-applications-platform'
export const HOSTED_APPLICATIONS_FAVORITES = 'hosted-applications-favorites'
export const HOSTED_APPLICATIONS_NEW = 'hosted-applications-new'
export const HOSTED_APPLICATION = 'hosted-application'
export const HOSTED_APPLICATION_VIEW = 'hosted-application-view'
export const HOSTED_APPLICATION_SHARE = 'hosted-application-share'
// The former details path `/apps/:id/manage`; it redirects to `/apps/:id`.
export const HOSTED_APPLICATION_MANAGE = 'hosted-application-manage'
export const HOSTED_APPLICATION_EDIT = 'hosted-application-edit'
export const HOSTED_APPLICATION_PREVIEW = 'hosted-application-preview'
export const INTEGRATIONS = 'integrations'
export const NEW_INTEGRATION = 'new-integration'

export const SCHEDULERS = 'schedulers'

export const DATASOURCES = 'data-sources'
export const DATASOURCE_DETAILS = 'data-source-details'
export const CLONE_DATA_SOURCE = 'clone-data-source'

export const ANALYTICS = 'analytics'
export const ANALYTICS_NEW_DASHBOARD = 'analytics-new-dashboard'
export const ANALYTICS_EDIT_DASHBOARD = 'analytics-edit-dashboard'

export const FAVORITES = 'favorites'
export const FAVORITES_ASSISTANTS = 'favorites-assistants'
export const FAVORITES_WORKFLOWS = 'favorites-workflows'
export const FAVORITES_SKILLS = 'favorites-skills'

export const SKILLS_ALL = 'skills'
export const SKILLS_PROJECT = 'skills-project'
export const SKILLS_MARKETPLACE = 'skills-marketplace'
export const NEW_SKILL = 'new-skill'
export const SKILL_DETAILS = 'skill-details'
export const EDIT_SKILL = 'edit-skill'

export const PROJECTS_MANAGEMENT = 'projects-management'
export const PROJECTS_MANAGEMENT_DETAIL = 'projects-management-detail'
export const PROJECTS_MANAGEMENT_OVERVIEW = 'projects-management-overview'
export const PROJECTS_MANAGEMENT_MEMBERS = 'projects-management-members'
export const PROJECTS_MANAGEMENT_MODELS = 'projects-management-models'
export const PROJECTS_MANAGEMENT_BUDGETS = 'projects-management-budgets'
export const PROJECTS_MANAGEMENT_INTEGRATIONS = 'projects-management-integrations'
export const PROJECTS_MANAGEMENT_AUDIT = 'projects-management-audit'
export const ADMINISTRATION_USERS = 'administration-users'
export const COST_CENTERS_MANAGEMENT_DETAIL = 'cost-centers-management-detail'
export const COHORTS_PATH = '/settings/administration/cohorts'
export const COHORTS_MANAGEMENT = 'cohorts-management'
export const COHORTS_MANAGEMENT_CREATE = 'cohorts-management-create'
export const COHORTS_MANAGEMENT_EDIT = 'cohorts-management-edit'
export const COHORTS_MANAGEMENT_OVERVIEW = 'cohorts-management-overview'
export const COHORTS_MANAGEMENT_MEMBERS = 'cohorts-management-members'
export const COHORTS_MANAGEMENT_MODELS = 'cohorts-management-models'

export const MARKETPLACE_MANAGEMENT_PATH = '/settings/administration/marketplace-management'
export const CODEMINIONS_ADMIN_PATH = '/settings/administration/codeminions'

export const SETTINGS_AWS_AGENTCORE_RUNTIMES = 'aws-agentcore-runtimes-settings'
export const SETTINGS_AWS_AGENTCORE_RUNTIMES_LIST = 'aws-agentcore-runtimes-settings-detail'
export const SETTINGS_AWS_AGENTCORE_RUNTIMES_RUNTIME = 'aws-agentcore-runtimes-settings-runtime'

export const SETTINGS_AWS_AGENTCORE_RUNTIMES_PATH = '/settings/aws/agentcore-runtimes'
export const SETTINGS_AWS_AGENTCORE_RUNTIMES_LIST_PATH =
  '/settings/aws/agentcore-runtimes/:settingId'
export const SETTINGS_AWS_AGENTCORE_RUNTIMES_RUNTIME_PATH =
  '/settings/aws/agentcore-runtimes/:settingId/:runtimeId'
