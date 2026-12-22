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

import { afterEach, beforeEach, vi } from 'vitest'

import { requestRegistry } from '../mockApi'
import { requestUrl } from '../requestUrl'

const DEFAULT_RESPONSES: Record<string, unknown> = {
  'v1/llm_models': [],
  'v1/llm_models/image_generation': [],
  'v1/embeddings_models': [],
  'v1/config': [],
  'v1/assistants/user': [],
  'v1/assistants/categories': [
    { id: 1, name: 'Productivity', description: 'Tools to boost productivity' },
    { id: 2, name: 'Development', description: 'Development and coding assistants' },
    { id: 3, name: 'Research', description: 'Research and analysis tools' },
  ],
  'v1/assistants/builtin_subagents': [
    { id: 'GENERAL_PURPOSE_SUBAGENT', display_name: 'General Purpose' },
  ],
  'v1/user': {
    user_id: 'test-user-id',
    email: 'test@example.com',
    name: 'Test User',
    username: 'testuser',
    is_admin: false,
    is_maintainer: false,
    user_type: 'INTERNAL',
    applications: [],
  },
  'v1/user/data': {},
  'v1/info': { version: '0.0.0' },
  'v1/settings/user/available': [],
  'v1/conversations/folders/list': [],
  'v1/assistant-folders': [],
  'v1/guardrails': { data: [], pagination: { total: 0, page: 0, per_page: 10000, pages: 0 } },
  'v1/guardrails/assignments': [],
  'v1/conversations': [],
  'v1/customer-config': {},
  'v1/skills/categories': [],
  'v1/assistants': { data: [], pagination: { total: 0, page: 0, per_page: 12, pages: 0 } },
  'v1/assistants/default': null,
  'v1/assistants/help': { data: [] },
  'v1/assistants/slug/ai-run-chatbot': {
    id: 'default-assistant',
    name: 'Default Assistant',
    slug: 'ai-run-chatbot',
    nested_assistants: [],
    mcp_servers: [],
    toolkits: [],
    skills: [],
  },
  'v1/applications': [],
  'v1/preferences/test-user-id': {
    user_id: 'test-user-id',
    navigation_expanded: true,
    sidebar_expanded: true,
    pinned_assistants: [],
    favorites: { assistants: [], skills: [], workflows: [] },
  },
  'v1/user/reactions': { items: [] },
}

const parseUrl = (url: string) => {
  const { pathname, searchParams } = new URL(url, 'http://localhost')
  const apiStart = Math.max(pathname.indexOf('v1/'), 1)
  return { path: pathname.slice(apiStart), params: Object.fromEntries(searchParams) }
}

const findMockedRequest = (method: string, path: string, params: Record<string, string>) => {
  const request = requestRegistry.get(`${method}:${path}`)
  const expectedParams = Object.entries(request?.params ?? {})
  return expectedParams.every(([name, value]) => params[name] === String(value))
    ? request
    : undefined
}

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

let isTestRunning = true

const mockedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  const { path, params } = parseUrl(requestUrl(input))

  const mockedRequest = findMockedRequest(method.toUpperCase(), path, params)
  if (mockedRequest) return mockedRequest.factory()
  if (Object.hasOwn(DEFAULT_RESPONSES, path)) return jsonResponse(DEFAULT_RESPONSES[path])

  // The registry is already empty here, so a late request would write null into a store of the next test.
  if (!isTestRunning) return new Promise<Response>(() => {})
  return jsonResponse(null)
}

vi.stubGlobal('fetch', vi.fn().mockImplementation(mockedFetch))

beforeEach(() => {
  isTestRunning = true
})

afterEach(() => {
  isTestRunning = false
  requestRegistry.clear()
})
