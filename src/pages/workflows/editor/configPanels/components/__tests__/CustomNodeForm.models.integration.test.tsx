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

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { mockAPI } from '@/tests/mockApi'

import CustomNodeForm from '../CustomNodeForm'

vi.mock('@/pages/workflows/editor/hooks/useWorkflowContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/pages/workflows/editor/hooks/useWorkflowContext')>()),
  useWorkflowContext: vi.fn().mockReturnValue({ activeIssue: null }),
}))

vi.mock('../CustomNodeSelector', () => ({ default: () => null }))

const openModelOptions = async (isGlobal: boolean) => {
  render(
    <MemoryRouter>
      <CustomNodeForm
        project="p"
        isGlobal={isGlobal}
        customNodeConfig={{ id: 'node-1', name: 'Node', model: 'saved-model' } as any}
      />
    </MemoryRouter>
  )
  await userEvent.click(await screen.findByText('Saved Model'))
}

describe('CustomNodeForm model options', () => {
  beforeEach(() => {
    appInfoStore.llmModels = []
    appInfoStore.llmRouters = []
    appInfoStore.projectLlmModels = {
      p: [
        { value: 'saved-model', label: 'Saved Model', isDefault: false },
        { value: 'project-only', label: 'Project Only', isDefault: false },
      ],
    }
    mockAPI('GET', 'v1/llm_models', [
      { base_name: 'saved-model', label: 'Saved Model' },
      { base_name: 'shared-router', label: 'Shared Router', is_router: true },
    ])
  })

  it('offers the list without a project, routers included, for a global workflow', async () => {
    await openModelOptions(true)

    expect(await screen.findByText('Shared Router')).toBeInTheDocument()
    expect(screen.queryByText('Project Only')).not.toBeInTheDocument()
  })

  it("offers the project's list for a project workflow", async () => {
    await openModelOptions(false)

    expect(await screen.findByText('Project Only')).toBeInTheDocument()
    expect(screen.queryByText('Shared Router')).not.toBeInTheDocument()
  })
})
