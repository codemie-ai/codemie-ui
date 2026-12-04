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

// EPMCDME-16891: reopening a saved default-mode (Global) catalog stdio server. The real form,
// useMCPForm seeding, createFormSchema, MCPServerConfigStep and MCPConfigSection all run; only the
// edges (popup shell, env vars, tools step, connection test, catalog store) are mocked.

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MCPConfig, MCPServerDetails } from '@/types/entity/mcp'

import MCPToolkitForm from '../MCPToolkitForm'
import {
  addFromMarketplaceServer,
  assistantMcpServerWithoutConfigKey,
  capturedAssistantMcpServer,
  capturedCatalogConfig,
  catalogEntry,
  catalogEntryBothFields,
  catalogEntryNeitherField,
} from './mcpFixtures'

import type { ReactNode } from 'react'

const { mockGetCachedConfig, mockGetConfig } = vi.hoisted(() => ({
  mockGetCachedConfig: vi.fn(),
  mockGetConfig: vi.fn(),
}))

vi.mock('@/store/mcp', () => ({
  mcpStore: {
    getCachedConfig: (...args: unknown[]) => mockGetCachedConfig(...args),
    getConfig: (...args: unknown[]) => mockGetConfig(...args),
  },
}))

vi.mock('@/components/Popup', () => ({
  default: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? <div>{children}</div> : null,
}))

vi.mock('../MCPToolkitTest', () => ({ default: () => null }))
vi.mock('../MCPEnvVarsSection', () => ({ default: () => null }))
vi.mock('../MCPToolkitForm/MCPToolsSelectionStep', () => ({
  default: () => <div data-testid="tools-step">Select Tools</div>,
}))
vi.mock('../MCPToolkitForm/useEnvVarMode', () => ({
  useEnvVarMode: () => ({
    envVarMode: 'existing',
    settings: undefined,
    manualEnvVarValues: {},
    envVarErrors: {},
    setEnvVarMode: vi.fn(),
    setSettings: vi.fn(),
    setManualEnvVarValues: vi.fn(),
    validateManualEnvVars: () => true,
    shouldCreateNewEnvVarSetting: () => false,
    resetEnvVarState: vi.fn(),
  }),
}))

const XOR_MESSAGE = 'Configuration must include exactly one of "command" or "url" (not both)'
const LOAD_ERROR = 'Failed to load global configuration'

type CatalogBehaviour = 'cached' | 'fetched' | 'pending' | 'rejected'

const givenCatalog = (entry: MCPConfig | undefined, behaviour: CatalogBehaviour = 'fetched') => {
  mockGetCachedConfig.mockReturnValue(behaviour === 'cached' ? entry : undefined)
  if (behaviour === 'pending') mockGetConfig.mockReturnValue(new Promise(() => {}))
  else if (behaviour === 'rejected') mockGetConfig.mockRejectedValue(new Error('network'))
  else mockGetConfig.mockResolvedValue(entry)
}

const renderForm = (mcpServer: MCPServerDetails, isCatalogRef?: boolean) =>
  render(
    <MCPToolkitForm
      isVisible
      mcpServer={mcpServer}
      mcpServerNames={[]}
      settingsDefinitions={[]}
      onHide={vi.fn()}
      updateMcpServer={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
      project="proj"
      refreshSettings={vi.fn()}
      isCatalogRef={isCatalogRef}
    />
  )

const configField = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Configuration \(JSON format\)/i })

const waitForFieldToShow = (text: string) =>
  waitFor(() => expect(configField().value).toContain(text))

const clickNext = () => userEvent.click(screen.getByRole('button', { name: 'Next' }))

const expectAdvanced = async () => {
  expect(await screen.findByTestId('tools-step')).toBeInTheDocument()
  expect(screen.queryByText(XOR_MESSAGE)).not.toBeInTheDocument()
}

// Waits for the validation error, so "did not advance" is checked after validation has run.
const expectBlockedByValidation = async () => {
  expect(await screen.findByText(XOR_MESSAGE)).toBeInTheDocument()
  expect(screen.queryByTestId('tools-step')).not.toBeInTheDocument()
}

