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

import { MCP_COUNT_VISIBILITY_NOTE } from '@/constants/mcp'
import { MCPConfig } from '@/types/entity/mcp'

import MCPResourceCounters from '../MCPResourceCounters'

vi.mock('@/assets/icons/assistant-alt.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/workflow.svg?react', () => ({ default: () => <span /> }))

// Mirrors production's route-name path mapping and query serialization, so the
// link-href assertions below reflect what the app actually builds.
vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    resolve: ({ name, query }: { name: string; query?: Record<string, unknown> }) => {
      const searchParamsString = new URLSearchParams(
        Object.entries(query ?? {}).flatMap(([key, value]) =>
          Array.isArray(value) ? value.map((item) => [key, String(item)]) : [[key, String(value)]]
        )
      ).toString()
      const path = name === 'skills-project' ? '/skills/project' : `/${name}`
      return { href: path, path, fullPath: path, searchParamsString }
    },
    currentRoute: { value: { query: {}, path: '/' } },
  }),
}))

const makeConfig = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'mcp-1',
    name: 'My MCP Server',
    linked_assistants_count: 0,
    linked_skills_count: 0,
    linked_workflows_count: 0,
    ...overrides,
  } as unknown as MCPConfig)

const badge = (name: string) => screen.getByLabelText(new RegExp(`^${name}`))

const LABELS = ['Assistants', 'Skills', 'Workflows']

describe('MCPResourceCounters', () => {
  it('renders Assistants, Skills and Workflows badges', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters config={makeConfig()} />
      </MemoryRouter>
    )

    LABELS.forEach((label) => expect(badge(label)).toBeInTheDocument())
  })

  it('shows distinct counts 1/2/3 under Assistants/Skills/Workflows', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters
          config={makeConfig({
            linked_assistants_count: 1,
            linked_skills_count: 2,
            linked_workflows_count: 3,
          })}
        />
      </MemoryRouter>
    )

    expect(within(badge('Assistants')).getByText('1')).toBeInTheDocument()
    expect(within(badge('Skills')).getByText('2')).toBeInTheDocument()
    expect(within(badge('Workflows')).getByText('3')).toBeInTheDocument()
  })

  it('renders a single dash and no badges when the count fields are missing', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters config={{ id: 'mcp-1', name: 'My MCP Server' } as MCPConfig} />
      </MemoryRouter>
    )

    expect(screen.getAllByText('—')).toHaveLength(1)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows a dash, not 0, for one missing count', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters config={makeConfig({ linked_skills_count: undefined })} />
      </MemoryRouter>
    )

    expect(within(badge('Skills')).getByText('—')).toBeInTheDocument()
    expect(badge('Skills')).toHaveAttribute('data-tooltip-content', 'Skills')
  })

  it('renders explicit 0 counts and keeps other counts attributed', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters
          config={makeConfig({ linked_assistants_count: 0, linked_skills_count: 5 })}
        />
      </MemoryRouter>
    )

    expect(within(badge('Assistants')).getByText('0')).toBeInTheDocument()
    expect(within(badge('Skills')).getByText('5')).toBeInTheDocument()
    expect(within(badge('Workflows')).getByText('0')).toBeInTheDocument()
  })

  it('renders the Workflows badge as a link filtered to this MCP catalog entry', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters config={makeConfig()} />
      </MemoryRouter>
    )

    const workflowsLink = badge('Workflows')
    expect(workflowsLink.tagName).toBe('A')
    expect(workflowsLink).toHaveAttribute(
      'href',
      '/workflows-all?mcp_config_ids=mcp-1&filters_only=true'
    )
  })

  it('renders Skills badge as a link to Skills management and Assistants badge to its list, both filtered by this MCP id', () => {
    render(
      <MemoryRouter>
        <MCPResourceCounters config={makeConfig({ id: 'mcp-42' })} />
      </MemoryRouter>
    )

    const skillsLink = badge('Skills')
    expect(skillsLink.tagName).toBe('A')
    expect(skillsLink).toHaveAttribute('href', expect.stringContaining('/skills/project'))
    expect(skillsLink).toHaveAttribute('href', expect.stringContaining('mcp_config_ids=mcp-42'))
    const assistantsLink = badge('Assistants')
    expect(assistantsLink.tagName).toBe('A')
    expect(assistantsLink).toHaveAttribute('href', expect.stringContaining('/assistants-project'))
    expect(assistantsLink).toHaveAttribute('href', expect.stringContaining('mcp_config_ids=mcp-42'))
    const workflowsLink = badge('Workflows')
    expect(workflowsLink.tagName).toBe('A')
    expect(workflowsLink).toHaveAttribute('href', expect.stringContaining('/workflows-all'))
    expect(workflowsLink).toHaveAttribute('href', expect.stringContaining('mcp_config_ids=mcp-42'))
    ;[skillsLink, assistantsLink, workflowsLink].forEach((link) =>
      expect(link).toHaveAttribute('href', expect.stringContaining('filters_only=true'))
    )
  })
})

describe('MCPResourceCounters nullable counts', () => {
  const renderCounters = (overrides: Record<string, unknown>) =>
    render(
      <MemoryRouter>
        <MCPResourceCounters config={makeConfig(overrides)} />
      </MemoryRouter>
    )

  it('shows a dash for null and 0 for 0', () => {
    renderCounters({
      linked_assistants_count: null,
      linked_skills_count: 0,
      linked_workflows_count: 2,
    })
    expect(within(badge('Assistants')).getByText('—')).toBeInTheDocument()
    expect(within(badge('Skills')).getByText('0')).toBeInTheDocument()
  })

  it('renders a single dash and no badges when all counts are null', () => {
    renderCounters({
      linked_assistants_count: null,
      linked_skills_count: null,
      linked_workflows_count: null,
    })
    expect(screen.getAllByText('—')).toHaveLength(1)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('passes workflows mcp_config_ids as an array query', () => {
    renderCounters({ id: 'mcp-9' })
    expect(badge('Workflows')).toHaveAttribute(
      'href',
      '/workflows-all?mcp_config_ids=mcp-9&filters_only=true'
    )
  })

  it('attaches the visibility note to numeric badges only', () => {
    renderCounters({ linked_assistants_count: null, linked_skills_count: 3 })
    expect(badge('Assistants')).toHaveAttribute('data-tooltip-content', 'Assistants')
    expect(screen.getByLabelText(`Skills: ${MCP_COUNT_VISIBILITY_NOTE}`)).toHaveAttribute(
      'data-tooltip-content',
      `Skills: ${MCP_COUNT_VISIBILITY_NOTE}`
    )
  })
})
