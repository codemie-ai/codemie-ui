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

import type { MCPServerDetails } from '@/types/entity/mcp'

import MCPToolkit from '../MCPToolkit'

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    configs: {},
    getCachedConfig: vi.fn(() => undefined),
    getConfig: vi.fn(() => Promise.resolve(undefined)),
  },
}))

vi.mock('@/store/appInfo', () => ({ appInfoStore: { configs: [] } }))
vi.mock('@/utils/mcpMode', () => ({ isMCPRestrictedMode: () => false }))

vi.mock('../MCPActionButtons', () => ({ default: () => null }))
vi.mock('../MCPDetailModal', () => ({ default: () => null }))
vi.mock('../MCPEmptyState', () => ({ default: () => null }))
vi.mock('../MCPMarketplaceModal', () => ({ default: () => null }))
vi.mock('../MCPServerDetail', () => ({ default: () => null }))
vi.mock('../MCPToolkitForm/index', () => ({
  default: ({ smartToolsEnabled }: { smartToolsEnabled?: boolean }) => (
    <span data-testid="mcp-form" data-smart={String(smartToolsEnabled)} />
  ),
}))
vi.mock('@/components/ConfirmationModal', () => ({ default: () => null }))

// Renders the real disabled state plus a button that forces onChange, so the toggle guard
// (not the disabled attribute) is what is exercised.
vi.mock('@/components/form/Checkbox', () => ({
  Checkbox: ({ label, disabled, checked, onChange }: any) => (
    <div>
      <input type="checkbox" aria-label={label} disabled={disabled} checked={!!checked} readOnly />
      <button type="button" data-testid={`force-${label}`} onClick={onChange}>
        force
      </button>
    </div>
  ),
}))

const server = { name: 'docs', description: '', enabled: true } as MCPServerDetails

const renderToolkit = (
  smartToolsEnabled: boolean,
  onMcpServersChange = vi.fn(),
  mcpServers: MCPServerDetails[] = [server],
  isCompactView = true
) => {
  render(
    <MCPToolkit
      settingsDefinitions={[]}
      mcpServers={mcpServers}
      onMcpServersChange={onMcpServersChange}
      showNewIntegrationPopup={vi.fn()}
      project="proj"
      refreshSettings={vi.fn()}
      isCompactView={isCompactView}
      smartToolsEnabled={smartToolsEnabled}
    />
  )
  return { onMcpServersChange }
}

describe('MCPToolkit — Smart Tools (CR-003)', () => {
  afterEach(cleanup)

  it('keeps the server toggle editable while Smart Tools is on, in both views', () => {
    for (const compact of [true, false]) {
      const { onMcpServersChange } = renderToolkit(true, vi.fn(), [server], compact)

      expect(screen.getByRole('checkbox')).toBeEnabled()
      fireEvent.click(screen.getByTestId('force-'))

      expect(onMcpServersChange).toHaveBeenCalledWith([{ ...server, enabled: false }])
      cleanup()
    }
  })

  it('forwards the flag to the add-server form, with and without servers (CR-001)', () => {
    renderToolkit(true)
    expect(screen.getByTestId('mcp-form')).toHaveAttribute('data-smart', 'true')
    cleanup()

    renderToolkit(true, vi.fn(), [])
    expect(screen.getByTestId('mcp-form')).toHaveAttribute('data-smart', 'true')
    cleanup()

    renderToolkit(false)
    expect(screen.getByTestId('mcp-form')).toHaveAttribute('data-smart', 'false')
  })
})
