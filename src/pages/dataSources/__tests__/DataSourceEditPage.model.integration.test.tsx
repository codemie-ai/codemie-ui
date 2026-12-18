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
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getAutocompleteInputValue,
  selectAutocompleteOption,
} from '@/test-utils/component-interactions'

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
