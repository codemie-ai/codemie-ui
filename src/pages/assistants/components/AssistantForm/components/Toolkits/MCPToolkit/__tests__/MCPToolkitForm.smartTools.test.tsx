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

import MCPToolkitForm from '../MCPToolkitForm/index'

vi.mock('@/components/Popup', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../MCPToolkitForm/useEnvVarMode', () => ({
  useEnvVarMode: () => ({
    settings: undefined,
    manualEnvVarValues: {},
    envVarErrors: {},
    envVarMode: 'manual',
    setEnvVarMode: vi.fn(),
    setSettings: vi.fn(),
    setManualEnvVarValues: vi.fn(),
    validateManualEnvVars: vi.fn(),
    resetEnvVarState: vi.fn(),
    shouldCreateNewEnvVarSetting: () => false,
  }),
}))

vi.mock('../MCPToolkitForm/useMCPForm', () => ({
  useMCPForm: () => ({
    form: {
      control: {},
      setValue: vi.fn(),
      getValues: () => ({}),
      watch: () => ({}),
      handleSubmit: () => vi.fn(),
      reset: vi.fn(),
      trigger: vi.fn(),
    },
    configHasEnv: false,
    isEditing: false,
  }),
}))

vi.mock('../MCPToolkitForm/formHelpers', () => ({ buildServerConfig: () => ({ name: 'docs' }) }))

vi.mock('../MCPToolkitForm/MCPServerConfigStep', () => ({
  default: ({ onNext }: { onNext: () => void }) => (
    <button type="button" onClick={onNext}>
      next
    </button>
  ),
}))

vi.mock('../MCPToolkitForm/MCPToolsSelectionStep', () => ({
  default: ({ smartToolsEnabled }: { smartToolsEnabled?: boolean }) => (
    <span data-testid="tools-step" data-smart={String(smartToolsEnabled)} />
  ),
}))

const renderForm = (smartToolsEnabled: boolean) =>
  render(
    <MCPToolkitForm
      isVisible
      settingsDefinitions={[]}
      onHide={vi.fn()}
      updateMcpServer={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
      project="proj"
      refreshSettings={vi.fn()}
      smartToolsEnabled={smartToolsEnabled}
    />
  )

describe('MCPToolkitForm — Smart Tools (CR-004)', () => {
  afterEach(cleanup)

  it('forwards the flag to the tools step', () => {
    renderForm(true)
    fireEvent.click(screen.getByRole('button', { name: 'next' }))

    expect(screen.getByTestId('tools-step')).toHaveAttribute('data-smart', 'true')
  })

  it('leaves the tools step in manual mode when the flag is off', () => {
    renderForm(false)
    fireEvent.click(screen.getByRole('button', { name: 'next' }))

    expect(screen.getByTestId('tools-step')).toHaveAttribute('data-smart', 'false')
  })
})
