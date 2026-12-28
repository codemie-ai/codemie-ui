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

import {
  COHORTS_MANAGEMENT,
  COHORTS_MANAGEMENT_CREATE,
  COHORTS_MANAGEMENT_EDIT,
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
} from '@/constants/routes'

export const APP_TITLE = 'EPAM AI/Run CodeMie'

export const ROUTE_ID_TO_TITLE: Record<string, string> = {
  // Chats
  'new-chat': 'Chats',
  chats: 'Chats',
  'shared-chat': 'Shared Chat',

  // Assistants — list views
  assistants: 'Assistants',
  'assistants-project': 'Assistants',
  'assistants-marketplace': 'Assistants Marketplace',
  'assistants-templates': 'Assistant Templates',
  'assistants-favorites': 'Assistants',

  // Assistants — forms / detail
  'new-assistant': 'New Assistant',
  'new-remote-assistant': 'New Assistant',
  'new-assistant-from-template': 'New Assistant',
  assistant: 'Assistant',
  'assistant-template': 'Assistant Template',
  'clone-assistant': 'Clone Assistant',
  'edit-assistant': 'Edit Assistant',
  'edit-remote-assistant': 'Edit Assistant',
  'assistant-by-slug': 'Assistant',
  'edit-assistant-by-slug': 'Edit Assistant',
  'start-assistant-chat': 'Assistant Chat',

  // Skills
  skills: 'Skills',
  'skills-project': 'Skills',
  'skills-marketplace': 'Skills Marketplace',
  'skills-favorites': 'Skills',
  'new-skill': 'New Skill',
  'skill-details': 'Skill',
  'edit-skill': 'Edit Skill',

  // Integrations
  integrations: 'Integrations',
  'new-integration': 'New Integration',
  'new-user-integration': 'New Integration',
  'edit-user-integration': 'Edit Integration',
  'new-project-integration': 'New Integration',
  'edit-project-integration': 'Edit Integration',

  // Data Sources
  'data-sources': 'Data Sources',
  'data-source-details': 'Data Source',
  'edit-data-source': 'Edit Data Source',
  'create-data-source': 'New Data Source',
  'clone-data-source': 'Clone Data Source',

  // AI Katas
  katas: 'AI Katas',
  'new-kata': 'New Kata',
  'edit-kata': 'Edit Kata',
  'katas-in-progress': 'AI Katas',
  'katas-completed': 'AI Katas',
  'katas-leaderboard': 'AI Katas Leaderboard',
  'kata-detail': 'Kata',

  // Workflows
  workflows: 'Workflows',
  'workflows-all': 'Workflows',
  'workflows-my': 'Workflows',
  'workflows-templates': 'Workflow Templates',
  'workflows-favorites': 'Workflows',
  'workflows-marketplace': 'Workflows Marketplace',
  'new-workflow': 'New Workflow',
  'new-workflow-from-template': 'New Workflow',
  'clone-workflow': 'Clone Workflow',
  'edit-workflow': 'Edit Workflow',
  'view-workflow': 'Workflow',
  'workflow-execution': 'Workflow Execution',
  'view-workflow-template': 'Workflow Template',

  // Applications
  applications: 'Applications',
  'application-federation': 'Application',
  'application-iframe': 'Application',
  'hosted-applications': 'Applications',
  'hosted-applications-project': 'Applications',
  'hosted-applications-marketplace': 'Applications Marketplace',
  'hosted-applications-shared': 'Shared Applications',
  'hosted-applications-favorites': 'Favorite Applications',
  'hosted-applications-platform': 'Platform Apps',
  'hosted-applications-new': 'New Application',
  'hosted-application': 'Application Details',
  'hosted-application-manage': 'Application Details',
  'hosted-application-view': 'Application',
  'hosted-application-share': 'Open Shared Application',
  'hosted-application-edit': 'Edit Application',
  'hosted-application-preview': 'Application Preview',

  // Settings — general
  settings: 'Settings',
  'projects-management': 'Projects',
  'projects-management-detail': 'Project',
  'cost-centers-management': 'Cost Centers',
  'cost-centers-management-detail': 'Cost Center',
  [COHORTS_MANAGEMENT]: 'Cohorts',
  [COHORTS_MANAGEMENT_CREATE]: 'New cohort',
  [COHORTS_MANAGEMENT_EDIT]: 'Edit cohort',
  [COHORTS_MANAGEMENT_OVERVIEW]: 'Cohort',
  [COHORTS_MANAGEMENT_MEMBERS]: 'Cohort members',
  [COHORTS_MANAGEMENT_MODELS]: 'Cohort models',
  'activity-events': 'Activity Events',
  'budgets-management': 'Budgets',
  'administration-users': 'Users',

  // Settings — providers
  'providers-management': 'Providers',
  'providers-create': 'New Provider',
  'providers-view': 'Provider',
  'providers-edit': 'Edit Provider',

  // Settings — AWS
  'aws-assistant-settings': 'AWS Assistant Settings',
  'aws-assistant-settings-detail': 'AWS Assistant Settings',
  'aws-workflow-settings': 'AWS Workflow Settings',
  'aws-workflow-settings-detail': 'AWS Workflow Settings',
  'aws-data-source-settings': 'AWS Data Source Settings',
  'aws-data-source-settings-detail': 'AWS Data Source Settings',
  'aws-guardrail-settings': 'AWS Guardrail Settings',
  'aws-guardrail-settings-detail': 'AWS Guardrail Settings',
  'aws-agentcore-runtimes-settings': 'AWS AgentCore Runtimes',
  'aws-agentcore-runtimes-settings-detail': 'AWS AgentCore Runtimes',
  'aws-agentcore-runtimes-settings-runtime': 'AWS AgentCore Runtime',

  // Analytics
  analytics: 'Analytics',
  'analytics-new-dashboard': 'New Dashboard',
  'analytics-edit-dashboard': 'Edit Dashboard',

  // Favorites
  favorites: 'Favorites',
  'favorites-assistants': 'Favorites',
  'favorites-workflows': 'Favorites',
  'favorites-skills': 'Favorites',

  // Other
  'release-notes': 'Release Notes',
  help: 'Help',
  'terms-and-conditions': 'Terms and Conditions',
}
