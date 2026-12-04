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
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { requestRegistry } from '@/test-utils/_mock-state'
import {
  getAutocomplete,
  getAutocompleteInputValue,
  selectAutocompleteOption,
} from '@/test-utils/component-interactions'
import { mockAPI, renderPage } from '@/test-utils/integration'
import { navigateBack } from '@/utils/helpers'
import toaster from '@/utils/toaster'

vi.unmock('@/hooks/useVueRouter')
vi.mock('@/utils/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/helpers')>()),
  navigateBack: vi.fn(),
}))

const types = [
  'knowledge_base_jira',
  'knowledge_base_xray',
  'knowledge_base_azure_devops_wiki',
  'knowledge_base_azure_devops_work_item',
  'knowledge_base_xwiki',
  'knowledge_base_git_faq',
  'llm_routing_google',
]

beforeEach(() => {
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
})

describe('Legacy model backend validation', () => {
  it.each(types)('accepts a backend-approved model without reindex for %s', async (type) => {
    await openEdit(type, { embeddings_model: '' })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model A', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model).toBe('model-a')
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=false')
    await waitFor(() => expect(navigateBack).toHaveBeenCalled())
  })

  it.each(types)('explains a model-specific backend rejection for %s', async (type) => {
    await openEdit(type, { embeddings_model: '' })
    const endpoint = type.replace('knowledge_base_', '').replace('llm_routing_', '')
    mockAPI(
      'PUT',
      `v1/index/knowledge_base/${endpoint}`,
      {
        error: { message: 'Changing the embedding model requires a full reindex' },
      },
      422
    )
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use Save & Reindex to change the embedding model.'
    )
    expect(navigateBack).not.toHaveBeenCalled()
    expect(toaster.error).not.toHaveBeenCalled()
    const input = (await getAutocomplete('Model used for embeddings')).querySelector('input')
    expect(input).toHaveAccessibleDescription('Use Save & Reindex to change the embedding model.')
  })

  it('clears the backend error on model change and allows retry', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: '' })
    mockAPI(
      'PUT',
      'v1/index/knowledge_base/jira',
      {
        error: { message: 'Changing the embedding model requires a full reindex' },
      },
      422
    )
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Use Save & Reindex')
    await selectAutocompleteOption('Model used for embeddings', 'Model A', { user })
    await waitFor(() =>
      expect(
        screen.queryByText('Use Save & Reindex to change the embedding model.')
      ).not.toBeInTheDocument()
    )
    mockAPI('PUT', 'v1/index/knowledge_base/jira', { message: 'Updated' })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(navigateBack).toHaveBeenCalled())
  })

  it('clears the backend error on retry', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: '' })
    mockAPI(
      'PUT',
      'v1/index/knowledge_base/jira',
      {
        error: { message: 'Changing the embedding model requires a full reindex' },
      },
      422
    )
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Use Save & Reindex')
    mockAPI('PUT', 'v1/index/knowledge_base/jira', { message: 'Updated' })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(navigateBack).toHaveBeenCalled())
    expect(
      screen.queryByText('Use Save & Reindex to change the embedding model.')
    ).not.toBeInTheDocument()
  })

  it.each([
    [422, 'Other failure'],
    [500, 'Other failure'],
    [500, 'Changing the embedding model requires a full reindex'],
  ])('keeps HTTP %s with message %s distinct', async (status, message) => {
    await openEdit('knowledge_base_jira', { embeddings_model: '' })
    mockAPI('PUT', 'v1/index/knowledge_base/jira', { error: { message } }, status)
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toaster.error).toHaveBeenCalledWith(message))
    expect(
      screen.queryByText('Use Save & Reindex to change the embedding model.')
    ).not.toBeInTheDocument()
    expect(navigateBack).not.toHaveBeenCalled()
  })

  it('does not mislabel a network failure', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: '' })
    requestRegistry.set('PUT:v1/index/knowledge_base/jira', {
      factory: () => {
        throw new TypeError('Network failure')
      },
    })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await findUpdate('knowledge_base_jira')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled())
    expect(
      screen.queryByText('Use Save & Reindex to change the embedding model.')
    ).not.toBeInTheDocument()
    expect(navigateBack).not.toHaveBeenCalled()
  })

  it('disables only the model picker while a model rejection is pending', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: '' })
    let rejectModel!: (response: Response) => void
    const response = new Promise<Response>((resolve) => {
      rejectModel = resolve
    })
    requestRegistry.set('PUT:v1/index/knowledge_base/jira', {
      factory: () => response as unknown as Response,
    })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await findUpdate('knowledge_base_jira')
    const picker = screen.getByRole('combobox', { name: 'Model used for embeddings' })
    expect(picker).toBeDisabled()
    expect(picker.closest('.p-autocomplete')?.querySelector('button')).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
    await user.click(picker)
    await user.keyboard('{ArrowDown}')
    expect(picker).toHaveValue('Model B')
    rejectModel(
      new Response(
        JSON.stringify({
          error: { message: 'Changing the embedding model requires a full reindex' },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Use Save & Reindex')
    await waitFor(() => expect(picker).toBeEnabled())
  })
})

