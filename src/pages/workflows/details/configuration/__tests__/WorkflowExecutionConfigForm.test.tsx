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

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { UnsavedChangesProvider } from '@/hooks/useUnsavedChangesWarning'
import { workflowsStore } from '@/store/workflows'
import { Workflow } from '@/types/entity/workflow'

import WorkflowExecutionConfigForm from '../WorkflowExecutionConfigForm'

vi.mock('../../WorkflowForm', () => ({
  default: React.forwardRef(() => <div data-testid="workflow-form">Workflow Form</div>),
}))

const formState = vi.hoisted(() => ({ starters: undefined as string[] | undefined }))

vi.mock('../../../components/WorkflowForm', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef(({ onSubmit }: any, ref) => {
      useImperativeHandle(ref, () => ({
        save: () => onSubmit({ name: 'wf', conversation_starters: formState.starters }),
      }))
      return <div data-testid="workflow-form" />
    }),
  }
})

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: { getWorkflow: vi.fn() },
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: vi.fn(() => ({
    currentRoute: {
      value: {
        params: { id: 'test-id' },
      },
    },
    replace: vi.fn(),
  })),
}))

vi.mock('@/store/workflows', () => ({
  workflowsStore: {
    updateWorkflow: vi.fn(),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
  },
}))

const mockWorkflow: Workflow = {
  id: 'workflow-123',
  name: 'Test Workflow',
  yaml_config: 'test: config',
} as Workflow

const renderWithProvider = (ui: React.ReactElement) => {
  return render(<UnsavedChangesProvider>{ui}</UnsavedChangesProvider>)
}

describe('WorkflowExecutionConfigForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders form header', () => {
    renderWithProvider(<WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={vi.fn()} />)

    expect(screen.getByText('Edit Workflow')).toBeInTheDocument()
  })

  it('renders Cancel button', () => {
    renderWithProvider(<WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={vi.fn()} />)

    expect(screen.getByText('Cancel')).toBeInTheDocument()
  })

  it('renders Update button', () => {
    renderWithProvider(<WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={vi.fn()} />)

    expect(screen.getByText('Update')).toBeInTheDocument()
  })

  it('calls onCancel when Cancel button is clicked', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()

    renderWithProvider(<WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={onCancel} />)

    await user.click(screen.getByText('Cancel'))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('has proper button layout', () => {
    const { container } = renderWithProvider(
      <WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={vi.fn()} />
    )

    const buttonContainer = container.querySelector('.flex.gap-3')
    expect(buttonContainer).toBeInTheDocument()
  })

  const submitStarters = async (starters: string[] | undefined, loaded?: string[]) => {
    const user = userEvent.setup()
    formState.starters = starters
    vi.mocked(workflowsStore.updateWorkflow).mockResolvedValue(undefined as any)

    renderWithProvider(
      <WorkflowExecutionConfigForm
        workflow={{ ...mockWorkflow, conversation_starters: loaded }}
        onCancel={vi.fn()}
      />
    )
    await user.click(screen.getByText('Update'))

    await waitFor(() => expect(workflowsStore.updateWorkflow).toHaveBeenCalled())
    formState.starters = undefined
    return vi.mocked(workflowsStore.updateWorkflow).mock.calls[0][1]
  }

  it.each([
    [['  Hello  ', ''], ['Hello']],
    [[''], []],
    [undefined, []],
  ])('sends mapped conversation_starters for %j', async (starters, expected) => {
    expect(await submitStarters(starters, ['Old'])).toMatchObject({
      conversation_starters: expected,
    })
  })

  it('omits starters left as loaded, so a stale form keeps the stored list', async () => {
    const payload = await submitStarters(['Old', ''], ['Old'])
    expect(payload).not.toHaveProperty('conversation_starters')
    expect(payload).toMatchObject({ name: 'wf' })
  })

  it('omits the untouched placeholder of a workflow without starters', async () => {
    expect(await submitStarters([''])).not.toHaveProperty('conversation_starters')
  })

  it('renders with proper structure', () => {
    const { container } = renderWithProvider(
      <WorkflowExecutionConfigForm workflow={mockWorkflow} onCancel={vi.fn()} />
    )

    expect(container.firstChild).toBeInTheDocument()
  })
})
