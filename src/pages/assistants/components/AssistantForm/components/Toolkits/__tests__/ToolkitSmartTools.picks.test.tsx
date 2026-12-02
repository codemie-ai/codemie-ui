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
import { afterEach, describe, expect, it, vi } from 'vitest'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const tool = { name: 'generic_jira_tool', label: 'Generic Jira', settings_config: true }
const pin = { id: 'int-1', alias: 'My Jira', setting_type: 'USER' }

// Stand-ins that expose onChange, so the wiring from a pick to the setting updaters is observed.
vi.mock('../IntegrationSelectDropdown', () => ({
  IntegrationSelectDropdown: ({ onChange }: { onChange: (s: unknown) => void }) => (
    <button type="button" data-testid="tool-pick" onClick={() => onChange(pin)}>
      pick
    </button>
  ),
}))

vi.mock('../IntegrationSelector', () => ({
  default: ({ onChange }: { onChange: (s: unknown) => void }) => (
    <button type="button" data-testid="toolkit-pick" onClick={() => onChange(pin)}>
      pick
    </button>
  ),
}))

const toolkit = {
  toolkit: 'Project Management',
  label: 'Project Management',
  tools: [tool],
  settings_config: true,
} as never

const renderToolkit = (smartToolsEnabled: boolean) => {
  const toggleTool = vi.fn()
  const toggleAllTools = vi.fn()
  const updateToolkitSetting = vi.fn()
  const updateToolSetting = vi.fn()
  render(
    <Toolkit
      toolkit={toolkit}
      settings={{ jira: [pin] } as never}
      selectedToolkits={[
        {
          toolkit: 'Project Management',
          settings: pin,
          tools: [{ ...tool, settings: pin }],
        } as never,
      ]}
      toggleTool={toggleTool}
      toggleAllTools={toggleAllTools}
      updateToolSetting={updateToolSetting}
      updateToolkitSetting={updateToolkitSetting}
      onAddSettingClick={vi.fn()}
      smartToolsEnabled={smartToolsEnabled}
    />
  )
  return { toggleTool, toggleAllTools, updateToolkitSetting, updateToolSetting }
}

describe('author Toolkit — checkboxes and picks in Smart Tools mode (CR-002)', () => {
  afterEach(cleanup)

  it('disables select-all and the tool checkbox while Smart Tools is on', () => {
    const { toggleTool, toggleAllTools } = renderToolkit(true)

    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes.length).toBeGreaterThan(0)
    checkboxes.forEach((checkbox) => {
      expect(checkbox).toBeDisabled()
      fireEvent.click(checkbox)
    })

    expect(toggleTool).not.toHaveBeenCalled()
    expect(toggleAllTools).not.toHaveBeenCalled()
  })

  it('keeps the checkboxes enabled when Smart Tools is off', () => {
    renderToolkit(false)

    screen.getAllByRole('checkbox').forEach((checkbox) => expect(checkbox).toBeEnabled())
  })

  it('still routes a tool integration pick to the setting updater while Smart Tools is on', () => {
    const { updateToolSetting } = renderToolkit(true)

    fireEvent.click(screen.getByTestId('tool-pick'))

    expect(updateToolSetting).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      pin,
      expect.objectContaining({ recordAutoLookup: true })
    )
  })

  it('still routes a toolkit integration pick to the setting updater while Smart Tools is on', () => {
    const { updateToolkitSetting } = renderToolkit(true)

    fireEvent.click(screen.getByTestId('toolkit-pick'))

    expect(updateToolkitSetting).toHaveBeenCalledWith(
      expect.anything(),
      pin,
      expect.objectContaining({ recordAutoLookup: true })
    )
  })
})
