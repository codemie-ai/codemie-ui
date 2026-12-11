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
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { settingsStore } from '@/store/settings'
import { Assistant } from '@/types/entity/assistant'
import type { PublicHostGroup } from '@/types/entity/codeminion'

import CodeMinionDetails, { CodeMinionSidebarSections } from '../CodeMinionDetails'

const mockHook = vi.fn()
vi.mock('@/pages/assistants/components/AssistantForm/CodeMinion/usePublicHostGroups', () => ({
  usePublicHostGroups: () => mockHook(),
}))

const groups: PublicHostGroup[] = [
  { id: 'npm', label: 'npm registry', hosts: ['registry.npmjs.org'], available: true },
  { id: 'pypi', label: 'PyPI', hosts: ['pypi.org'], available: true },
  { id: 'old', label: 'Old', hosts: ['old.example.com'], available: false },
]

const withHosts = (setup: string[], work: string[]) => {
  const base = assistant('npm ci')
  return {
    ...base,
    codeminion: { ...base.codeminion, public_hosts: { setup, work } },
  } as unknown as Assistant
}

const assistant = (setup_script: string | null) =>
  ({
    id: 'a1',
    codeminion: {
      agent: 'claude-code',
      repositories: [{ url: 'https://g/app.git' }],
      integrations: [],
      setup_integrations: [],
      plugins: [],
      setup_script,
    },
  } as unknown as Assistant)

describe('CodeMinionDetails', () => {
  beforeEach(() => {
    mockHook.mockReturnValue({ groups, loading: false, error: false })
    vi.spyOn(settingsStore, 'indexSettings').mockResolvedValue(settingsStore.settings)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows the setup script as a code block with a Copy button, as chat code blocks are', () => {
    const { container } = render(<CodeMinionDetails assistant={assistant('npm ci\nnpm test')} />)

    expect(container.querySelector('code')?.textContent).toContain('npm ci')
    expect(screen.getByRole('button', { name: /copy/i })).toBeInTheDocument()
  })

  it('renders the approval headline and property in the outgoing requests wording', () => {
    const base = assistant('npm ci')
    render(
      <CodeMinionSidebarSections
        assistant={
          {
            ...base,
            tool_permissions: { tool_call_policy: 'approve_for_me' },
          } as unknown as Assistant
        }
      />
    )
    expect(screen.getByText('APPROVAL OF OUTGOING REQUESTS')).toBeInTheDocument()
    expect(screen.getByText('Outgoing requests:')).toBeInTheDocument()
    expect(screen.getByText('Guarded')).toBeInTheDocument()
    expect(screen.queryByText('TOOL PERMISSIONS')).toBeNull()
    expect(screen.queryByText('Tool calls:')).toBeNull()
  })

  it('says there is no setup script when there is none', () => {
    render(<CodeMinionDetails assistant={assistant(null)} />)

    expect(screen.getByText('No setup script')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /copy/i })).toBeNull()
  })

  it('lists only what an assistant does not have, in the form order: agent, plugins, repositories, setup', () => {
    render(<CodeMinionDetails assistant={assistant('npm ci')} />)
    expect(screen.queryByText('Agent integrations')).toBeNull()
    expect(screen.queryByText('Tool call policy')).toBeNull()
    const labels = [
      'Agent',
      'Claude Code plugins',
      'Repositories',
      'Setup integrations',
      'Setup script',
      'Public hosts',
    ]
    const text = document.body.textContent ?? ''
    const positions = labels.map((label) => text.indexOf(label))
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  describe('public hosts', () => {
    const phase = (name: string) => screen.getByRole('group', { name })

    it('lists selected groups by label per phase', () => {
      render(<CodeMinionDetails assistant={withHosts(['npm'], ['pypi'])} />)

      expect(within(phase('Public hosts for Setup')).getByText('npm registry')).toBeVisible()
      expect(within(phase('Public hosts for Work')).getByText('PyPI')).toBeVisible()
    })

    it('shows ids neutrally while the fetch is pending', () => {
      mockHook.mockReturnValue({ groups: [], loading: true, error: false })
      render(<CodeMinionDetails assistant={withHosts(['npm'], [])} />)

      expect(within(phase('Public hosts for Setup')).getByText('npm')).toBeVisible()
      expect(screen.queryByText(/no longer available/)).toBeNull()
    })

    it('shows ids neutrally when the fetch fails', () => {
      mockHook.mockReturnValue({ groups: [], loading: false, error: true })
      render(<CodeMinionDetails assistant={withHosts([], ['npm'])} />)

      expect(within(phase('Public hosts for Work')).getByText('npm')).toBeVisible()
      expect(screen.queryByText(/no longer available/)).toBeNull()
    })

    it('marks an unresolved id as no longer available after load', () => {
      render(<CodeMinionDetails assistant={withHosts(['old', 'gone'], [])} />)

      expect(screen.getByText('old · no longer available')).toBeVisible()
      expect(screen.getByText('gone · no longer available')).toBeVisible()
    })

    it('shows the no-items message when none are selected', () => {
      render(<CodeMinionDetails assistant={withHosts([], [])} />)

      expect(within(phase('Public hosts for Setup')).getByText('None')).toBeVisible()
      expect(within(phase('Public hosts for Work')).getByText('None')).toBeVisible()
    })

    it('keeps Part order with Public hosts after Setup script', () => {
      render(<CodeMinionDetails assistant={withHosts(['npm'], [])} />)

      const text = document.body.textContent ?? ''
      expect(text.indexOf('Public hosts')).toBeGreaterThan(text.indexOf('Setup script'))
    })
  })
})
