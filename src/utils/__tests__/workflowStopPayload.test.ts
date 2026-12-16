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

import {
  getStopKind,
  isResumableStop,
  parseStopPayload,
  toThoughtName,
} from '../workflowStopPayload'

const USER_TOKEN_PAYLOAD =
  '{"error":"authentication_required","cause":"user_token_required","step_kind":"provider_tool","node_name":"step_2"}'
const MCP_PAYLOAD =
  '{"error":"authentication_required","servers":[{"name":"s"}],"auth_config_id":"cfg-1"}'

describe('parseStopPayload', () => {
  it.each([[''], [null], [undefined], ['not json'], ['[1]'], ['"x"'], ['null'], ['5']])(
    'returns null for %j',
    (input) => {
      expect(parseStopPayload(input as string | null | undefined)).toBeNull()
    }
  )

  it('returns no cause when the payload has none', () => {
    const parsed = parseStopPayload(MCP_PAYLOAD)
    expect(parsed?.cause).toBeUndefined()
    expect(parsed?.authConfigIds).toEqual(['cfg-1'])
  })

  const serverPayload = (extra: Record<string, unknown>, servers: unknown[]) =>
    JSON.stringify({ error: 'authentication_required', servers, node_name: 'n', ...extra })

  it('reads auth_config_id from the only servers[] entry of the real MCP payload', () => {
    const output = serverPayload({}, [
      { auth_config_id: 'cfg-a', mcp_config_id: 'm1', mcp_server_name: 's1', status: 'x' },
    ])
    const parsed = parseStopPayload(output)
    expect(parsed?.cause).toBeUndefined()
    expect(parsed?.authConfigIds).toEqual(['cfg-a'])
  })

  it('reads mcp_config_id from every servers[] entry', () => {
    const output = serverPayload({}, [
      { auth_config_id: 'cfg-a', mcp_config_id: 'm-a' },
      { auth_config_id: 'cfg-b', mcp_config_id: 'm-b' },
      { auth_config_id: 'cfg-c' },
    ])
    expect(parseStopPayload(output)?.mcpConfigIds).toEqual(['m-a', 'm-b'])
  })

  it('reads auth_config_id from every servers[] entry', () => {
    const output = serverPayload({}, [{ auth_config_id: 'cfg-a' }, { auth_config_id: 'cfg-b' }])
    expect(parseStopPayload(output)?.authConfigIds).toEqual(['cfg-a', 'cfg-b'])
  })

  it('merges top level and servers[] ids without duplicates', () => {
    const output = serverPayload({ auth_config_id: 'cfg-a' }, [
      { auth_config_id: 'cfg-a' },
      { auth_config_id: 'cfg-b' },
    ])
    expect(parseStopPayload(output)?.authConfigIds).toEqual(['cfg-a', 'cfg-b'])
  })

  it('gives no ids for servers without a usable auth_config_id', () => {
    const output = serverPayload({}, [
      { name: 's' },
      { auth_config_id: '' },
      { auth_config_id: 3 },
      null,
    ])
    expect(parseStopPayload(output)?.authConfigIds).toBeUndefined()
  })

  it('reads cause', () => {
    expect(parseStopPayload(USER_TOKEN_PAYLOAD)?.cause).toBe('user_token_required')
  })

  it('ignores non-string cause and auth_config_id', () => {
    expect(parseStopPayload('{"cause":1,"auth_config_id":2}')).toEqual({})
  })
})

describe('getStopKind', () => {
  const status = WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED

  it('returns user_token for the backend payload', () => {
    expect(getStopKind(status, USER_TOKEN_PAYLOAD)).toBe('user_token')
  })

  it('returns mcp only when the payload says resumable true', () => {
    expect(getStopKind(status, '{"cause":"other","resumable":true}')).toBe('mcp')
    expect(getStopKind(status, '{"cause":"mcp_auth_required","resumable":true}')).toBe('mcp')
    expect(
      getStopKind(status, JSON.stringify({ ...JSON.parse(MCP_PAYLOAD), resumable: true }))
    ).toBe('mcp')
  })

  it('returns null for an old payload without the resumable key', () => {
    expect(getStopKind(status, '{"cause":"mcp_auth_required"}')).toBeNull()
    expect(getStopKind(status, '{"cause":"other"}')).toBeNull()
    expect(getStopKind(status, MCP_PAYLOAD)).toBeNull()
    expect(getStopKind(status, 'not json')).toBeNull()
    expect(getStopKind(status, null)).toBeNull()
  })

  it('returns null for resumable false', () => {
    expect(getStopKind(status, '{"cause":"mcp_auth_required","resumable":false}')).toBeNull()
    expect(getStopKind(status, '{"cause":"user_token_required","resumable":false}')).toBeNull()
  })

  it('keeps user_token for a payload without the key', () => {
    expect(getStopKind(status, '{"cause":"user_token_required"}')).toBe('user_token')
  })

  it('returns null for another status', () => {
    expect(getStopKind(WORKFLOW_STATUSES.SUCCEEDED, USER_TOKEN_PAYLOAD)).toBeNull()
    expect(getStopKind(null, USER_TOKEN_PAYLOAD)).toBeNull()
  })
})

describe('isResumableStop', () => {
  it('requires status and stopKind', () => {
    const status = WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED
    expect(isResumableStop(status, 'user_token')).toBe(true)
    expect(isResumableStop(status, 'mcp')).toBe(true)
    expect(isResumableStop(status, null)).toBe(false)
    expect(isResumableStop(status, undefined)).toBe(false)
    expect(isResumableStop(WORKFLOW_STATUSES.RUNNING, 'mcp')).toBe(false)
  })
})

describe('toThoughtName', () => {
  it('names a node the way the backend names its thought', () => {
    expect(toThoughtName('fetch_data')).toBe('Fetch Data')
    expect(toThoughtName('step2')).toBe('Step2')
    expect(toThoughtName('HTTP_call')).toBe('Http Call')
  })
})
