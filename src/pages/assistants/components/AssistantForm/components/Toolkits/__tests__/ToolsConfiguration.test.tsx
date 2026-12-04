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

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useToolkitGovernanceEnabled } from '@/hooks/useFeatureFlags'
import { settingsStore } from '@/store/settings'
import { AssistantToolkit } from '@/types/entity/assistant'
import api from '@/utils/api'

import { AssistantFormContext } from '../../../AssistantForm'
import ToolsConfiguration from '../ToolsConfiguration'

vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => [true, true],
  useToolkitGovernanceEnabled: vi.fn(() => [false, true]),
}))

const catalogToolkit: AssistantToolkit = {
  toolkit: 'Git' as never,
  label: 'Git',
  settings_config: true,
  is_external: false,
  tools: [{ name: 'clone', label: 'Clone', settings_config: true, tool: undefined }],
}

// ExternalToolsSection derives its own `externalToolkits` from `assistantsStore.availableToolkits`
// (filtered by `is_external`), not from a prop ToolsConfiguration passes down — without an
// external entry in the catalog, ExternalToolsSection returns null on its own regardless of the
// `showExternalTools` gate under test, so the hidden-section assertion below would pass vacuously.
const externalToolkit: AssistantToolkit = {
  toolkit: 'ExternalGit' as never,
  label: 'External Git',
  settings_config: true,
  is_external: true,
  tools: [
    { name: 'external_clone', label: 'External Clone', settings_config: true, tool: undefined },
  ],
}

const codeToolkit: AssistantToolkit = {
  toolkit: 'Code' as never,
  label: 'Code',
  settings_config: false,
  is_external: false,
  tools: [
    { name: 'search_code_repo', label: 'Search code', settings_config: false, tool: undefined },
    {
      name: 'search_code_repo_v2',
      label: 'Search code with filtering',
      settings_config: false,
      tool: undefined,
    },
  ],
}

// Governance holds the selection in the parent; a stateful host lets each click build on the last.
const GovernanceHost = () => {
  const [toolkits, setToolkits] = useState<AssistantToolkit[]>([])

  return (
    <ToolsConfiguration
      mode="governance"
      catalog={[codeToolkit]}
      toolkits={toolkits}
      mcpServers={[]}
      onToolkitsChange={setToolkits}
      onMcpServersChange={vi.fn()}
      showMcpServers={false}
      showExternalTools={false}
      showWrapper={false}
      showNewIntegrationPopup={() => {}}
    />
  )
}

