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

export type CodeMinionAgent = 'claude-code'

export interface CodeMinionRepository {
  url: string
  branch?: string
  name?: string
}

/** A Claude Code plugin installed from a marketplace repository */
export interface CodeMinionPlugin {
  marketplace: string
  plugin: string
}

/** A named set of public hosts a CodeMinion phase may reach */
export interface PublicHostGroup {
  id: string
  label: string
  hosts: string[]
  available: boolean
}

export interface CodeMinionPublicHosts {
  setup: string[]
  work: string[]
}

export interface CodeMinionConfig {
  agent: CodeMinionAgent
  repositories: CodeMinionRepository[]
  integrations: string[]
  /** null = same as `integrations` */
  setup_integrations: string[] | null
  setup_script: string | null
  plugins?: CodeMinionPlugin[]
  public_hosts?: CodeMinionPublicHosts
}

export interface CodeMinionProjectEnablement {
  project: string
  enabled: boolean
}

/** One project's admin enablement record; `updated_by` is a user id */
export interface CodeMinionAdminProject extends CodeMinionProjectEnablement {
  updated_by: string
  updated_at: string
}

export type CodeMinionApprovalKind = 'git_push' | 'http_write'

export type CodeMinionApprovalState = 'pending' | 'approved' | 'denied' | 'expired' | 'consumed'

export interface CodeMinionApproval {
  id: string
  session_id: string
  kind: CodeMinionApprovalKind
  state: CodeMinionApprovalState
  created_at: string
  decided_by: string | null
  decided_at: string | null
  expires_at: string | null
  scope: {
    binding_kind: CodeMinionApprovalKind
    integration: string
    // git_push
    repo?: string
    refs?: Record<string, string>
    deletes?: string[]
    // http_write
    method?: string
    url?: string
    body_inspected?: boolean
    body_sha256?: string
  }
  integration_name: string
  /** ToolCallPendingEvent: pending_tool_call_id = approval id, tool_name, display_name, tool_args */
  card: Record<string, unknown>
}
