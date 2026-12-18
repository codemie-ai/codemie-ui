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

import MCPToolsSelectionStep from '../MCPToolkitForm/MCPToolsSelectionStep'

vi.mock('@/store/assistants', () => ({
  assistantsStore: {
    getMcpTools: vi.fn(() =>
      Promise.resolve([
        {
          tools: [
            { name: 'search', label: 'Search', description: '' },
            { name: 'fetch', label: 'Fetch', description: '' },
          ],
        },
      ])
    ),
  },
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

vi.mock('@/hooks/useMCPAuthPrompt', () => ({
  useMCPAuthPrompt: () => ({
    rows: [],
    handleAuthRequiredError: vi.fn(() => Promise.resolve(false)),
    initiate: vi.fn(),
    continue: vi.fn(),
    cancel: vi.fn(),
  }),
}))

const renderStep = (smartToolsEnabled: boolean, onToolsChange = vi.fn(), isEditing = false) =>
  render(
    <MCPToolsSelectionStep
      isEditing={isEditing}
      mcpServer={{ name: 'docs', enabled: true } as never}
      selectedTools={[]}
      onToolsChange={onToolsChange}
      onBack={vi.fn()}
      onCancel={vi.fn()}
      onSave={vi.fn()}
      smartToolsEnabled={smartToolsEnabled}
    />
  )

describe('MCPToolsSelectionStep — Smart Tools', () => {
  afterEach(cleanup)

  it('keeps the tool picks editable while Smart Tools is on', async () => {
    renderStep(true)

    await screen.findByText('Search')
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes.length).toBeGreaterThan(1)
    checkboxes.forEach((checkbox) => expect(checkbox).toBeEnabled())
  })

  it('explains that picks limit which tools can run while Smart Tools is on', async () => {
    renderStep(true)

    await screen.findByText('Search')
    expect(screen.getByText(/only the tools picked here can run/)).toBeInTheDocument()
  })

  it('does not show the Smart Tools note when it is off', async () => {
    renderStep(false)

    await screen.findByText('Search')
    expect(screen.queryByText(/only the tools picked here can run/)).not.toBeInTheDocument()
  })

  it('changes picks in smart mode', async () => {
    const onToolsChange = vi.fn()
    renderStep(true, onToolsChange)

    await screen.findByText('Search')
    fireEvent.click(screen.getByTestId('force-Search'))

    expect(onToolsChange).toHaveBeenCalled()
  })

  it('changes picks when smart mode is off', async () => {
    const onToolsChange = vi.fn()
    renderStep(false, onToolsChange)

    await screen.findByText('Search')
    fireEvent.click(screen.getByTestId('force-Search'))

    expect(onToolsChange).toHaveBeenCalled()
  })

  it('still requires a pick or use-all to add a new server in smart mode', async () => {
    renderStep(true)

    await screen.findByText('Search')
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  })
})
