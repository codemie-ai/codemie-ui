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
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, it, expect, vi } from 'vitest'

import { MCPConfig } from '@/types/entity/mcp'

import { createColumnRenderers } from '../columnRenderers'

vi.mock('@/assets/icons/assistant-alt.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/workflow.svg?react', () => ({ default: () => <span /> }))
vi.mock('../../components/MCPServerActions', () => ({ default: () => null }))

const renderers = createColumnRenderers({
  handleEditServer: vi.fn(),
  handleDeleteServer: vi.fn(),
  handleViewDetails: vi.fn(),
  onCloneClick: vi.fn(),
  canClone: true,
  activeCloneId: null,
  onTest: vi.fn(),
  isTesting: vi.fn().mockReturnValue(false),
})

const makeItem = (overrides: Record<string, unknown> = {}) =>
  ({ id: 'mcp-1', name: 'My MCP Server', ...overrides } as unknown as MCPConfig)

describe('createColumnRenderers assignments', () => {
  it('assignments renderer shows row counts 4/5/6', () => {
    const item = makeItem({
      linked_assistants_count: 4,
      linked_skills_count: 5,
      linked_workflows_count: 6,
    })

    render(<MemoryRouter>{renderers.assignments(item)}</MemoryRouter>)

    expect(within(screen.getByLabelText(/^Assistants/)).getByText('4')).toBeInTheDocument()
    expect(within(screen.getByLabelText(/^Skills/)).getByText('5')).toBeInTheDocument()
    expect(within(screen.getByLabelText(/^Workflows/)).getByText('6')).toBeInTheDocument()
  })

  it('shows a single dash when count fields are missing', () => {
    render(<MemoryRouter>{renderers.assignments(makeItem())}</MemoryRouter>)

    expect(screen.getAllByText('—')).toHaveLength(1)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('createColumnRenderers shared badges', () => {
  it('is_active renders Active/Inactive as semibold dotted badges without role=status', () => {
    const { container, unmount } = render(renderers.is_active(makeItem({ is_active: true })))
    expect(screen.getByText('Active')).toHaveClass(
      'font-semibold',
      '!text-xs-1',
      'bg-success-secondary'
    )
    expect(container.querySelector(String.raw`.w-\[7px\]`)).not.toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    unmount()

    const second = render(renderers.is_active(makeItem({ is_active: false })))
    expect(screen.getByText('Inactive')).toHaveClass('font-semibold', 'bg-not-started-tertiary')
    expect(second.container.querySelector(String.raw`.w-\[7px\]`)).not.toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('is_public renders Public/Private as dotless badges without role=status', () => {
    const { container, unmount } = render(renderers.is_public(makeItem({ is_public: true })))
    expect(screen.getByText('Public')).toBeInTheDocument()
    expect(screen.getByText('Public')).toHaveClass('bg-aborted-tertiary', '!text-xs-1')
    expect(container.querySelector(String.raw`.w-\[7px\]`)).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    unmount()

    const second = render(renderers.is_public(makeItem({ is_public: false })))
    expect(screen.getByText('Private')).toHaveClass('bg-not-started-tertiary')
    expect(second.container.querySelector(String.raw`.w-\[7px\]`)).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('categories renders every label in a wrapping container', () => {
    const { container } = render(renderers.categories(makeItem({ categories: ['a', 'b'] })))
    expect(screen.getByText('a')).toBeInTheDocument()
    expect(screen.getByText('b')).toBeInTheDocument()
    expect(container.firstElementChild).toHaveClass('flex-wrap')
  })

  it.each([[[]], [undefined]])('categories renders an empty cell for %j', (categories) => {
    const { container } = render(renderers.categories(makeItem({ categories })))
    expect(container.textContent).toBe('')
    expect(container.firstElementChild?.children).toHaveLength(0)
  })

  it('does not use the in-progress blue chip classes', () => {
    const { container } = render(
      <div>
        {renderers.categories(makeItem({ categories: ['a'] }))}
        {renderers.is_public(makeItem({ is_public: true }))}
        {renderers.is_active(makeItem({ is_active: true }))}
      </div>
    )
    expect(container.innerHTML).not.toContain('bg-in-progress-tertiary')
  })
})
