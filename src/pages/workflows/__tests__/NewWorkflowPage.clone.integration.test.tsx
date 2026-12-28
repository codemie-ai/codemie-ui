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

import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { requestUrl } from '@/tests/requestUrl'
import toaster from '@/utils/toaster'

vi.mock('react-syntax-highlighter', () => ({ Prism: () => null }))
vi.mock('react-syntax-highlighter/dist/esm/styles/prism', () => ({ dracula: {}, prism: {} }))

const YAML = `
assistants:
  - id: writer
    model: project-model
    system_prompt: Write a summary
states:
  - id: summarize
    assistant_id: writer
    task: Summarize
    next:
      state_id: end
`

const openClonedAssistant = async () => {
  renderPage('/workflows/wf-1/clone')
  fireEvent.click(await screen.findByText('Summarize'))
}

const createRequest = () => {
  const call = vi
    .mocked(globalThis.fetch)
    .mock.calls.find(
      ([url, init]) => requestUrl(url).includes('v1/workflows') && init?.method === 'POST'
    )
  return call && JSON.parse(call[1]!.body as string)
}

const requestedUrls = () => vi.mocked(globalThis.fetch).mock.calls.map(([url]) => requestUrl(url))

describe('Cloning a marketplace workflow', () => {
  beforeEach(() => {
    ;(mockRouterState as any).params = { id: 'wf-1' }
    appInfoStore.llmModels = []
    appInfoStore.llmRouters = []
    appInfoStore.projectLlmModels = {}
    mockAPI('GET', 'v1/workflows/id/wf-1', {
      id: 'wf-1',
      name: 'Published',
      description: 'Published workflow',
      project: 'author-project',
      is_global: true,
      yaml_config: YAML,
      guardrail_assignments: [],
    })
  })

  afterEach(() => {
    ;(mockRouterState as any).params = {}
  })

  const loginAs = (project: string, overrides = {}) => {
    mockAPI('GET', 'v1/user', {
      user_id: 'test-user-id',
      name: 'Test User',
      username: 'testuser',
      applications: [project],
      projects: [{ name: project }],
      ...overrides,
    })
    mockAPI('GET', `v1/projects/${project}`, { name: project, default_model: null })
    mockAPI(
      'GET',
      'v1/llm_models',
      [
        {
          base_name: 'project-model',
          label: 'Project Model',
          default: true,
          features: { effort: ['low'] },
        },
        { base_name: 'project-only', label: 'Project Only' },
      ],
      { project_id: project }
    )
  }

  it("offers the project's models and limits in the assistant form", async () => {
    loginAs('author-project')

    await openClonedAssistant()

    expect(await screen.findByRole('button', { name: 'Effort' })).toBeInTheDocument()
    await userEvent.click(await screen.findByText(/Project Model/))
    expect(await screen.findByText('Project Only')).toBeInTheDocument()
  })

  it("uses the user's own project when they have no access to the author's", async () => {
    loginAs('own-project')
    mockAPI(
      'GET',
      'v1/projects/author-project',
      { error: { message: 'Project not found', details: '' } },
      404
    )

    await openClonedAssistant()

    expect(await screen.findByRole('button', { name: 'Effort' })).toBeInTheDocument()
    await waitFor(() =>
      expect(requestedUrls()).toContainEqual(expect.stringContaining('project_id=own-project'))
    )
    expect(requestedUrls().filter((url) => url.includes('author-project'))).toEqual([])
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it.each([
    ['a member', 'author-project', {}, 'author-project'],
    ['a user outside the project', 'own-project', {}, 'own-project'],
    ['an admin outside the project', 'own-project', { is_admin: true }, 'author-project'],
  ])('creates the clone of %s in the right project', async (_case, project, user, expected) => {
    loginAs(project, user)
    mockAPI('POST', 'v1/workflows', { data: { id: 'wf-2' } })
    renderPage('/workflows/wf-1/clone')
    await screen.findByText('Summarize')

    await userEvent.click(screen.getByRole('button', { name: 'Workflow Config' }))
    await userEvent.type(await screen.findByPlaceholderText('Name*'), 'My clone')
    const [pageSaveButton, panelSaveButton] = screen.getAllByRole('button', { name: 'Save' })
    await userEvent.click(panelSaveButton)
    await waitFor(() => expect(panelSaveButton).not.toBeInTheDocument())
    await userEvent.click(pageSaveButton)

    await waitFor(() => expect(createRequest()).toMatchObject({ project: expected }))
  })
})
