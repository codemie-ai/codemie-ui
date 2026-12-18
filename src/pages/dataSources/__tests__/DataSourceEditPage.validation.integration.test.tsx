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

import { requestRegistry } from '@/test-utils/_mock-state'
import { getAutocomplete, selectAutocompleteOption } from '@/test-utils/component-interactions'
import { mockAPI } from '@/test-utils/integration'
import { navigateBack } from '@/utils/helpers'
import toaster from '@/utils/toaster'

import {
  findUpdate,
  openEdit,
  prepareEditPage,
  types,
  updates,
  urlOf,
} from './DataSourceEditPage.fixtures'

vi.unmock('@/hooks/useVueRouter')
vi.mock('@/utils/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/helpers')>()),
  navigateBack: vi.fn(),
}))

beforeEach(prepareEditPage)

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