const expectBlockedByDisabledNext = () => {
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  expect(screen.queryByTestId('tools-step')).not.toBeInTheDocument()
  expect(screen.queryByText(XOR_MESSAGE)).not.toBeInTheDocument()
}

describe('MCPToolkitForm reopen of a catalog stdio server (EPMCDME-16891)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Global mode', () => {
    it.each([
      ['config null', capturedAssistantMcpServer],
      ['config absent', assistantMcpServerWithoutConfigKey],
    ])('advances past Next when the saved server has %s (A1, T1)', async (_label, server) => {
      givenCatalog(catalogEntry)
      renderForm(server)
      await waitForFieldToShow('uvx')

      await clickNext()

      await expectAdvanced()
    })

    it('advances past Next when the catalog entry is already cached (A1)', async () => {
      givenCatalog(catalogEntry, 'cached')
      renderForm(capturedAssistantMcpServer)
      await waitForFieldToShow('uvx')

      await clickNext()

      await expectAdvanced()
    })

    it('shows the catalog value, including its null url, in the read-only field', async () => {
      givenCatalog(catalogEntry)
      renderForm(capturedAssistantMcpServer)

      await waitForFieldToShow('"url": null')

      expect(configField()).toBeDisabled()
    })
  })

  describe('add and reopen agree (A4, A8, T3, T4)', () => {
    it('a valid catalog config passes when added from the marketplace and when reopened', async () => {
      givenCatalog(catalogEntry)
      const added = renderForm(addFromMarketplaceServer(catalogEntry))
      await waitForFieldToShow('uvx')
      await clickNext()
      await expectAdvanced()
      added.unmount()

      renderForm(capturedAssistantMcpServer)
      await waitForFieldToShow('uvx')
      await clickNext()
      await expectAdvanced()
    })

    it('a catalog config with both command and url fails when added and when reopened', async () => {
      givenCatalog(catalogEntryBothFields)
      const added = renderForm(addFromMarketplaceServer(catalogEntryBothFields))
      await waitForFieldToShow('https://mcp.example.com/sse')
      await clickNext()
      await expectBlockedByValidation()
      added.unmount()

      renderForm(capturedAssistantMcpServer)
      await waitForFieldToShow('https://mcp.example.com/sse')
      await clickNext()
      await expectBlockedByValidation()
    })
  })

  describe('Custom and Global switching (A5, A6)', () => {
    const customWithInvalidCopy = {
      ...capturedAssistantMcpServer,
      use_custom_config: true,
      config: { command: 'typed-command', url: 'https://typed.example.com' },
    } as MCPServerDetails

    it('validates the catalog value after switching from an invalid custom copy to Global (A5)', async () => {
      givenCatalog(catalogEntry)
      renderForm(customWithInvalidCopy)
      await clickNext()
      await expectBlockedByValidation()

      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('uvx')
      expect(configField().value).not.toContain('typed-command')
      await clickNext()

      await expectAdvanced()
    })

    it('restores the typed custom config after Custom to Global to Custom', async () => {
      givenCatalog(catalogEntry)
      renderForm({
        ...capturedAssistantMcpServer,
        use_custom_config: true,
        config: { command: 'typed-command' },
      } as MCPServerDetails)
      await waitForFieldToShow('typed-command')

      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('uvx')
      await userEvent.click(screen.getByText('Custom'))

      await waitForFieldToShow('typed-command')
      expect(configField().value).not.toContain('uvx')
      expect(configField()).toBeEnabled()
    })

    it('writes the catalog copy, with url null, back into a cleared custom field and passes Next (A6, T2)', async () => {
      givenCatalog(catalogEntry)
      renderForm({
        ...capturedAssistantMcpServer,
        use_custom_config: true,
        config: { command: 'typed-command' },
      } as MCPServerDetails)

      await userEvent.clear(configField())

      await waitForFieldToShow('"url": null')
      await clickNext()
      await expectAdvanced()
    })
  })

  describe('restricted mode (A3)', () => {
    it('shows the catalog entry, read-only, not a stale custom config saved on the server', async () => {
      givenCatalog(catalogEntry)
      renderForm(
        {
          ...capturedAssistantMcpServer,
          use_custom_config: true,
          config: { command: 'stale-custom-command' },
        } as MCPServerDetails,
        true
      )

      await waitForFieldToShow('uvx')

      expect(configField().value).not.toContain('stale-custom-command')
      expect(configField()).toBeDisabled()
    })

    it('advances with the config absent, command/url checks stay skipped', async () => {
      givenCatalog(catalogEntry)
      renderForm(assistantMcpServerWithoutConfigKey, true)
      await waitForFieldToShow('uvx')

      await clickNext()

      await expectAdvanced()
    })

    it('does not wait for the catalog entry before Next', async () => {
      givenCatalog(catalogEntry, 'pending')
      renderForm(assistantMcpServerWithoutConfigKey, true)

      await clickNext()

      await expectAdvanced()
    })
  })

  describe('catalog entry loading, failing or invalid (A9)', () => {
    it('does not pass Next and shows no config error while the entry loads', async () => {
      givenCatalog(catalogEntry, 'pending')
      renderForm(capturedAssistantMcpServer)

      await clickNext()

      expectBlockedByDisabledNext()
    })

    it('disables Next while the entry loads and after a load failure', async () => {
      givenCatalog(catalogEntry, 'pending')
      const loading = renderForm(capturedAssistantMcpServer)
      expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
      loading.unmount()

      givenCatalog(catalogEntry, 'rejected')
      renderForm(capturedAssistantMcpServer)
      await screen.findByText(LOAD_ERROR)
      expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    })

    it('shows the load failure and does not pass Next', async () => {
      givenCatalog(catalogEntry, 'rejected')
      renderForm(capturedAssistantMcpServer)
      await screen.findByText(LOAD_ERROR)

      await clickNext()

      expectBlockedByDisabledNext()
    })

    it('shows the existing message for a catalog entry with neither field and blocks Next', async () => {
      givenCatalog(catalogEntryNeitherField)
      renderForm(capturedAssistantMcpServer)
      await waitForFieldToShow('JIRA_URL')

      await clickNext()

      await expectBlockedByValidation()
    })

    it('lets the author leave through Custom mode with an editable copy', async () => {
      givenCatalog(catalogEntryNeitherField)
      renderForm(capturedAssistantMcpServer)
      await waitForFieldToShow('JIRA_URL')
      await clickNext()
      await expectBlockedByValidation()

      await userEvent.click(screen.getByText('Custom'))
      await waitFor(() => expect(configField()).toBeEnabled())
      fireEvent.change(configField(), { target: { value: '{"command":"uvx"}' } })
      await clickNext()

      await expectAdvanced()
    })
  })

  // MCPToolkit keeps one MCPToolkitForm mounted and only swaps its mcpServer prop, so the form
  // state, including the Custom text kept aside for Global/Custom switching, outlives a server.
  describe('switching the server in the same mounted form', () => {
    const catalogFor = (id: string, command: string): MCPConfig => ({
      ...catalogEntry,
      id,
      config: { ...capturedCatalogConfig, command },
    })
    const catalogA = catalogFor('00000000-0000-4000-8000-00000000000a', 'a-catalog-command')
    const catalogB = catalogFor('00000000-0000-4000-8000-00000000000b', 'b-catalog-command')

    const serverA = {
      ...capturedAssistantMcpServer,
      name: 'Server A',
      mcp_config_id: catalogA.id,
      use_custom_config: true,
      config: { command: 'a-typed-command' },
    } as MCPServerDetails
    const serverBGlobal = {
      ...capturedAssistantMcpServer,
      name: 'Server B',
      mcp_config_id: catalogB.id,
    } as MCPServerDetails
    const serverBPlain = {
      name: 'Server B plain',
      description: 'no catalog reference',
      enabled: true,
      use_custom_config: true,
      config: { command: 'b-own-command' },
    } as MCPServerDetails

    const givenCatalogs = (pendingIds: string[] = []) => {
      mockGetCachedConfig.mockReturnValue(undefined)
      mockGetConfig.mockImplementation((id: string) => {
        if (pendingIds.includes(id)) return new Promise(() => {})
        return Promise.resolve([catalogA, catalogB].find((entry) => entry.id === id))
      })
    }

    const renderSwitchable = (first: MCPServerDetails) => {
      const props = {
        isVisible: true,
        mcpServerNames: [],
        settingsDefinitions: [],
        onHide: vi.fn(),
        updateMcpServer: vi.fn(),
        showNewIntegrationPopup: vi.fn(),
        project: 'proj',
        refreshSettings: vi.fn(),
      }
      const view = render(<MCPToolkitForm {...props} mcpServer={first} />)
      return {
        switchTo: (next: MCPServerDetails) =>
          view.rerender(<MCPToolkitForm {...props} mcpServer={next} />),
      }
    }

    const typeCustom = (command: string) =>
      fireEvent.change(configField(), { target: { value: JSON.stringify({ command }) } })

    it('does not give server B the Custom text of server A when B is switched to Custom', async () => {
      givenCatalogs()
      const { switchTo } = renderSwitchable(serverA)
      await waitForFieldToShow('a-typed-command')
      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('a-catalog-command')
      await userEvent.click(screen.getByText('Custom'))
      await waitForFieldToShow('a-typed-command')

      switchTo(serverBGlobal)
      await waitForFieldToShow('b-catalog-command')
      await userEvent.click(screen.getByText('Custom'))

      await waitFor(() => expect(configField()).toBeEnabled())
      await waitForFieldToShow('b-catalog-command')
      expect(configField().value).not.toContain('a-typed-command')
    })

    it('does not give a custom server the Custom text kept aside for the previous server', async () => {
      givenCatalogs()
      const { switchTo } = renderSwitchable(serverA)
      await waitForFieldToShow('a-typed-command')
      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('a-catalog-command')

      switchTo(serverBPlain)

      await waitForFieldToShow('b-own-command')
      expect(configField().value).not.toContain('a-typed-command')
    })

    it('still restores the typed Custom text of B on B, and never the text of A', async () => {
      givenCatalogs()
      const { switchTo } = renderSwitchable(serverA)
      await waitForFieldToShow('a-typed-command')
      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('a-catalog-command')

      switchTo(serverBGlobal)
      await waitForFieldToShow('b-catalog-command')
      await userEvent.click(screen.getByText('Custom'))
      await waitFor(() => expect(configField()).toBeEnabled())
      typeCustom('b-typed-command')
      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('b-catalog-command')
      await userEvent.click(screen.getByText('Custom'))

      await waitForFieldToShow('b-typed-command')
      expect(configField().value).not.toContain('a-typed-command')
    })

    it('restores the saved Custom config of B after Custom to Global to Custom when A was in Global mode', async () => {
      givenCatalogs()
      const { switchTo } = renderSwitchable(serverBGlobal)
      await waitForFieldToShow('b-catalog-command')

      switchTo({
        ...serverBGlobal,
        name: 'Server C',
        use_custom_config: true,
        config: { command: 'c-saved-command' },
      })
      await waitForFieldToShow('c-saved-command')
      await userEvent.click(screen.getByText('Global'))
      await waitForFieldToShow('b-catalog-command')
      await userEvent.click(screen.getByText('Custom'))

      await waitForFieldToShow('c-saved-command')
      expect(configField().value).not.toContain('b-catalog-command')
    })

    it('does not give B the text of A when B is switched to Custom before its catalog entry loads', async () => {
      givenCatalogs([catalogB.id])
      const { switchTo } = renderSwitchable(serverA)
      await waitForFieldToShow('a-typed-command')

      switchTo(serverBGlobal)
      await waitFor(() => expect(configField().value).toBe('{}'))
      await userEvent.click(screen.getByText('Custom'))
      await waitFor(() => expect(configField()).toBeEnabled())

      expect(configField().value).not.toContain('a-typed-command')
    })
  })
})