describe('ToolsConfiguration governance mode', () => {
  beforeEach(() => {
    // ToolsConfiguration AND ExternalToolsSection each call assistantsStore.getAssistantToolkits()
    // in their own mount effect, which awaits api.get and then overwrites
    // assistantsStore.availableToolkits with the result — so seeding the store directly here would
    // just get clobbered the instant that fetch resolves. Mocking api.get's resolution is the only
    // seed that survives.
    // mockResolvedValue would answer every api.get call the same way, including
    // settingsStore.indexSettings()'s unrelated 'v1/settings/user/available' call (fired by
    // ToolsConfiguration's own effect) — which would then try to read credential_type off these
    // toolkit fixtures and throw. Branch by URL so only 'v1/assistants/tools' gets the fixture.
    vi.mocked(api.get).mockImplementation(
      (url: string) =>
        Promise.resolve({
          json: () =>
            Promise.resolve(url === 'v1/assistants/tools' ? [catalogToolkit, externalToolkit] : []),
        }) as never
    )
    settingsStore.settings = {}
  })

  afterEach(() => {
    cleanup()
    vi.mocked(useToolkitGovernanceEnabled).mockReturnValue([false, true])
  })

  it('does not misclassify a selected external toolkit as blocked in selection mode', async () => {
    // Regression for a bug where reconcileBlockedToolkits was called with the unfiltered
    // selectedToolkits (including external toolkits) against an internal-only catalog map,
    // so any selected external toolkit was treated as "not approved" and leaked into the
    // internal "Available Tools" section with a false "Blocked by policy" badge.
    vi.mocked(useToolkitGovernanceEnabled).mockReturnValue([true, true])

    render(
      // isChatConfig: true forces ExternalToolsSection's compact single-list rendering
      // instead of its default list+detail split-pane layout, which otherwise renders
      // each toolkit's header twice (list item + detail panel) for an unrelated reason.
      <AssistantFormContext.Provider value={{ project: '', isChatConfig: true }}>
        <ToolsConfiguration
          toolkits={[externalToolkit]}
          mcpServers={[]}
          onToolkitsChange={vi.fn()}
          onMcpServersChange={vi.fn()}
          showNewIntegrationPopup={vi.fn()}
        />
      </AssistantFormContext.Provider>
    )

    await screen.findByText('Tools configuration')
    expect(await screen.findByText('External Tools')).toBeInTheDocument()
    expect(screen.queryByText(/blocked by policy/i)).not.toBeInTheDocument()
    // The external toolkit must render exactly once — inside External Tools — not also
    // leaked into the internal Available Tools section.
    expect(screen.getAllByText('External Git')).toHaveLength(1)
  })

  it('hides MCP and external tools sections when the caller turns them off for governance', async () => {
    render(
      <ToolsConfiguration
        mode="governance"
        toolkits={[]}
        mcpServers={[]}
        onToolkitsChange={vi.fn()}
        onMcpServersChange={vi.fn()}
        showMcpServers={false}
        showExternalTools={false}
        showWrapper={false}
        showNewIntegrationPopup={() => {}}
      />
    )

    // ToolsConfiguration fetches assistantsStore.getAssistantToolkits() on mount and renders
    // <Spinner inline /> while isLoading is true; the mocked promise still resolves over a
    // microtask RTL's synchronous render()/act() does not flush. "Available Tools" is
    // AvailableToolsSection's static, always-rendered title, so waiting for it is the signal
    // that loading has finished and the real tree (not the spinner) is mounted — only then do
    // the negative assertions below actually exercise the gating logic instead of passing
    // vacuously against the spinner.
    await screen.findByText('Available Tools')
    expect(screen.queryByText('External Tools')).not.toBeInTheDocument()
    expect(screen.queryByText(/mcp/i)).not.toBeInTheDocument()
  })

  it('renders in governance mode with a no-op integration popup handler', () => {
    expect(() =>
      render(
        <ToolsConfiguration
          mode="governance"
          toolkits={[]}
          mcpServers={[]}
          onToolkitsChange={vi.fn()}
          onMcpServersChange={vi.fn()}
          showMcpServers={false}
          showExternalTools={false}
          showWrapper={false}
          showNewIntegrationPopup={() => {}}
        />
      )
    ).not.toThrow()
  })

  it('keeps a code-search tool approved when its "with filtering" variant is approved too', async () => {
    // Regression: governance clicks went through toggleToolAndSyncDefaults, which treats the two
    // variants as mutually exclusive (right for one assistant) and removed the first approval.
    render(<GovernanceHost />)

    const plain = await screen.findByRole('checkbox', { name: 'Search code' })
    const filtering = screen.getByRole('checkbox', { name: 'Search code with filtering' })

    await userEvent.click(plain)
    expect(plain).toBeChecked()

    await userEvent.click(filtering)
    expect(filtering).toBeChecked()
    expect(plain).toBeChecked()
  })

  it('still shows external tools and the wrapper in default select mode', async () => {
    render(
      <ToolsConfiguration
        toolkits={[]}
        mcpServers={[]}
        onToolkitsChange={vi.fn()}
        onMcpServersChange={vi.fn()}
        showNewIntegrationPopup={vi.fn()}
      />
    )

    // Same async-mount reason as the governance test above: wait for the post-load title
    // instead of asserting synchronously against the still-loading Spinner. ExternalToolsSection
    // mounts only once ToolsConfiguration's own loading finishes, and then runs its OWN
    // independent fetch-on-mount effect (briefly flipping to its own Spinner before resolving) —
    // so "External Tools" needs its own await too, not a synchronous getByText right after.
    expect(await screen.findByText('Tools configuration')).toBeInTheDocument()
    expect(await screen.findByText('External Tools')).toBeInTheDocument()
  })
})
