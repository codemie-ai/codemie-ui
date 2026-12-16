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

import { WORKFLOW_STATUSES } from '@/constants/workflows'

export const USER_TOKEN_REQUIRED_CAUSE = 'user_token_required'

export type StopKind = 'user_token' | 'mcp'

export interface StopPayload {
  cause?: string
  // The workflow step the run stopped on.
  nodeName?: string
  authConfigIds?: string[]
  // The sign-in status endpoint is keyed by the MCP config, not the auth config.
  mcpConfigIds?: string[]
  // The backend writes true only for a stop that Resume can continue; an old payload has no field.
  resumable?: boolean
}

export const parseStopPayload = (output: string | null | undefined): StopPayload | null => {
  if (!output) return null

  try {
    const parsed: unknown = JSON.parse(output)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null

    const {
      cause,
      node_name: nodeName,
      auth_config_id: topLevelId,
      servers,
      resumable,
    } = parsed as Record<string, unknown>
    const result: StopPayload = {}
    if (typeof cause === 'string') result.cause = cause
    if (typeof nodeName === 'string' && nodeName) result.nodeName = nodeName
    if (typeof resumable === 'boolean') result.resumable = resumable

    const serverIds = Array.isArray(servers)
      ? servers.map((server) => (server as Record<string, unknown> | null)?.auth_config_id)
      : []
    const serverList = Array.isArray(servers)
      ? (servers as Array<Record<string, unknown> | null>)
      : []
    const mcpConfigIds = [
      ...new Set(
        serverList
          .map((server) => server?.mcp_config_id)
          .filter((id): id is string => !!id && typeof id === 'string')
      ),
    ]
    if (mcpConfigIds.length) result.mcpConfigIds = mcpConfigIds
    const authConfigIds = [
      ...new Set(
        [topLevelId, ...serverIds].filter((id): id is string => !!id && typeof id === 'string')
      ),
    ]
    if (authConfigIds.length) result.authConfigIds = authConfigIds
    return result
  } catch {
    return null
  }
}

// The backend names a step thought with agent_name.replace('_', ' ').title()
// (codemie graph_callback.set_current_thought), but the stop payload carries the raw node name.
export const toThoughtName = (nodeName: string): string =>
  nodeName
    .replaceAll('_', ' ')
    .replaceAll(/\p{L}+/gu, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase())

export const getStopKind = (
  status: string | null | undefined,
  output: string | null | undefined
): StopKind | null => {
  if (status !== WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED) return null
  const payload = parseStopPayload(output)
  if (payload?.resumable === false) return null
  if (payload?.cause === USER_TOKEN_REQUIRED_CAUSE) return 'user_token'
  // An MCP stop is resumable only when the backend says so; no key reads as not resumable.
  return payload?.resumable === true ? 'mcp' : null
}

export const getStopNodeName = (
  status: string | null | undefined,
  output: string | null | undefined
): string | null =>
  status === WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED
    ? parseStopPayload(output)?.nodeName ?? null
    : null

export const isResumableStop = (
  executionStatus: string | null | undefined,
  stopKind: StopKind | null | undefined
): boolean => executionStatus === WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED && !!stopKind

// Only a missing user token puts the chat prompt in Continue mode. An MCP stop keeps the normal
// prompt (a new message starts a new run) and offers Resume as its own action.
export const isContinueModeStop = (
  executionStatus: string | null | undefined,
  stopKind: StopKind | null | undefined
): boolean => isResumableStop(executionStatus, stopKind) && stopKind === 'user_token'
