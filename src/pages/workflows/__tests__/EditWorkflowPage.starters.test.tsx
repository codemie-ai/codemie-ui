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

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { workflowsStore } from '@/store/workflows'

vi.mock('@/hooks/useFeatureFlags', () => ({
  useWorkflowAIEnabled: () => [false],
}))

vi.mock('../components/WorkflowsNavigation', () => ({ default: () => null }))
vi.mock('../details/popups/WorkflowStartExecutionPopup', () => ({ default: () => null }))
vi.mock('../components/RefineWorkflowPromptPopup', () => ({ default: () => null }))
vi.mock('../components/WorkflowVersionHistoryPopup', () => ({ default: () => null }))
vi.mock('../components/WorkflowVisualVersionHistoryPopup', () => ({ default: () => null }))
vi.mock('../EditWorkflowHeaderActions', () => ({
  default: ({ onSave }: any) => (
    <button type="button" onClick={onSave}>
      Save
    </button>
  ),
}))
vi.mock('../utils/goBackWorkflows', () => ({
  goBackFromWorkflowEdit: vi.fn(),
  goBackWorkflows: vi.fn(),
}))

const formState = vi.hoisted(() => ({ starters: undefined as string[] | undefined }))

vi.mock('../components/WorkflowForm', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef(({ onSubmit }: any, ref) => {
      useImperativeHandle(ref, () => ({
        validateWorkflow: () => ({ isValid: true }),
        triggerValidation: vi.fn(),
        save: () => onSubmit({ name: 'wf', conversation_starters: formState.starters }),
        getFormValues: () => ({}),
        openIssuesPanel: vi.fn(),
        closeIssuesPanel: vi.fn(),
        clearAllResolvedFields: vi.fn(),
      }))
      return <div data-testid="workflow-form" />
    }),
  }
})

describe('EditWorkflowPage conversation starters payload', () => {
  beforeEach(() => {
    ;(mockRouterState as any).params = { id: 'wf-1' }
    workflowsStore.fetchWorkflow = vi.fn().mockResolvedValue(undefined) as any
    workflowsStore.clearCurrentWorkflow = vi.fn() as any
    workflowsStore.currentWorkflow = {
      id: 'wf-1',
      name: 'wf',
      yaml_config: 'states: []',
      user_abilities: ['read', 'write'],
    } as any
    workflowsStore.currentWorkflowLoading = false
    workflowsStore.updateWorkflow = vi.fn().mockResolvedValue({
      json: () => Promise.resolve({}),
    }) as any
  })

  afterEach(() => {
    cleanup()
    formState.starters = undefined
    ;(mockRouterState as any).params = {}
  })

  const save = async (starters: string[] | undefined, loaded?: string[]) => {
    formState.starters = starters
    ;(workflowsStore.currentWorkflow as any).conversation_starters = loaded
    const { default: EditWorkflowPage } = await import('../EditWorkflowPage')
    render(<EditWorkflowPage />)
    await waitFor(() => expect(screen.getByTestId('workflow-form')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(workflowsStore.updateWorkflow).toHaveBeenCalled())
    return vi.mocked(workflowsStore.updateWorkflow).mock.calls[0][1]
  }

  it('sends [] when the author clears the loaded starters', async () => {
    expect((await save([''], ['Old'])).conversation_starters).toEqual([])
  })

  it('sends the trimmed list when starters are filled', async () => {
    expect((await save(['  Hello  ', ''])).conversation_starters).toEqual(['Hello'])
  })

  it('omits starters left as loaded, so a save from a stale form keeps the stored list', async () => {
    const payload = await save([' Old '], ['Old'])
    expect(payload).not.toHaveProperty('conversation_starters')
    expect(payload).toMatchObject({ name: 'wf' })
  })

  it('compares a second save with what the first one sent, not with the store', async () => {
    await save(['New'], ['Old'])
    // A history refresh brings a list another author saved meanwhile; the form still shows "New".
    ;(workflowsStore.currentWorkflow as any).conversation_starters = ['Theirs']
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(workflowsStore.updateWorkflow).toHaveBeenCalledTimes(2))
    expect(vi.mocked(workflowsStore.updateWorkflow).mock.calls[1][1]).not.toHaveProperty(
      'conversation_starters'
    )
  })
})
