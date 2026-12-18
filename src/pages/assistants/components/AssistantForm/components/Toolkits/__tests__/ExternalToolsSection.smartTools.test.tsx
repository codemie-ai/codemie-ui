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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'
import type { AssistantToolkit, Tool } from '@/types/entity/assistant'

import ExternalToolsSection from '../ExternalToolsSection'

vi.mock('@/components/Accordion', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../ToolkitsPanelLayout', () => ({
  default: ({
    filteredToolkits,
    renderContent,
  }: {
    filteredToolkits: AssistantToolkit[]
    renderContent: (tk: AssistantToolkit) => React.ReactNode
  }) => <div>{renderContent(filteredToolkits[0])}</div>,
}))

vi.mock('../ToolkitHeader', () => ({ default: () => null }))
vi.mock('../ToolkitDetailModal', () => ({ default: () => null }))

// Stands in for the leaf Toolkit: exposes the forwarded flag and a real toggle from the hook.
vi.mock('../Toolkit', () => ({
  default: ({ toolkit, toggleTool, smartToolsEnabled }: any) => (
    <button
      type="button"
      data-smart={String(smartToolsEnabled)}
      onClick={() => toggleTool(toolkit, toolkit.tools[0])}
    >
      toggle external tool
    </button>
  ),
}))

const externalTool: Tool = {
  name: 'ext_tool',
  label: 'Ext tool',
  settings_config: false,
  tool: null,
}

const externalToolkit: AssistantToolkit = {
  toolkit: 'ext' as AssistantToolkit['toolkit'],
  label: 'Ext',
  tools: [externalTool],
  settings_config: false,
  is_external: true,
}

const renderSection = (smartToolsEnabled: boolean) => {
  const onToolkitsChange = vi.fn()
  render(
    <ExternalToolsSection
      toolkits={[]}
      onToolkitsChange={onToolkitsChange}
      project="proj"
      smartToolsEnabled={smartToolsEnabled}
      showNewIntegrationPopup={vi.fn()}
    />
  )
  return { onToolkitsChange }
}

describe('ExternalToolsSection — Smart Tools (CR-002)', () => {
  beforeEach(() => {
    assistantsStore.availableToolkits = [externalToolkit]
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue(undefined)
  })
  afterEach(cleanup)

  it('forwards the flag and ignores a forced toggle while Smart Tools is on', async () => {
    const { onToolkitsChange } = renderSection(true)

    const toggle = await screen.findByRole('button', { name: /toggle external tool/i })
    expect(toggle).toHaveAttribute('data-smart', 'true')
    fireEvent.click(toggle)

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })

  it('selects the tool when Smart Tools is off', async () => {
    const { onToolkitsChange } = renderSection(false)

    fireEvent.click(await screen.findByRole('button', { name: /toggle external tool/i }))

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
  })
})
