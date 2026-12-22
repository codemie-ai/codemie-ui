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

import { screen, waitFor } from '@testing-library/react'
import { expect, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { navigateBack } from '@/utils/helpers'
import toaster from '@/utils/toaster'

export const types = [
  'knowledge_base_jira',
  'knowledge_base_xray',
  'knowledge_base_azure_devops_wiki',
  'knowledge_base_azure_devops_work_item',
  'knowledge_base_xwiki',
  'knowledge_base_git_faq',
  'llm_routing_google',
]

export const prepareEditPage = () => {
  vi.mocked(toaster.error).mockClear()
  vi.mocked(navigateBack).mockClear()
  appInfoStore.configs = [
    { id: 'features:datasources', settings: { enabled: true } },
  ] as typeof appInfoStore.configs
  appInfoStore.isConfigFetched = true
  appInfoStore.embeddingModels = [
    { value: 'model-a', label: 'Model A', status: 'enabled' },
    { value: 'model-b', label: 'Model B', status: 'enabled' },
  ]
  mockAPI('GET', 'v1/embeddings_models', [
    { base_name: 'model-a', label: 'Model A', status: 'enabled' },
    { base_name: 'model-b', label: 'Model B', status: 'enabled' },
  ])
  localStorage.setItem('test-user-id_onboarding-visited-pages', JSON.stringify(['datasources']))
  mockAPI('GET', 'v1/providers/datasource_schemas', [])
  mockAPI('POST', 'v1/index/health', { implemented: false })
}

export const urlOf = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

export const findUpdate = async (type: string): Promise<RequestInit> => {
  const endpoint = type.replace('knowledge_base_', '').replace('llm_routing_', '')
  let request: RequestInit | undefined
  await waitFor(
    () => {
      request = vi
        .mocked(fetch)
        .mock.calls.find(
          ([url, init]) =>
            urlOf(url).includes(`/v1/index/knowledge_base/${endpoint}?`) && init?.method === 'PUT'
        )?.[1]
      expect(request).toBeDefined()
    },
    { timeout: 3000 }
  )
  return request!
}

export const updates = (type: string) => {
  const endpoint = type.replace('knowledge_base_', '').replace('llm_routing_', '')
  return vi
    .mocked(fetch)
    .mock.calls.filter(
      ([url, init]) =>
        urlOf(url).includes(`/v1/index/knowledge_base/${endpoint}?`) && init?.method === 'PUT'
    )
}

export const openEdit = async (indexType: string, overrides: Record<string, unknown> = {}) => {
  const endpoint = indexType.replace('knowledge_base_', '').replace('llm_routing_', '')
  mockAPI('PUT', `v1/index/knowledge_base/${endpoint}`, { message: 'Updated' })
  mockAPI('GET', 'v1/index/ds-1', {
    id: 'ds-1',
    repo_name: 'source-name',
    project_name: 'test-project',
    description: 'A datasource',
    index_type: indexType,
    completed: true,
    error: false,
    user_abilities: ['write'],
    setting_id: 'setting-1',
    link: 'https://example.com/repo',
    branch: 'main',
    jira: { jql: 'project = TEST' },
    xray: { jql: 'project = TEST' },
    xwiki: { space: 'KB' },
    azure_devops_wiki: { wiki_name: 'wiki', wiki_query: 'query' },
    azure_devops_work_item: { wiql_query: 'query' },
    ...overrides,
  })
  renderPage('/data-sources/ds-1/edit')
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('source-name')
  )
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled())
}
