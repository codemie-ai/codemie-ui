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

import { TOOLKITS } from '@/constants/assistants'
import { assistantsStore } from '@/store'
import type { AssistantToolkit, Tool } from '@/types/entity/assistant'

import ExternalToolsSection from '../ExternalToolsSection'

vi.mock('@/components/Accordion', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

// Renders every external toolkit's real content so the Select all tooltip is in the DOM.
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

const makeToolkit = (id: string): AssistantToolkit =>
  ({
    toolkit: id,
    label: id,
    tools: [{ name: `${id}_tool`, label: `${id} tool`, settings_config: false } as Tool],
    settings_config: false,
    is_external: true,
  } as unknown as AssistantToolkit)

const renderSection = () =>
  render(
    <ExternalToolsSection
      toolkits={[]}
      onToolkitsChange={vi.fn()}
      project="proj"
      showNewIntegrationPopup={vi.fn()}
    />
  )

describe('ExternalToolsSection — Select all tooltip for the hidden toolkits', () => {
  beforeEach(() => {
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue(undefined)
  })
  afterEach(cleanup)

  it.each([TOOLKITS.CodeAnalysis, TOOLKITS.CodeExploration])(
    'does not show the Select all tooltip for %s',
    async (id) => {
      assistantsStore.availableToolkits = [makeToolkit(id)]

      renderSection()

      expect(await screen.findByRole('checkbox', { name: /Select all/i })).toBeInTheDocument()
      expect(document.querySelector(`[data-tooltip-content="${SELECT_ALL_TIP}"]`)).toBeNull()
    }
  )
})
