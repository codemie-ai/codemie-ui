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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'
import type { AssistantToolkit, Tool } from '@/types/entity/assistant'

import ToolsConfiguration, { SECTION } from '../Toolkits/ToolsConfiguration'

vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useFeatureFlags')>()),
  useMcpEnabled: () => [false],
}))

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    attemptFormClose: vi.fn(),
    unblockTransition: vi.fn(),
    blockTransition: vi.fn(),
  }),
}))

const searchTool: Tool = {
  name: 'search_tool',
  label: 'Search tool',
  settings_config: false,
  tool: null,
}

const otherTool: Tool = {
  name: 'other_tool',
  label: 'Other tool',
  settings_config: false,
  tool: null,
}

const searchToolkit: AssistantToolkit = {
  toolkit: 'search' as AssistantToolkit['toolkit'],
  label: 'Search',
  tools: [searchTool, otherTool],
  settings_config: false,
  is_external: false,
}

const renderConfig = (props: { smartToolsEnabled?: boolean; toolkits?: AssistantToolkit[] }) => {
  const onToolkitsChange = vi.fn()
  const element = (smartToolsEnabled?: boolean) => (
    <ToolsConfiguration
      toolkits={props.toolkits ?? []}
      mcpServers={[]}
      onToolkitsChange={onToolkitsChange}
      onMcpServersChange={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
      showExternalTools={false}
      showMcpServers={false}
      showWrapper={false}
      defaultOpenSection={SECTION.TOOLS}
      smartToolsEnabled={smartToolsEnabled}
    />
  )
  const { rerender } = render(element(props.smartToolsEnabled))
  return { onToolkitsChange, setSmartToolsEnabled: (value: boolean) => rerender(element(value)) }
}

describe('ToolsConfiguration — Smart Tools mode', () => {
  beforeEach(() => {
    assistantsStore.availableToolkits = [searchToolkit]
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue(undefined)
  })

  // Scenario 4: OFF-mode characterization. Locks the manual-selection baseline.
  it('Scenario 4: preserves manual selection behavior when smart mode is OFF', async () => {
    const { onToolkitsChange } = renderConfig({ smartToolsEnabled: false })

    fireEvent.click(await screen.findByRole('checkbox', { name: /Search tool/i }))

    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({ toolkit: 'search', tools: [searchTool] }),
    ])
  })

  // Scenario 3: manual toggles are ignored in smart mode.
  it('Scenario 3: ignores manual tool toggles in smart mode', async () => {
    const { onToolkitsChange } = renderConfig({
      smartToolsEnabled: true,
      toolkits: [{ ...searchToolkit, tools: [searchTool] }],
    })

    const toolCheckbox = await screen.findByRole('checkbox', { name: /Other tool/i })
    expect(toolCheckbox).toBeDisabled()
    fireEvent.click(toolCheckbox)

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })

  // Scenario 2: the single-tool limit is a workflow-only layout; assistant smart mode must not apply it.
  it('Scenario 2: applies no legacy selection limit in smart mode', async () => {
    renderConfig({ smartToolsEnabled: true })

    expect(await screen.findByRole('checkbox', { name: /Select all/i })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Search tool/i })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Other tool/i })).toBeInTheDocument()
  })

  it('disables select-all in smart mode', async () => {
    renderConfig({ smartToolsEnabled: true })

    expect(await screen.findByRole('checkbox', { name: /Select all/i })).toBeDisabled()
  })

  it('shows copy stating Core and Git picks are not used while MCP picks still limit tools in smart mode', async () => {
    renderConfig({ smartToolsEnabled: true })

    expect(
      await screen.findByText(/core and git tool picks are not used to choose tools/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /mcp tool picks stay editable: only the tools you pick from an mcp server can run/i
      )
    ).toBeInTheDocument()
  })

  it('describes relevance narrowing with a fallback and no tool-count threshold in the info line', async () => {
    renderConfig({ smartToolsEnabled: true })

    expect(
      await screen.findByText(/narrows to the tools it finds relevant for each request/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/if none are found, the configured tools are used/i)
    ).toBeInTheDocument()
    expect(screen.queryByText(/enough tools/i)).toBeNull()
    expect(screen.queryByText(/fewer tools/i)).toBeNull()
  })

  // Scenario 4: turning Smart Tools off again hands control back without touching the selection.
  it('re-enables the manual controls after Smart Tools is turned off again', async () => {
    const { onToolkitsChange, setSmartToolsEnabled } = renderConfig({
      smartToolsEnabled: true,
      toolkits: [{ ...searchToolkit, tools: [searchTool] }],
    })

    const otherCheckbox = await screen.findByRole('checkbox', { name: /Other tool/i })
    expect(otherCheckbox).toBeDisabled()

    setSmartToolsEnabled(false)

    expect(screen.getByRole('checkbox', { name: /Other tool/i })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Other tool/i }))
    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({ toolkit: 'search', tools: [searchTool, otherTool] }),
    ])
  })
})
