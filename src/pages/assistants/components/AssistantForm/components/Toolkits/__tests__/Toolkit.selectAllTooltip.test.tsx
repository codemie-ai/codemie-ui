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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AssistantToolkit, Tool } from '@/types/entity/assistant'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const SELECT_ALL_TIP = 'Select all tools'

const tool: Tool = {
  name: 'some_tool',
  label: 'Some tool',
  settings_config: false,
} as Tool

const toolkit = {
  toolkit: 'SomeToolkit',
  label: 'Some Toolkit',
  tools: [tool],
  settings_config: false,
  is_external: false,
} as unknown as AssistantToolkit

const renderToolkit = (hideSelectAllTooltip?: boolean, toggleAllTools = vi.fn()) =>
  render(
    <Toolkit
      toolkit={toolkit}
      selectedToolkits={[]}
      settings={{}}
      toggleTool={vi.fn()}
      toggleAllTools={toggleAllTools}
      updateToolSetting={vi.fn()}
      updateToolkitSetting={vi.fn()}
      onAddSettingClick={vi.fn()}
      hideSelectAllTooltip={hideSelectAllTooltip}
    />
  )

const selectAllTooltipTrigger = () =>
  document.querySelector(`[data-tooltip-content="${SELECT_ALL_TIP}"]`)

describe('Toolkit — Select all tooltip', () => {
  afterEach(cleanup)

  it('shows the Select all tooltip when hideSelectAllTooltip is unset', () => {
    renderToolkit()

    expect(selectAllTooltipTrigger()).not.toBeNull()
  })

  it('shows the Select all tooltip when hideSelectAllTooltip is false', () => {
    renderToolkit(false)

    expect(selectAllTooltipTrigger()).not.toBeNull()
  })

  it('hides the Select all tooltip when hideSelectAllTooltip is true, keeping the checkbox working', async () => {
    const toggleAllTools = vi.fn()
    renderToolkit(true, toggleAllTools)

    expect(selectAllTooltipTrigger()).toBeNull()

    const selectAll = screen.getByRole('checkbox', { name: /Select all/i })
    await userEvent.click(selectAll)

    expect(toggleAllTools).toHaveBeenCalledTimes(1)
  })
})
