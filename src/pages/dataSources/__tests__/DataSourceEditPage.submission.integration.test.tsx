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

import { selectAutocompleteOption } from '@/test-utils/component-interactions'
import { mockAPI } from '@/test-utils/integration'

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
