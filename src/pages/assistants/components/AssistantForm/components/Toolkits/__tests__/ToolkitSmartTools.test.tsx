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
import { afterEach, describe, expect, it, vi } from 'vitest'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const tool = { name: 'generic_jira_tool', label: 'Generic Jira', settings_config: true }
const pin = { id: 'int-1', alias: 'My Jira', setting_type: 'USER' }

const renderToolkit = (smartToolsEnabled: boolean) => {
  const updateToolkitSetting = vi.fn()
  const updateToolSetting = vi.fn()
  const { container } = render(
    <Toolkit
      toolkit={
        {
          toolkit: 'Project Management',
          label: 'Project Management',
          tools: [tool],
          settings_config: true,
        } as never
      }
      settings={{ jira: [pin] } as never}
      selectedToolkits={[
        {
          toolkit: 'Project Management',
          settings: pin,
          tools: [{ ...tool, settings: pin }],
        } as never,
      ]}
      toggleTool={vi.fn()}
      toggleAllTools={vi.fn()}
      updateToolSetting={updateToolSetting}
      updateToolkitSetting={updateToolkitSetting}
      onAddSettingClick={vi.fn()}
      smartToolsEnabled={smartToolsEnabled}
    />
  )
  return { container, updateToolkitSetting, updateToolSetting }
}

describe('author Toolkit — integration pins while Smart Tools is on (CR-005)', () => {
  afterEach(cleanup)

  it('keeps every integration dropdown editable while Smart Tools is on', () => {
    const { container } = renderToolkit(true)

    const dropdowns = Array.from(container.querySelectorAll('.p-dropdown'))
    expect(dropdowns.length).toBeGreaterThan(0)
    dropdowns.forEach((dropdown) => expect(dropdown.classList.contains('p-disabled')).toBe(false))
  })

  it('keeps the integration dropdowns editable when Smart Tools is off', () => {
    const { container } = renderToolkit(false)

    const dropdowns = Array.from(container.querySelectorAll('.p-dropdown'))
    expect(dropdowns.length).toBeGreaterThan(0)
    dropdowns.forEach((dropdown) => expect(dropdown.classList.contains('p-disabled')).toBe(false))
  })

  it('keeps the automatic-lookup switches frozen while Smart Tools is on', () => {
    renderToolkit(true)

    const switches = screen.getAllByRole('switch')
    expect(switches.length).toBeGreaterThan(0)
    switches.forEach((toggle) => expect(toggle).toBeDisabled())
  })
})
