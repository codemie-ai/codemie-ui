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

/**
 * Feature flag constants used across the application
 */
export const FEATURE_FLAGS = {
  ENTERPRISE_EDITION: 'features:enterpriseEdition',
  BUDGET_MANAGEMENT: 'features:budgetManagement',
  FAVORITES: 'features:favorites',
  PINNED_ASSISTANTS: 'features:pinnedAssistants',
  FAVORITES_PAGE: 'features:favoritesPage',
  MCP_CONNECT: 'mcpConnect',
  SHOW_ALL_PROJECTS: 'features:showAllProjects',
  REQUEST_HEDGING: 'features:requestHedging',
  HEADROOM: 'features:headroom',
  TEAMS_BOT_INTEGRATION: 'features:teamsBotIntegration',
  CODEMINIONS: 'features:codeminions',
  WORKFLOW_AI: 'features:workflowAI',
  CHAT_CONTEXTUAL_NAMING: 'features:chatContextualNaming',
  VENDOR_INTEGRATION_AWS: 'vendorIntegrationAWS',
  PROJECT_CHARGEBACK: 'features:projectChargeback',
  SUB_WORKFLOW: 'features:subWorkflow',
  // Mirrors the backend's WORKFLOW_CONTRACT_LINKING_ENABLED: off, contracts are not analysed.
  WORKFLOW_CONTRACTS: 'features:workflowContracts',
  // Mirrors the backend's WORKFLOW_CONTRACT_RUNTIME_CHECKS_ENABLED: off, contracts are not checked on a run.
  WORKFLOW_CONTRACT_RUNTIME_CHECKS: 'features:workflowContractRuntimeChecks',
  COST_CENTERS: 'features:costCenters',
  COHORTS: 'features:cohortsEnabled',
  BUDGET_SOFT_LIMIT_NOTIFICATION: 'features:budgetSoftLimitNotification',
  BUDGET_SOFT_LIMIT_EMAIL: 'features:budgetSoftLimitEmail',
  TOOL_PERMISSIONS: 'features:tool_permissions',
  GITLAB_OAUTH: 'features:gitlabOauth',
  JIRA_OAUTH: 'features:jiraOauth',
  CONFLUENCE_OAUTH: 'features:confluenceOauth',
  GOOGLE_OAUTH: 'features:googleOauth',
  SCHEDULERS_VIEW: 'features:schedulersView',
  KATAS: 'features:katas',
  ROUTING_ANALYTICS: 'features:routingAnalytics',
  KNOWLEDGE_BASES: 'features:knowledgeBases',
  DATASOURCES: 'features:datasources',
  CODE_INDEXING: 'features:codeIndexing',
  AI_CHAMPIONS_LEADERBOARD: 'aiChampionsLeaderboard',
  CLI_ANALYTICS: 'features:cliAnalytics',
  USAGE_ATTRIBUTION: 'features:usageAttribution',
  ANALYTICS_INSIGHTS: 'features:analyticsInsights',
  ANALYTICS_CLI_INSIGHTS: 'features:analyticsCLIInsights',
  PROJECT_MODEL_OVERRIDE: 'features:projectModelOverride',
  WORKSPACE_SCRIPT_BRIDGE: 'features:workspaceScriptBridge',
  MARKETPLACE_MANAGEMENT: 'features:marketplaceManagement',
  MARKETPLACE_APPROVAL_GATE: 'features:marketplaceApprovalGate',
  HOSTED_APPLICATIONS: 'features:hostedApplications',
  MERMAID: 'features:mermaid',
  SHAREPOINT_PKCE: 'features:sharepointPkce',
  // Standalone core gating; verify id against merged EPMCDME-16884
  CORE: 'features:core',
  USER_MODEL_OVERRIDE: 'features:userModelOverride',
  SMART_TOOL_SELECTION: 'features:smartToolSelection',
} as const

export type FeatureFlag = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS]
