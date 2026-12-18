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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'
import type { AssistantToolkit, Tool } from '@/types/entity/assistant'

import AvailableToolsSection, { ToolkitRenderProps } from '../AvailableToolsSection'
import ExternalToolsSection from '../ExternalToolsSection'

vi.mock('@/components/Accordion', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

// Renders every toolkit's real content so the Select all tooltip is in the DOM.
vi.mock('../ToolkitsPanelLayout', () => ({
  default: ({
    filteredToolkits,
    renderContent,
  }: {
    filteredToolkits: AssistantToolkit[]
    renderContent: (tk: AssistantToolkit) => React.ReactNode
  }) => (
    <div>
      {filteredToolkits.map((tk) => (
        <div key={tk.toolkit}>{renderContent(tk)}</div>
      ))}
    </div>
  ),
}))

vi.mock('../ToolkitHeader', () => ({ default: () => null }))
vi.mock('../ToolkitDetailModal', () => ({ default: () => null }))
vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const SELECT_ALL_TIP = 'Select all tools'

const makeToolkit = (id: string, isExternal: boolean): AssistantToolkit =>
  ({
    toolkit: id,
    label: id,
    tools: [{ name: `${id}_tool`, label: `${id} tool`, settings_config: false } as Tool],
    settings_config: false,
    is_external: isExternal,
  } as unknown as AssistantToolkit)

const selectAllTooltipShown = () =>
  document.querySelector(`[data-tooltip-content="${SELECT_ALL_TIP}"]`) !== null

describe('Select all tooltip — removed from every tools section', () => {
  beforeEach(() => {
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue(undefined)
  })
  afterEach(cleanup)

  it('has no tooltip for an external toolkit, keeping the label', async () => {
    assistantsStore.availableToolkits = [makeToolkit('SharePointToolkit', true)]

    render(
      <ExternalToolsSection
        toolkits={[]}
        onToolkitsChange={vi.fn()}
        project="proj"
        showNewIntegrationPopup={vi.fn()}
      />
    )

    expect(await screen.findByRole('checkbox', { name: /Select all/i })).toBeInTheDocument()
    expect(screen.getByText('Select all')).toBeInTheDocument()
    expect(selectAllTooltipShown()).toBe(false)
  })

  it('has no tooltip for an internal CodeAnalysisToolkit rendered through AvailableToolsSection', () => {
    const toolkitRenderProps = {
      settings: {},
      selectedToolkits: [],
      toggleTool: vi.fn(),
      toggleAllTools: vi.fn(),
      updateToolSetting: vi.fn(),
      updateToolkitSetting: vi.fn(),
      updateToolkitAutoLookup: vi.fn(),
      updateToolAutoLookup: vi.fn(),
      singleToolSelection: false,
      onAddSettingClick: vi.fn(),
      onToolkitsChange: vi.fn(),
    } as ToolkitRenderProps

    render(
      <AvailableToolsSection
        internalToolkits={[makeToolkit('CodeAnalysisToolkit', false)]}
        toolkitRenderProps={toolkitRenderProps}
        singleToolSelection={false}
        defaultOpen
      />
    )

    expect(screen.getByRole('checkbox', { name: /Select all/i })).toBeInTheDocument()
    expect(selectAllTooltipShown()).toBe(false)
  })

  it('keeps the Select all checkbox disabled under Smart Tools for CodeAnalysisToolkit', async () => {
    assistantsStore.availableToolkits = [makeToolkit('CodeAnalysisToolkit', true)]

    render(
      <ExternalToolsSection
        toolkits={[]}
        onToolkitsChange={vi.fn()}
        project="proj"
        smartToolsEnabled
        showNewIntegrationPopup={vi.fn()}
      />
    )

    expect(await screen.findByRole('checkbox', { name: /Select all/i })).toBeDisabled()
  })
})
