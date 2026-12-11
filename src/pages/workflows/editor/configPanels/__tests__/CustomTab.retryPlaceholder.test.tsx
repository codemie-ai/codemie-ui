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

import { fireEvent, render, screen } from '@testing-library/react'
import { forwardRef, useImperativeHandle } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { CustomNodeType, WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import CustomTab from '../CustomTab'

import type { CustomNodeFormRef } from '../components/CustomNodeForm'

vi.mock('../../hooks/useWorkflowContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useWorkflowContext')>()
  return {
    ...actual,
    useWorkflowContext: vi.fn().mockReturnValue({
      activeIssue: null,
      setActiveIssue: vi.fn(),
      getIssueField: vi.fn().mockReturnValue({
        ref: { current: null },
        fieldError: undefined,
        onChange: vi.fn(),
      }),
      markIssueDirty: vi.fn(),
      issues: [],
    }),
  }
})

vi.mock('../components/CustomNodeForm', () => ({
  default: forwardRef<CustomNodeFormRef>((_props, ref) => {
    useImperativeHandle(ref, () => ({
      getValues: () => ({} as ReturnType<CustomNodeFormRef['getValues']>),
      validate: () => Promise.resolve(true),
      isDirty: () => false,
      reset: vi.fn(),
    }))
    return <div data-testid="custom-node-form" />
  }),
}))

const buildConfig = (maxAttempts?: number): WorkflowConfiguration => ({
  states: [{ id: 'state-1', custom_node_id: 'custom-1' } as any],
  custom_nodes: [{ id: 'custom-1', custom_node_id: CustomNodeType.STATE_PROCESSOR }],
  ...(maxAttempts ? { retry_policy: { max_attempts: maxAttempts } } : {}),
})

const props = {
  project: 'test-project',
  stateId: 'state-1',
  onConfigChange: vi.fn(),
  onClose: vi.fn(),
  onDelete: vi.fn(),
}

describe('CustomTab — Retry Policy Attempts placeholder', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the applied workflow max attempts', () => {
    render(<CustomTab {...props} config={buildConfig(3)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry Policy' }))
    expect(screen.getByLabelText('Attempts')).toHaveAttribute('placeholder', '3')
  })

  it('falls back to the default without a workflow value', () => {
    render(<CustomTab {...props} config={buildConfig()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry Policy' }))
    expect(screen.getByLabelText('Attempts')).toHaveAttribute('placeholder', '10')
  })
})
