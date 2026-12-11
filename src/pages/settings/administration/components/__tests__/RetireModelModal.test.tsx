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

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { adminModelsStore } from '@/store/adminModels'
import { AdminModel, RetireModelResult } from '@/types/entity/adminModel'

import RetireModelModal from '../RetireModelModal'

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

afterEach(cleanup)

const m = (name: string, over: Partial<AdminModel> = {}): AdminModel => ({
  modelType: 'chat',
  base_name: name,
  label: name,
  enabled: true,
  status: 'enabled',
  ...over,
})

const source = m('old', { status: 'deprecated' })
const serverModels = [
  source,
  m('good'),
  m('draft-off'),
  m('draft-on', { status: 'disabled' }),
  m('embed', { modelType: 'embedding' }),
  m('router', { routerType: 'litellm_auto' }),
  m('server-off', { status: 'disabled' }),
]
// Draft: draft-off disabled locally, draft-on enabled locally.
const draftStatus: Record<string, AdminModel['status']> = {
  'draft-off': 'disabled',
  'draft-on': 'enabled',
}
const draftModels = serverModels.map((x) => ({
  ...x,
  status: draftStatus[x.base_name] ?? x.status,
}))

const setup = (over: Partial<Parameters<typeof RetireModelModal>[0]> = {}) => {
  const props = {
    visible: true,
    source,
    models: draftModels,
    serverModels,
    onClose: vi.fn(),
    onRetired: vi.fn().mockResolvedValue(undefined),
    ...over,
  }
  render(<RetireModelModal {...props} />)
  return props
}

const openOptions = () =>
  fireEvent.click(
    document.getElementById(
      screen
        .getByText('Replacement model')
        .getAttribute('for')!
        .replace(/-input$/, '')
    )!
  )
const optionLabels = () =>
  Array.from(document.querySelectorAll('.p-dropdown-panel li')).map((li) =>
    li.getAttribute('aria-label')
  )
