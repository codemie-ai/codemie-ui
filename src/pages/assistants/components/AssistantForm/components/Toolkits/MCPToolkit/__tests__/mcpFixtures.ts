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

// Source of the recorded shapes: captured 2026-11-19 from a local dev environment (EPMCDME-16891).
// - `capturedAssistantMcpServer` is `mcp_servers[0]` of GET assistants/slug/{slug} for a saved
//   Assistant holding a default-mode (Global) catalog stdio server. Ids, user and dates in
//   `settings` are replaced with placeholders.
// - `capturedCatalogConfig` is the `config` of the catalog entry (GET v1/mcp-configs/{id}), as shown
//   in the disabled Global field.
// Everything else in this file is derived from those two.

import { MCPConfig, MCPServerConfig, MCPServerDetails } from '@/types/entity/mcp'

export const CATALOG_CONFIG_ID = '00000000-0000-4000-8000-000000000001'

export const capturedAssistantMcpServer = {
  name: 'Test MCP JIRA',
  description: 'it ads ',
  enabled: true,
  mcp_config_id: CATALOG_CONFIG_ID,
  config: null,
  use_custom_config: false,
  allow_user_context: null,
  mcp_connect_url: null,
  tools_tokens_size_limit: null,
  command: null,
  arguments: null,
  settings: {
    id: 'setting-id',
    alias: 'Test_MCP_JIRA_env_vars',
    project_name: 'codemie',
    default: false,
    credential_type: 'MCP',
    credential_values: [{ key: 'JIRA_PERSONAL_TOKEN', value: '**********' }],
    setting_type: 'user',
    is_global: false,
  },
  integration_alias: null,
  mcp_connect_auth_token: null,
  resolve_dynamic_values_in_arguments: false,
  tools: [],
} as unknown as MCPServerDetails

/** The saved Assistant entry as the form receives it when `config` is absent rather than null. */
export const assistantMcpServerWithoutConfigKey = ((): MCPServerDetails => {
  const server = { ...capturedAssistantMcpServer }
  delete server.config
  return server
})()

export const capturedCatalogConfig = {
  command: 'uvx',
  url: null,
  args: ['mcp-atlassian'],
  headers: {},
  env: { JIRA_URL: 'https://jiraeu.epam.com' },
  type: 'stdio',
  auth_token: null,
  single_usage: false,
  tools: null,
  audience: null,
  auth_config: null,
  allow_issuer_prefix_match: false,
  allow_user_context: true,
} as unknown as MCPServerConfig

/** Only `config` is recorded from a real response; the envelope is built from the MCPConfig type. */
const catalogEnvelope = (config: MCPServerConfig): MCPConfig => ({
  id: CATALOG_CONFIG_ID,
  name: 'Test MCP JIRA',
  description: 'it ads ',
  categories: [],
  config,
  required_env_vars: [],
  user_id: 'user-id',
  project: 'codemie',
  is_public: true,
  is_system: false,
  linked_assistants_count: 0,
  linked_skills_count: 0,
  linked_workflows_count: 0,
  is_active: true,
})

export const catalogEntry: MCPConfig = catalogEnvelope(capturedCatalogConfig)

/** Catalog entries that are invalid for the command/url rule. */
const withoutCommand = { ...capturedCatalogConfig } as Record<string, unknown>
delete withoutCommand.command
export const catalogEntryNeitherField: MCPConfig = catalogEnvelope({
  ...withoutCommand,
  type: undefined,
} as unknown as MCPServerConfig)

export const catalogEntryBothFields: MCPConfig = catalogEnvelope({
  ...capturedCatalogConfig,
  url: 'https://mcp.example.com/sse',
} as unknown as MCPServerConfig)

/** A server added from the marketplace, as built in MCPToolkit.handleSelectFromMarketplace. */
export const addFromMarketplaceServer = (config: MCPConfig = catalogEntry): MCPServerDetails => ({
  name: config.name,
  description: config.description,
  enabled: true,
  mcp_config_id: config.id,
  config: config.config,
  use_custom_config: false,
  required_env_vars: config.required_env_vars,
  isFromMarketplace: true,
  categories: config.categories,
  logo_url: config.logo_url,
})
