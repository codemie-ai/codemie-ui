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

import PluginToolkit from '../PluginToolkit'

vi.mock('@/store/assistants', () => ({
  assistantsStore: { getPluginTools: vi.fn(() => Promise.resolve([])) },
}))

// Renders the real disabled state plus a button that forces onChange, so the handler guard
// (not the disabled attribute) is what is exercised.
vi.mock('@/components/form/Checkbox', () => ({
  Checkbox: ({ label, disabled, checked, onChange }: any) => (
    <div>
      <span>{label}</span>
      <input type="checkbox" aria-label={label} disabled={disabled} checked={!!checked} readOnly />
      <button type="button" data-testid={`force-${label}`} onClick={onChange}>
        force
      </button>
    </div>
  ),
}))

vi.mock('../IntegrationSelector', () => ({
  default: ({ onChange }: { onChange: (s?: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ id: 's1' })}>
      integration
    </button>
  ),
}))

const useAll = { name: 'Plugin', label: 'Plugin', description: 'all' }
const toolA = { name: 'toolA', label: 'Tool A', description: '' }
const toolkit = {
  toolkit: 'Plugin',
  label: 'Plugin',
  settings_config: true,
  tools: [useAll, toolA],
} as never

const renderPlugin = (smartToolsEnabled: boolean, singleToolSelection = false) => {
  const props = {
    onToolkitsChange: vi.fn(),
    updateToolSetting: vi.fn(),
    updateToolkitSetting: vi.fn(),
  }
  render(
    <PluginToolkit
      toolkit={toolkit}
      selectedToolkits={[{ ...(toolkit as object), tools: [toolA] } as never]}
      settings={{}}
      onAddSettingClick={vi.fn()}
      smartToolsEnabled={smartToolsEnabled}
      singleToolSelection={singleToolSelection}
      {...props}
    />
  )
  return props
}

describe('PluginToolkit — Smart Tools handlers', () => {
  afterEach(cleanup)

  it('never writes picks from the use-all checkbox in smart mode', () => {
    const props = renderPlugin(true)
    fireEvent.click(screen.getByTestId('force-Use available tools'))
    expect(props.onToolkitsChange).not.toHaveBeenCalled()
  })

  it('never writes picks from tool checkboxes in smart mode', async () => {
    const props = renderPlugin(true)
    fireEvent.click(screen.getByText('Load tools'))
    fireEvent.click(await screen.findByTestId('force-Tool A'))
    expect(props.onToolkitsChange).not.toHaveBeenCalled()
  })

  it('never writes picks in single-selection mode in smart mode', async () => {
    const props = renderPlugin(true, true)
    fireEvent.click(screen.getByText('Load tools'))
    fireEvent.click(await screen.findByTestId('force-Tool A'))
    expect(props.onToolkitsChange).not.toHaveBeenCalled()
  })

  it('writes picks when smart mode is off', () => {
    const props = renderPlugin(false)
    fireEvent.click(screen.getByTestId('force-Use available tools'))
    expect(props.onToolkitsChange).toHaveBeenCalled()
  })

  it('still re-syncs the credential in smart mode', () => {
    const props = renderPlugin(true)
    fireEvent.click(screen.getByText('integration'))
    expect(props.updateToolkitSetting).toHaveBeenCalled()
  })
})
