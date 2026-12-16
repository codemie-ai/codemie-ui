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

import { describe, it, expect } from 'vitest'

import { WORKFLOW_STATUSES } from '@/constants/workflows'
import type { ChatBackend } from '@/types/entity/conversation'
import { transformChatBEtoFE } from '@/utils/chatHelpers'

const USER_TOKEN_PAYLOAD =
  '{"error":"authentication_required","cause":"user_token_required","step_kind":"provider_tool","node_name":"step_2"}'
const MCP_PAYLOAD =
  '{"error":"authentication_required","servers":[{"name":"s"}],"auth_config_id":"cfg-1","resumable":true}'

const chatWith = (message: string, executionStatus: string): ChatBackend =>
  ({
    id: 'wf-1',
    conversation_name: 'WF',
    assistant_ids: [],
    initial_assistant_id: '',
    assistant_data: [],
    is_workflow: true,
    history: [
      { historyIndex: 0, message: 'hi', date: '2024-01-01', executionId: null },
      {
        historyIndex: 0,
        message,
        date: '2024-01-01',
        executionId: 'exec-1',
        workflowExecutionRef: true,
        executionStatus,
        thoughts: [],
      },
    ],
  } as unknown as ChatBackend)

describe('transformChatBEtoFE stopKind', () => {
  const stopKindOf = (message: string, status: string) =>
    transformChatBEtoFE(chatWith(message, status)).history[0]![0]!.stopKind

  it('is user_token for a user-token stop', () => {
    expect(stopKindOf(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)).toBe(
      'user_token'
    )
  })

  it('keeps the node_name of the stop payload', () => {
    const message = transformChatBEtoFE(
      chatWith(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)
    ).history[0]![0]!
    expect(message.stopNodeName).toBe('step_2')
  })

  it('is mcp for an MCP stop', () => {
    expect(stopKindOf(MCP_PAYLOAD, WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED)).toBe('mcp')
  })

  it('is null for resumable false and for an old payload without the field', () => {
    const status = WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED
    expect(stopKindOf('{"cause":"mcp_auth_required","resumable":false}', status)).toBeNull()
    expect(stopKindOf('{"cause":"mcp_auth_required"}', status)).toBeNull()
    expect(stopKindOf('{"cause":"mcp_auth_required","resumable":true}', status)).toBe('mcp')
  })

  it('is null when the status is not AUTHENTICATION_REQUIRED', () => {
    expect(stopKindOf(USER_TOKEN_PAYLOAD, WORKFLOW_STATUSES.SUCCEEDED)).toBeNull()
  })
})
