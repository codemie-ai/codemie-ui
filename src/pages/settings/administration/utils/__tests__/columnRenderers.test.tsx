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