describe('Edit embedding model', () => {
  it('associates the model label with the edit combobox', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: 'model-a' })
    const picker = screen.getByRole('combobox', { name: 'Model used for embeddings' })
    expect(picker).toHaveValue('Model A')
    expect(screen.getByLabelText('Model used for embeddings')).toBe(picker)
  })

  it.each(types)('shows the saved model for %s', async (type) => {
    await openEdit(type, { embeddings_model: 'model-a' })
    expect(await getAutocompleteInputValue('Model used for embeddings')).toBe('Model A')
  })

  it.each(types)('shows the server default for a legacy %s', async (type) => {
    await openEdit(type, { embeddings_model: '' })
    expect(await getAutocompleteInputValue('Model used for embeddings')).toBe('')
    expect(screen.getByPlaceholderText('Using server default')).toBeInTheDocument()
  })

  it.each(types)('shows a saved model missing from the options for %s', async (type) => {
    await openEdit(type, { embeddings_model: 'retired-model' })
    expect(await getAutocompleteInputValue('Model used for embeddings')).toBe('retired-model')
  })

  it('allows reverting to a saved model missing from the options', async () => {
    await openEdit('knowledge_base_jira', { embeddings_model: 'retired-model' })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await selectAutocompleteOption('Model used for embeddings', 'retired-model', {
      user,
      timeout: 3000,
    })
    expect(await getAutocompleteInputValue('Model used for embeddings')).toBe('retired-model')
  })

  it('does not show Google create-only fields on Edit', async () => {
    await openEdit('llm_routing_google', { embeddings_model: 'model-a' })
    expect(await getAutocompleteInputValue('Model used for embeddings')).toBe('Model A')
    expect(screen.queryByText('Google Docs Link')).not.toBeInTheDocument()
    expect(screen.queryByText('Google Auth Integration')).not.toBeInTheDocument()
  })

  it.each(types)('leaves the model unchanged for an untouched legacy %s', async (type) => {
    await openEdit(type, { embeddings_model: '' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model || '').toBe('')
  })

  it.each(types)('leaves the model unchanged after clearing a legacy %s', async (type) => {
    await openEdit(type, { embeddings_model: '' })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model || '').toBe('')
  })

  it.each(types)('keeps the saved model after clearing a %s', async (type) => {
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByPlaceholderText('Keeping saved model')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model).toBe('')
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=false')
    expect(updates(type)).toHaveLength(1)
  })

  it('retains the excluded Confluence picker behavior', async () => {
    await openEdit('knowledge_base_confluence', { embeddings_model: '' })
    expect(screen.queryByPlaceholderText('Using server default')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
  })
})

const urlOf = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

