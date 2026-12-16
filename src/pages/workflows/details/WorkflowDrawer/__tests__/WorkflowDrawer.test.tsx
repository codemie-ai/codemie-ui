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
import { describe, expect, it, vi } from 'vitest'

import type { WorkflowExecutionStatus } from '@/types/entity'

import WorkflowDrawer from '../WorkflowDrawer'

const context = vi.hoisted(() => ({ executionStatus: 'RECOVERING' as string, workflowId: 'wf' }))
vi.mock('../../hooks/useExecutionsContext', () => ({ default: () => context }))
vi.mock('../WorkflowDrawerHeader/WorkflowDrawerHeader', () => ({ default: () => null }))
vi.mock('../WorkflowDrawerState/WorkflowDrawerState', () => ({
  default: () => <div>State details</div>,
}))
vi.mock('../WorkflowDrawerList/WorkflowDrawerList', () => ({
  default: ({ states }: { states: unknown[] }) => <div>States: {states.length}</div>,
}))
vi.mock('../../../components/RunChatButton', () => ({ default: () => <button>Run chat</button> }))
vi.mock('../../../components/RunWorkflowButton', () => ({
  default: () => <button>Run workflow</button>,
}))

describe('active workflow drawer', () => {
  it.each(['RECOVERING', 'NEEDS_TRIAGE'] as WorkflowExecutionStatus[])(
    'keeps %s states visible while refreshing',
    (status) => {
      context.executionStatus = status
      render(
        <WorkflowDrawer
          expanded
          onExpandedChange={vi.fn()}
          stateId={null}
          onSelectedStateIdChange={vi.fn()}
          isLoading
          refreshOutputKey={0}
          states={[{ id: 's', name: 'step', status } as any]}
        />
      )
      expect(screen.getByText('States: 1')).toBeInTheDocument()
      expect(screen.getByText('State details')).toBeInTheDocument()
    }
  )
  it.each(['RECOVERING', 'NEEDS_TRIAGE'] as WorkflowExecutionStatus[])(
    'does not claim %s execution is absent when states are empty',
    (status) => {
      context.executionStatus = status
      render(
        <WorkflowDrawer
          expanded
          onExpandedChange={vi.fn()}
          stateId={null}
          onSelectedStateIdChange={vi.fn()}
          isLoading={false}
          refreshOutputKey={0}
          states={[]}
        />
      )
      expect(screen.queryByText("You don't have any executions yet")).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Run chat' })).not.toBeInTheDocument()
    }
  )
})

describe('existing workflow drawer statuses', () => {
  const renderDrawer = (isLoading: boolean, states: unknown[]) =>
    render(
      <WorkflowDrawer
        expanded
        onExpandedChange={vi.fn()}
        stateId={null}
        onSelectedStateIdChange={vi.fn()}
        isLoading={isLoading}
        refreshOutputKey={0}
        states={states as any}
      />
    )

  it('keeps In Progress states visible while loading', () => {
    context.executionStatus = 'In Progress'
    renderDrawer(true, [{ id: 's', name: 'step', status: 'In Progress' }])
    expect(screen.getByText('States: 1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading')).not.toBeInTheDocument()
  })

  it('shows a spinner for Succeeded while loading', () => {
    context.executionStatus = 'Succeeded'
    renderDrawer(true, [{ id: 's', name: 'step', status: 'Succeeded' }])
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    expect(screen.queryByText('States: 1')).not.toBeInTheDocument()
  })

  it('shows the empty state for Succeeded with no states', () => {
    context.executionStatus = 'Succeeded'
    renderDrawer(false, [])
    expect(screen.getByText("You don't have any executions yet")).toBeInTheDocument()
  })
})
