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

import { NodeType } from '../workflowEditor'
import { WorkflowConfiguration, WorkflowPoolConfig } from '../workflowEditor/configuration'

import type { HeadroomOverride } from './assistant'
import type { Thought } from './conversation'
import type { CreatedBy } from '../common'

export interface WorkflowConfigHistoryItem {
  yaml_config: string
  date: string
  created_by: {
    user_id: string
    username: string
    name: string
  }
}

export interface Workflow {
  id: string
  slug: string
  name: string
  yaml_config?: string
  icon_url?: string
  description?: string
  start_hint?: string | null
  conversation_starters?: string[]
  configuration?: string
  yaml_config_history: WorkflowConfigHistoryItem[]
  update_date: string
  is_favorited?: boolean
  is_global?: boolean
  unique_users_count?: number
  pool_config?: WorkflowPoolConfig
  max_nesting_level?: number
  categories?: string[]
  headroom_config?: HeadroomOverride | null
  [key: string]: any
}

export interface WorkflowTemplate {
  id: string
  slug: string
  name: string
  yaml_config?: string
  description?: string
  start_hint?: string | null
  conversation_starters?: string[]
  required_variables?: string[]
  [key: string]: any
}

export interface WorkflowTemplateMaterializeSeed {
  yaml_config: string
  description?: string
  start_hint?: string | null
  conversation_starters?: string[]
}

export type WorkflowExecutionStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Succeeded'
  | 'Failed'
  | 'Aborted'
  | 'Interrupted'
  | 'AUTHENTICATION_REQUIRED'
  | 'RECOVERING'
  | 'NEEDS_TRIAGE'

export interface WorkflowExecutionTokensUsage {
  input_tokens: number
  output_tokens: number
  // `null` when the execution was never priced - the backend maps that case to `None` rather than to
  // a zero, and so must every screen reading it.
  money_spent: number | null
  // Mutually exclusive: pending -> a final cost is coming; unavailable -> none will arrive
  // for this record, and money_spent is only the settled subtotal.
  money_spent_pending?: boolean
  money_spent_unavailable?: boolean
}

export interface WorkflowExecution {
  id: string | null
  date: string | null
  update_date: string | null
  workflow_id: string
  execution_id: string
  conversation_id: string
  overall_status: WorkflowExecutionStatus
  output: string | null
  name: string | null
  prompt: string | null
  file_name: string | null
  file_names: string[] | null
  created_by: CreatedBy | null
  tokens_usage: WorkflowExecutionTokensUsage | null
  // Raw runtime contract findings; absent when runtime checks are off. Read via normalizeFindings.
  findings?: unknown[]
  findings_total?: number
  dropped_count?: number
}

export interface RuntimeProvenance {
  available: boolean
  producers: string[]
  overwrittenBy: string | null
  removedBy: string | null
  /**
   * Set when the backend sent a full entry (sources_checked present), even without producers. The
   * names can include nodes whose output could not be analysed, so a producer may still exist.
   */
  sourcesChecked?: string[]
}

export interface RuntimeFinding {
  id: string
  executionStateId: string
  stateId: string
  iterationKey: string
  check: 'input' | 'output'
  field?: string
  expected: string
  actual: string
  mode: 'warn' | 'strict'
  message: string
  provenance: RuntimeProvenance | null
}

export interface ExtendedWorkflowExecution extends WorkflowExecution {
  index: number
}

export interface WorkflowExecutionStateOutput {
  output: string | null
  truncated?: boolean
}

export interface WorkflowExecutionState {
  id: string
  date: string | null
  update_date: string | null
  execution_id: string
  name: string
  task: string | null
  status: WorkflowExecutionStatus
  started_at: string | null
  completed_at: string | null
  output: string | null
  error: string | null
  thoughts: Thought[]
  preceding_state_ids: string[] | null
  state_id: string | null
  iteration_number?: number | null
  truncated?: boolean
}

export interface ExtendedWorkflowExecutionState extends WorkflowExecutionState {
  type?: NodeType | null
  resolvedId: string
}

export interface GroupedWorkflowExecutionState extends ExtendedWorkflowExecutionState {
  items?: GroupedWorkflowExecutionState[]
}

export interface CreateWorkflowExecutionRequest {
  user_input: string
  file_names?: string[]
}

export interface UpdateWorkflowExecutionOutputRequest {
  output: string
  state_id: string
}

export interface RequestWorkflowExecutionOutputChangeRequest {
  request: string
  original_output: string
}

export interface ExportWorkflowExecutionOptions {
  output_format: string
  combined: boolean | string
}

export interface WorkflowTransition {
  id: string
  execution_id: string
  from_state: string
  to_state: string
  workflow_context: Record<string, unknown>
  date: string
}

export interface WorkflowTransitionsResponse {
  data: WorkflowTransition[]
  pagination: {
    page: number
    per_page: number
    total: number
    pages: number
  }
}

export type WorkflowFieldPath = string

export type IssueOutcome = 'ERROR' | 'WARNING' | 'UNVERIFIED'

export interface WorkflowIssueMeta {
  label?: string
  strict_source?: 'workflow' | 'state'
}

export interface WorkflowBaseIssue {
  id: string
  message: string
  details?: string
  stateId?: string
  path: WorkflowFieldPath
  configLine: number
  error_type?: string
  status?: 'resolved' | 'dirty'
  outcome: IssueOutcome
  configSection?: string
  configPath?: string
  meta?: WorkflowIssueMeta
}

export interface WorkflowAssistantToolIssue extends WorkflowBaseIssue {
  meta: WorkflowIssueMeta & {
    toolkitType: 'tools' | 'external-tools'
    toolkitName: string
    toolName?: string
  }
}

export interface WorkflowAssistantMcpIssue extends WorkflowBaseIssue {
  meta: WorkflowIssueMeta & { mcpName: string }
}

export type WorkflowIssue =
  | WorkflowBaseIssue
  | WorkflowAssistantToolIssue
  | WorkflowAssistantMcpIssue

export function isWorkflowAssistantToolIssue(
  issue: WorkflowIssue
): issue is WorkflowAssistantToolIssue {
  return !!(
    'meta' in issue &&
    issue.meta &&
    'toolkitName' in issue.meta &&
    'toolkitType' in issue.meta &&
    issue.path === 'tools'
  )
}

export function isWorkflowAssistantMcpIssue(
  issue: WorkflowIssue
): issue is WorkflowAssistantMcpIssue {
  return !!('meta' in issue && issue.meta && 'mcpName' in issue.meta)
}

export interface WorkflowInlineCredential {
  credential_type?: string
  toolkit?: string | null
  tool?: string | null
  label?: string
  mcp_server?: string | null
  env_vars?: string[] | null
  integration_alias?: string | null
}

export interface WorkflowPublishValidationResponse {
  inline_credentials?: WorkflowInlineCredential[]
}

export interface GenerateWorkflowRequest {
  text: string
  include_tools: boolean
}

export interface GenerateWorkflowConfig extends WorkflowConfiguration {
  id: string | null
  name: string
  description: string
  mode?: string
  start_hint?: string | null
  conversation_starters?: string[]
  project?: string | null
  icon_url?: string | null
  yaml_config?: string | null
  shared?: boolean
  supervisor_prompt?: string
  meta_config?: unknown
  guardrail_assignments?: unknown
}

export interface GenerateWorkflowResponse {
  workflow_config: GenerateWorkflowConfig
  workflow_id: string | null
}

export interface WorkflowAIRefineFields {
  yaml_config: string
  refine_prompt?: string
}

export interface WorkflowAIRefineResponse {
  yaml_config: string
}
