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

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { describe, it, expect, vi } from 'vitest'

import MCPServerConfigStep from '../MCPToolkitForm/MCPServerConfigStep'

const { mockGetCachedConfig, mockGetConfig } = vi.hoisted(() => ({
  mockGetCachedConfig: vi.fn(),
  mockGetConfig: vi.fn(),
}))

vi.mock('@/store/mcp', () => ({
  mcpStore: { getCachedConfig: mockGetCachedConfig, getConfig: mockGetConfig },
}))

vi.mock('../MCPToolkitTest', () => ({
  default: ({ beforeTest }: Readonly<{ beforeTest?: () => boolean }>) => (
    <button data-has-before-test={String(!!beforeTest)} onClick={() => beforeTest?.()}>
      Test Connection
    </button>
  ),
}))
vi.mock('../MCPConfigSection', () => ({
  default: (props: any) => (
    <div
      data-testid="mcp-config-section"
      data-is-catalog-ref={String(props.isCatalogRef)}
      data-has-reference={String(props.hasCatalogReference)}
      data-loading={String(props.catalogConfigLoading)}
      data-error={props.catalogConfigError ?? ''}
    />
  ),
}))
vi.mock('../MCPBasicFields', () => ({
  default: ({ customSetupEnabled }: any) => (
    <div data-testid="mcp-basic-fields" data-readonly={!customSetupEnabled ? 'true' : ''} />
  ),
}))
vi.mock('../MCPEnvVarsSection', () => ({ default: () => <div data-testid="mcp-env-vars" /> }))

function Wrapper({
  isCatalogRef,
  envVarMode = 'new',
  validateManualEnvVars = () => true,
  nextBlocked,
  triggerValidation,
  onNext = vi.fn(),
  mcpServer,
  catalogConfigLoading,
  catalogConfigError,
}: Readonly<{
  isCatalogRef?: boolean
  envVarMode?: 'new' | 'existing'
  validateManualEnvVars?: () => boolean
  nextBlocked?: boolean
  triggerValidation?: () => Promise<boolean>
  onNext?: () => void
  mcpServer?: any
  catalogConfigLoading?: boolean
  catalogConfigError?: string | null
}>) {
  const { control, setValue, trigger } = useForm()
  return (
    <MCPServerConfigStep
      control={control}
      isEditing={false}
      mcpServer={mcpServer}
      catalogConfigLoading={catalogConfigLoading}
      catalogConfigError={catalogConfigError}
      configHasEnv={false}
      setValue={setValue}
      envVarMode={envVarMode}
      settings={undefined}
      manualEnvVarValues={{}}
      envVarErrors={{}}
      settingsDefinitions={[]}
      serverConfigName="test"
      onEnvVarModeChange={vi.fn()}
      onSettingsChange={vi.fn()}
      onManualEnvVarValuesChange={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
      serverConfig={{ name: 'test', description: '', enabled: true, settings: undefined } as any}
      validateManualEnvVars={validateManualEnvVars}
      triggerValidation={triggerValidation ?? (trigger as any)}
      onCancel={vi.fn()}
      onNext={onNext}
      isCatalogRef={isCatalogRef}
      nextBlocked={nextBlocked}
    />
  )
}

describe('MCPServerConfigStep', () => {
  it('shows MCPConfigSection and connectUrl when not a catalog ref', () => {
    render(<Wrapper />)
    expect(screen.getByTestId('mcp-config-section')).toBeInTheDocument()
    expect(screen.getByText('MCP-Connect URL (Optional)')).toBeInTheDocument()
  })

  it('shows MCPConfigSection but hides connectUrl when isCatalogRef', () => {
    render(<Wrapper isCatalogRef />)
    // MCPConfigSection is always shown (for Global/Custom toggle)
    expect(screen.getByTestId('mcp-config-section')).toBeInTheDocument()
    // But connectUrl is hidden for catalog refs
    expect(screen.queryByText('MCP-Connect URL (Optional)')).toBeNull()
  })

  it('renders fields as read-only when isCatalogRef', () => {
    render(<Wrapper isCatalogRef />)
    const fields = screen.getByTestId('mcp-basic-fields')
    expect(fields.getAttribute('data-readonly')).toBe('true')
  })

  it('forwards isCatalogRef to MCPConfigSection', () => {
    render(<Wrapper isCatalogRef />)
    const configSection = screen.getByTestId('mcp-config-section')
    expect(configSection.getAttribute('data-is-catalog-ref')).toBe('true')
  })

  it('validates typed env vars before Test in new mode', async () => {
    const validate = vi.fn(() => false)
    render(<Wrapper validateManualEnvVars={validate} />)

    await userEvent.click(screen.getByRole('button', { name: 'Test Connection' }))

    expect(validate).toHaveBeenCalledTimes(1)
  })

  it('does not validate typed env vars before Test in existing mode', () => {
    render(<Wrapper envVarMode="existing" />)

    expect(
      screen.getByRole('button', { name: 'Test Connection' }).getAttribute('data-has-before-test')
    ).toBe('false')
  })

  it('does not validate or advance on Next while nextBlocked', async () => {
    const triggerValidation = vi.fn().mockResolvedValue(true)
    const onNext = vi.fn()
    render(<Wrapper nextBlocked triggerValidation={triggerValidation} onNext={onNext} />)

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(triggerValidation).not.toHaveBeenCalled()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('validates and advances on Next when not blocked', async () => {
    const triggerValidation = vi.fn().mockResolvedValue(true)
    const onNext = vi.fn()
    render(<Wrapper triggerValidation={triggerValidation} onNext={onNext} />)

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(triggerValidation).toHaveBeenCalledTimes(1)
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('never loads the catalog entry itself and passes the loading state through', () => {
    render(
      <Wrapper
        mcpServer={{ name: 'srv', mcp_config_id: 'cfg-1' }}
        catalogConfigLoading
        catalogConfigError="Failed to load global configuration"
      />
    )

    const section = screen.getByTestId('mcp-config-section')
    expect(mockGetCachedConfig).not.toHaveBeenCalled()
    expect(mockGetConfig).not.toHaveBeenCalled()
    expect(section.getAttribute('data-has-reference')).toBe('true')
    expect(section.getAttribute('data-loading')).toBe('true')
    expect(section.getAttribute('data-error')).toBe('Failed to load global configuration')
  })
})
