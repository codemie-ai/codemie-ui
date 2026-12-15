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
import { useSnapshot } from 'valtio'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { WorkflowContext } from '@/pages/workflows/editor/hooks/useWorkflowContext'
import { appInfoStore } from '@/store/appInfo'
import { mcpStore } from '@/store/mcp'
import { MCPServerDetails } from '@/types/entity/mcp'

import MCPToolkit from '../MCPToolkit'

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return {
    ...actual,
    useSnapshot: vi.fn(),
  }
})
vi.mock('@/store/mcp', () => ({
  mcpStore: { configs: [], getConfig: vi.fn(), getCachedConfig: vi.fn() },
  mcpMarketplaceStore: {
    configs: [],
    loading: false,
    pagination: { page: 0, perPage: 20, totalPages: 0, totalCount: 0 },
    indexConfigs: vi.fn(),
  },
}))
vi.mock('@/store/appInfo', () => ({
  appInfoStore: {
    configs: [],
    getMcpAuthOrigin: vi.fn(() => null),
    getMcpAuthTimeoutSeconds: vi.fn(() => null),
  },
}))

const mockUseSnapshot = vi.mocked(useSnapshot)

const baseServer: MCPServerDetails = {
  name: 'GitHub MCP',
  description: 'GitHub',
  enabled: true,
  mcp_config_id: 'cfg-1',
}

const defaultProps = {
  settingsDefinitions: [],
  mcpServers: [],
  onMcpServersChange: vi.fn(),
  showNewIntegrationPopup: vi.fn(),
  project: 'test',
  refreshSettings: vi.fn(),
}

const defaultSnapshot = {
  configs: [],
  pagination: { page: 0, perPage: 20, totalPages: 0, totalCount: 0 },
  loading: false,
  error: null,
}

const appInfoDefaultSnapshot = { configs: [] }

beforeEach(() => {
  mockUseSnapshot.mockImplementation((store: any) => {
    if (store === appInfoStore) return appInfoDefaultSnapshot
    return defaultSnapshot
  })
  vi.mocked(mcpStore.getConfig).mockClear()
  vi.mocked(mcpStore.getConfig).mockResolvedValue({} as any)
  vi.mocked(mcpStore.getCachedConfig).mockClear()
  vi.mocked(mcpStore.getCachedConfig).mockReturnValue(undefined)
})

describe('MCPToolkit', () => {
  it('shows warning banner when unavailableIds is non-empty', () => {
    render(
      <MCPToolkit
        {...defaultProps}
        mcpServers={[{ ...baseServer, mcp_config_id: 'cfg-missing' }]}
      />
    )
    expect(
      screen.getByText(
        'Some MCP servers are unavailable. Remove them or contact your administrator.'
      )
    ).toBeInTheDocument()
  })

  it('does not show warning banner when all servers are available', () => {
    vi.mocked(mcpStore.getCachedConfig).mockReturnValue({
      id: 'cfg-1',
      is_active: true,
      is_public: true,
      name: 'GitHub MCP',
    } as any)
    render(<MCPToolkit {...defaultProps} mcpServers={[baseServer]} />)
    expect(
      screen.queryByText(
        'Some MCP servers are unavailable. Remove them or contact your administrator.'
      )
    ).toBeNull()
  })

  it('calls getConfig for each server with mcp_config_id not already in store', () => {
    render(<MCPToolkit {...defaultProps} mcpServers={[baseServer]} />)
    expect(mcpStore.getConfig).toHaveBeenCalledWith('cfg-1')
  })

  it('does not call getConfig when no servers have mcp_config_id', () => {
    render(
      <MCPToolkit {...defaultProps} mcpServers={[{ ...baseServer, mcp_config_id: undefined }]} />
    )
    expect(mcpStore.getConfig).not.toHaveBeenCalled()
  })

  it('does not call getConfig when config is already in cache', () => {
    vi.mocked(mcpStore.getCachedConfig).mockReturnValue({
      id: 'cfg-1',
      is_active: true,
      is_public: true,
      name: 'GitHub MCP',
    } as any)
    render(<MCPToolkit {...defaultProps} mcpServers={[baseServer]} />)
    expect(mcpStore.getConfig).not.toHaveBeenCalled()
  })

  it('hides the Manual Setup/Add Custom affordance when governance restricts custom servers', () => {
    mockUseSnapshot.mockImplementation((store: any) => {
      if (store === appInfoStore) {
        return { configs: [{ id: 'mcpCustomServersDisabled', settings: { enabled: true } }] }
      }
      return defaultSnapshot
    })
    render(<MCPToolkit {...defaultProps} mcpServers={[]} />)
    expect(screen.queryByText(/manual setup/i)).not.toBeInTheDocument()
  })
})

describe('MCPToolkit with a workflow MCP issue', () => {
  const banner = 'Some MCP servers are unavailable. Remove them or contact your administrator.'
  const unavailableText = 'This MCP server is no longer available. You can safely delete it.'

  // The cached catalogue entry still looks healthy: it was loaded before the server was disabled.
  beforeEach(() => {
    vi.mocked(mcpStore.getCachedConfig).mockReturnValue({
      id: 'cfg-1',
      is_active: true,
      is_public: true,
      name: 'GitHub MCP',
    } as any)
  })

  const renderInWorkflow = (
    issueFor: string | null,
    server: MCPServerDetails = baseServer,
    isCompactView = false
  ) => {
    const getMcpIssue = vi.fn(({ mcpName, path }: { mcpName: string; path: string | RegExp }) =>
      mcpName === issueFor && path === 'name' ? { fieldError: 'Unavailable' } : null
    )
    render(
      <WorkflowContext.Provider value={{ getMcpIssue } as any}>
        <MCPToolkit {...defaultProps} mcpServers={[server]} isCompactView={isCompactView} />
      </WorkflowContext.Provider>
    )
  }

  it('marks the server the issue names, although its cached entry looks available', () => {
    renderInWorkflow('GitHub MCP')

    expect(screen.getByText(banner)).toBeInTheDocument()
    expect(screen.getByText(unavailableText)).toBeInTheDocument()
  })

  it('leaves a server unmarked when the issue names another one', () => {
    renderInWorkflow('Other MCP')

    expect(screen.queryByText(banner)).not.toBeInTheDocument()
    expect(screen.queryByText(unavailableText)).not.toBeInTheDocument()
  })

  it('does not mark a server that has no catalogue entry', () => {
    renderInWorkflow('GitHub MCP', { ...baseServer, mcp_config_id: undefined })

    expect(screen.queryByText(banner)).not.toBeInTheDocument()
  })

  it('marks the server in the "Configure MCP Servers" popup too', async () => {
    const user = userEvent.setup()
    renderInWorkflow('GitHub MCP', baseServer, true)

    await user.click(screen.getByRole('button', { name: 'Configure MCP Servers' }))

    expect(await screen.findByText(unavailableText)).toBeInTheDocument()
  })
})
