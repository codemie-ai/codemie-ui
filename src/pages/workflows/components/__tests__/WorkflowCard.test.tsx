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

import WorkflowCard, { Workflow } from '../WorkflowCard'

// `@/router` pulls in the entire page tree (including katas -> MarkdownEditor ->
// react-syntax-highlighter, which crashes under this environment's ESM/CJS setup).
// It's only reachable transitively via useVueRouter.tsx; stub it directly so this
// test's module graph never touches that unrelated chain.

vi.mock('../WorkflowActions', () => ({
  default: () => null,
}))

vi.mock('../../details/popups/WorkflowStartExecutionPopup', () => ({
  default: () => null,
}))

const makeWorkflow = (overrides: Partial<Workflow> = {}): Workflow => ({
  id: '1',
  slug: 'test-workflow',
  name: 'Branch Comparison Workflow',
  description: 'Compares two branches',
  created_by: { name: 'Jane Doe' },
  ...overrides,
})

describe('WorkflowCard', () => {
  it('renders the workflow name as a level-3 heading', () => {
    render(<WorkflowCard workflow={makeWorkflow()} isTemplate />)

    const heading = screen.getByRole('heading', { level: 3, name: 'Branch Comparison Workflow' })
    expect(heading).toBeInTheDocument()
  })

  it('does not render sharing status when isTemplate is true and shared', () => {
    render(<WorkflowCard workflow={makeWorkflow({ shared: true })} isTemplate />)
    expect(screen.queryByText('Shared with Project')).not.toBeInTheDocument()
  })

  it('does not render sharing status when isTemplate is true and not shared', () => {
    render(<WorkflowCard workflow={makeWorkflow({ shared: false })} isTemplate />)
    expect(screen.queryByText('Not shared')).not.toBeInTheDocument()
  })

  it('renders sharing status when isTemplate is false', () => {
    render(<WorkflowCard workflow={makeWorkflow({ shared: true })} />)
    expect(screen.getByText('Shared with Project')).toBeInTheDocument()
  })

  describe('uses label', () => {
    const renderGlobal = (unique_users_count?: number) =>
      render(<WorkflowCard workflow={makeWorkflow({ is_global: true, unique_users_count })} />)

    it('shows the compact caption with the exact count in aria-label and tooltip', () => {
      renderGlobal(1200)

      expect(screen.getByText('1.2K uses')).toBeInTheDocument()
      const label = screen.getByLabelText('1,200 total uses')
      expect(label).toHaveAttribute('data-tooltip-content', '1,200 total uses')
    })

    it('shows plural wording for a small count', () => {
      renderGlobal(5)

      expect(screen.getByText('5 uses')).toBeInTheDocument()
      expect(screen.getByLabelText('5 total uses')).toBeInTheDocument()
    })

    it('shows singular wording for one use', () => {
      renderGlobal(1)

      expect(screen.getByText('1 use')).toBeInTheDocument()
      expect(screen.getByLabelText('1 total use')).toBeInTheDocument()
    })

    it('shows zero uses for a count of 0', () => {
      renderGlobal(0)

      expect(screen.getByText('0 uses')).toBeInTheDocument()
      expect(screen.getByLabelText('0 total uses')).toBeInTheDocument()
    })

    it('shows "0 uses" when the count is missing', () => {
      renderGlobal()

      expect(screen.getByText('0 uses')).toBeInTheDocument()
    })

    it('shows no uses label for a non-global workflow', () => {
      render(<WorkflowCard workflow={makeWorkflow({ is_global: false, unique_users_count: 7 })} />)

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByText(/^\d+ uses?$/)).not.toBeInTheDocument()
    })
  })
})