const findUpdate = async (type: string): Promise<RequestInit> => {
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

const updates = (type: string) => {
  const endpoint = type.replace('knowledge_base_', '').replace('llm_routing_', '')
  return vi
    .mocked(fetch)
    .mock.calls.filter(
      ([url, init]) =>
        urlOf(url).includes(`/v1/index/knowledge_base/${endpoint}?`) && init?.method === 'PUT'
    )
}

const openEdit = async (indexType: string, overrides: Record<string, unknown> = {}) => {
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

describe('Edit Save & Reindex eligibility', () => {
  it.each(types)('offers reindex for a completed writable %s', async (type) => {
    await openEdit(type)
    expect(screen.getByRole('button', { name: 'Save & Reindex' })).toBeInTheDocument()
  })

  it.each(types)('offers reindex for a failed writable %s', async (type) => {
    await openEdit(type, { completed: false, error: true })
    expect(screen.getByRole('button', { name: 'Save & Reindex' })).toBeInTheDocument()
  })

  it.each(types)('hides reindex for a %s without WRITE', async (type) => {
    await openEdit(type, { user_abilities: [] })
    expect(screen.queryByRole('button', { name: 'Save & Reindex' })).not.toBeInTheDocument()
  })

  it.each(types)('hides reindex for an in-progress %s', async (type) => {
    await openEdit(type, { completed: false, error: false })
    expect(screen.queryByRole('button', { name: 'Save & Reindex' })).not.toBeInTheDocument()
  })

  it('does not grant the platform exception on Edit', async () => {
    await openEdit('platform_knowledge_base_jira', { user_abilities: [] })
    expect(screen.queryByRole('button', { name: 'Save & Reindex' })).not.toBeInTheDocument()
  })

  it.each([
    ['knowledge_base_confluence', true],
    ['knowledge_base_file', false],
    ['knowledge_base_sharepoint', true],
    ['knowledge_base_jira_archive', true],
  ])('retains existing Edit eligibility for excluded %s', async (type, eligible) => {
    await openEdit(type, { user_abilities: [] })
    expect(!!screen.queryByRole('button', { name: 'Save & Reindex' })).toBe(eligible)
  })
})

describe('Edit model submission', () => {
  it.each(types)('blocks ordinary Save after a model change for %s', async (type) => {
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Model changes need a full reindex; use Save & Reindex.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save & Reindex' })).toBeEnabled()
    expect(updates(type)).toHaveLength(0)
    await selectAutocompleteOption('Model used for embeddings', 'Model A', { user })
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(
      screen.queryByText('Model changes need a full reindex; use Save & Reindex.')
    ).not.toBeInTheDocument()
  })

  it('allows saving after clearing a changed model when reindex is unavailable', async () => {
    await openEdit('knowledge_base_jira', {
      embeddings_model: 'model-a',
      completed: false,
      error: false,
    })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save & Reindex' })).not.toBeInTheDocument()
    expect(
      screen.getByText('Model changes need a full reindex, but not while processing.')
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByPlaceholderText('Keeping saved model')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it.each(types)('saves an unchanged model without reindex for %s', async (type) => {
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await user.clear(screen.getByRole('textbox', { name: 'Description' }))
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Edited description')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model).toBe('model-a')
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=false')
  })

  it.each(types)('submits an explicit full reindex with the new model for %s', async (type) => {
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save & Reindex' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string).embedding_model).toBe('model-b')
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=true&incremental_reindex=false')
  })

  it('preserves Git FAQ source-change reindex when the model is unchanged', async () => {
    const type = 'knowledge_base_git_faq'
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await user.clear(screen.getByRole('textbox', { name: 'Branch' }))
    await user.type(screen.getByRole('textbox', { name: 'Branch' }), 'other')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await findUpdate(type)
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=true')
  })

  it('does not let a Git FAQ source change bypass the model guard', async () => {
    const type = 'knowledge_base_git_faq'
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await user.clear(screen.getByRole('textbox', { name: 'Branch' }))
    await user.type(screen.getByRole('textbox', { name: 'Branch' }), 'other')
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Model changes need a full reindex; use Save & Reindex.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save & Reindex' })).toBeEnabled()
    expect(updates(type)).toHaveLength(0)
  })

  it('saves a legacy Git FAQ model and source change in one full-reindex request', async () => {
    const type = 'knowledge_base_git_faq'
    await openEdit(type, { embeddings_model: '' })
    const user = userEvent.setup()
    await user.clear(screen.getByRole('textbox', { name: 'Branch' }))
    await user.type(screen.getByRole('textbox', { name: 'Branch' }), 'other')
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const request = await findUpdate(type)
    expect(JSON.parse(request.body as string)).toMatchObject({
      branch: 'other',
      embedding_model: 'model-b',
    })
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=true')
    expect(updates(type)).toHaveLength(1)
  })

  it('does not carry a failed reindex into a subsequent ordinary Save', async () => {
    const type = 'knowledge_base_jira'
    await openEdit(type, { embeddings_model: 'model-a' })
    mockAPI('PUT', 'v1/index/knowledge_base/jira', { error: { message: 'Failed' } }, 500)
    const user = userEvent.setup()
    await selectAutocompleteOption('Model used for embeddings', 'Model B', { user })
    await user.click(screen.getByRole('button', { name: 'Save & Reindex' }))
    await findUpdate(type)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save & Reindex' })).toBeEnabled()
    )
    mockAPI('PUT', 'v1/index/knowledge_base/jira', { message: 'Updated' })
    await selectAutocompleteOption('Model used for embeddings', 'Model A', { user })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updates(type)).toHaveLength(2), { timeout: 3000 })
    expect(urlOf(updates(type)[1][0])).toContain('full_reindex=false')
  })

  it('does not carry a validation-failed reindex into a subsequent Save', async () => {
    const type = 'knowledge_base_jira'
    await openEdit(type, { embeddings_model: 'model-a' })
    const user = userEvent.setup()
    await user.clear(screen.getByRole('textbox', { name: 'Description' }))
    await user.click(screen.getByRole('button', { name: 'Save & Reindex' }))
    expect(await screen.findByText('Description is required')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Valid description')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await findUpdate(type)
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=false')
  })

  it('does not carry a health-check-failed reindex into a subsequent Save', async () => {
    const type = 'knowledge_base_jira'
    await openEdit(type, { embeddings_model: 'model-a' })
    mockAPI('POST', 'v1/index/health', { implemented: true, error: { message: 'Health failed' } })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Save & Reindex' }))
    expect(await screen.findByText('Health failed')).toBeInTheDocument()
    expect(updates(type)).toHaveLength(0)
    mockAPI('POST', 'v1/index/health', { implemented: false })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await findUpdate(type)
    expect(urlOf(updates(type)[0][0])).toContain('full_reindex=false')
  })
})