const choose = (label: string) => {
  openOptions()
  const option = Array.from(document.querySelectorAll('.p-dropdown-panel li')).find(
    (li) => li.getAttribute('aria-label') === label
  )
  fireEvent.click(option!)
}
const confirm = () => screen.getByRole('button', { name: 'Retire model' })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('RetireModelModal', () => {
  it('lists only chat, non-router models enabled on the server and in the draft', () => {
    setup()
    openOptions()
    expect(optionLabels()).toEqual(['good'])
  })

  it('disables confirm until a target is chosen', () => {
    setup()
    expect(confirm()).toBeDisabled()
    choose('good')
    expect(confirm()).toBeEnabled()
  })

  it('shows progress and disables actions while running', async () => {
    adminModelsStore.retireModel = vi.fn(() => new Promise<RetireModelResult>(() => {}))
    setup()
    // Mounted empty before confirming, so the progress text is announced.
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Retiring model...')
    expect(screen.getByRole('status')).toHaveTextContent('Retiring model...')
    expect(confirm()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('shows the three counts on success and not the configurations count', async () => {
    adminModelsStore.retireModel = vi.fn().mockResolvedValue({
      assistantsUpdated: 3,
      workflowsUpdated: 2,
      workflowsSkipped: 1,
    })
    const props = setup()
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Assistants migrated: 3')
    expect(screen.getByText('Workflows migrated: 2')).toBeInTheDocument()
    expect(screen.getByText('Workflows skipped: 1')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Assistants migrated: 3. Workflows migrated: 2. Workflows skipped: 1.'
    )
    expect(screen.queryByText(/configuration/i)).not.toBeInTheDocument()
    expect(adminModelsStore.retireModel).toHaveBeenCalledWith('old', 'good')
    expect(props.onRetired).toHaveBeenCalledOnce()
  })

  it.each([404, 409])('shows the server text and reloads after a %i', async (status) => {
    adminModelsStore.retireModel = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Already retired'), { status }))
    const props = setup()
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Already retired')
    expect(props.onRetired).toHaveBeenCalledOnce()
  })

  it('does not reload after another error', async () => {
    adminModelsStore.retireModel = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Boom'), { status: 500 }))
    const props = setup()
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Boom')
    expect(props.onRetired).not.toHaveBeenCalled()
  })

  it('warns once a target without image generation is selected', () => {
    setup({
      source: { ...source, supportsImageGeneration: true },
      models: draftModels.map((x) =>
        x.base_name === 'good' ? { ...x, supportsImageGeneration: false } : x
      ),
    })
    expect(screen.queryByText(/platform default image model/)).not.toBeInTheDocument()
    choose('good')
    expect(
      screen.getByText(
        "good doesn't support image generation. Assistants that use old as their image model will switch to the platform default image model."
      )
    ).toBeInTheDocument()
  })

  it('does not warn when both source and target support image generation', () => {
    setup({
      source: { ...source, supportsImageGeneration: true },
      models: draftModels.map((x) =>
        x.base_name === 'good' ? { ...x, supportsImageGeneration: true } : x
      ),
    })
    choose('good')
    expect(screen.queryByText(/platform default image model/)).not.toBeInTheDocument()
  })

  it.each([
    [1, /1 workflow couldn't be updated automatically and still references/],
    [2, /2 workflows couldn't be updated automatically and still reference /],
  ])('explains %i skipped workflow(s) with the right plural', async (count, pattern) => {
    adminModelsStore.retireModel = vi.fn().mockResolvedValue({
      assistantsUpdated: 0,
      workflowsUpdated: 0,
      workflowsSkipped: count,
    })
    setup()
    choose('good')
    fireEvent.click(confirm())
    expect(await screen.findByText(pattern)).toBeVisible()
  })

  it('does not explain skipped workflows when none were skipped', async () => {
    adminModelsStore.retireModel = vi.fn().mockResolvedValue({
      assistantsUpdated: 1,
      workflowsUpdated: 0,
      workflowsSkipped: 0,
    })
    setup()
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Assistants migrated: 1')
    expect(screen.queryByText(/couldn't be updated automatically/)).not.toBeInTheDocument()
  })

  it('warns about the target even when the source lacks image generation', () => {
    setup({
      source: { ...source, supportsImageGeneration: false },
      models: draftModels.map((x) =>
        x.base_name === 'good' ? { ...x, supportsImageGeneration: false } : x
      ),
    })
    choose('good')
    expect(screen.getByText(/platform default image model/)).toBeInTheDocument()
  })

  it('keeps the result while closing and starts fresh when opened for another model', async () => {
    adminModelsStore.retireModel = vi.fn().mockResolvedValue({
      assistantsUpdated: 2,
      workflowsUpdated: 0,
      workflowsSkipped: 0,
    })
    const props = {
      visible: true,
      source,
      models: draftModels,
      serverModels,
      onClose: vi.fn(),
      onRetired: vi.fn().mockResolvedValue(undefined),
    }
    const { rerender } = render(<RetireModelModal {...props} />)
    choose('good')
    fireEvent.click(confirm())
    await screen.findByText('Assistants migrated: 2')

    rerender(<RetireModelModal {...props} visible={false} source={null} />)
    expect(screen.queryByText('Assistants migrated: 2')).toBeInTheDocument()

    const other = m('other', { status: 'deprecated' })
    rerender(<RetireModelModal {...props} source={other} />)
    expect(screen.queryByText('Assistants migrated: 2')).not.toBeInTheDocument()
    expect(screen.getByText('Replacement model')).toBeInTheDocument()
    expect(confirm()).toBeDisabled()
  })

  it('keeps the counts when the reload is slow or fails', async () => {
    adminModelsStore.retireModel = vi.fn().mockResolvedValue({
      assistantsUpdated: 1,
      workflowsUpdated: 0,
      workflowsSkipped: 0,
    })
    setup({ onRetired: vi.fn(() => new Promise<void>(() => {})) })
    choose('good')
    await act(async () => {
      fireEvent.click(confirm())
    })
    await waitFor(() => expect(screen.getByText('Assistants migrated: 1')).toBeInTheDocument())
  })
})
