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

import { screen } from '@testing-library/react'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { mockAPI } from '@/test-utils/integration'

// handleGenerateClick uses try/finally (no catch); a rejected API promise propagates
// out of react-hook-form's handleSubmit as an unhandled rejection. Tests that
// exercise the error path must suppress it so Vitest does not treat it as a failure.
export const suppressUnhandledRejection = () => {
  const vitestHandlers = process.listeners('unhandledRejection')
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => {})
  return () => {
    process.removeAllListeners('unhandledRejection')
    for (const h of vitestHandlers) {
      process.on('unhandledRejection', h)
    }
  }
}

export const createAssistantFixture = (overrides = {}) => ({
  id: 'assistant-1',
  name: 'Test Assistant',
  slug: 'test-assistant',
  description: 'A helpful assistant',
  system_prompt: 'You are a helpful assistant',
  project: 'test-project',
  shared: false,
  is_global: false,
  llm_model_type: '',
  enable_image_generation: false,
  image_generation_model: '',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  system_prompt_history: [],
  mcp_servers: [],
  guardrail_assignments: [],
  toolkits: [],
  categories: [],
  conversation_starters: [],
  user_abilities: ['read', 'write'],
  ...overrides,
})

export const createToolkitFixture = (overrides = {}) => ({
  toolkit: 'jira',
  label: 'Jira',
  is_external: false,
  settings_config: true,
  settings: null,
  tools: [
    { name: 'jira_create_issue', label: 'Create Issue', settings_config: true, settings: null },
    { name: 'jira_get_issue', label: 'Get Issue', settings_config: false, settings: null },
  ],
  ...overrides,
})

export const userWithProject = {
  user_id: 'test-user-id',
  email: 'test@example.com',
  name: 'Test User',
  username: 'testuser',
  is_admin: false,
  is_maintainer: false,
  user_type: 'INTERNAL',
  applications: ['test-project'],
  projects: [{ name: 'test-project', display_name: null, is_project_admin: true }],
}

export const getDialog = () => screen.getByRole('dialog')

export const prepareNewAssistantPage = () => {
  mockRouterState.push.mockClear()
  mockRouterState.replace.mockClear()
  mockRouterState.currentRoute.value = {
    path: '/assistants/new',
    name: 'new-assistant',
    params: {},
    query: {},
    hash: '',
  }
  // Suppress AI popup by default so most tests don't have to deal with it
  localStorage.setItem('codemie-new-asst-ai-popup', 'false')
  // Pre-mark the assistants page as visited so AutoPopupManager does not
  // render the "Guided Tour Available" first-time page popup alongside tests
  // that open their own dialogs. Key format: {userId}_{VISITED_PAGES_KEY}
  localStorage.setItem('test-user-id_onboarding-visited-pages', JSON.stringify(['assistants']))
  // Default mock for tools (ToolsConfiguration fetches on mount)
  mockAPI('GET', 'v1/assistants/tools', [])
  mockAPI('GET', 'v1/codeminions/public-host-groups', [])
}
