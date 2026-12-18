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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolConfiguration } from '@/types/workflowEditor/configuration'

import ToolForm from '../ToolForm'

const MCP_MESSAGE = "MCP server 'X' is not available. Remove it, choose another server."

const { getIssueField } = vi.hoisted(() => ({ getIssueField: vi.fn() }))

vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  useSnapshot: (store: unknown) => store,
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: { availableToolkits: [{ toolkit: 'any' }], getAssistantToolkits: vi.fn() },
}))

vi.mock('@/store/settings', () => ({
  settingsStore: { settings: { a: 1 }, indexSettings: vi.fn() },
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useWorkspaceScriptBridgeEnabled: () => [false],
}))

vi.mock('@/hooks/useToolStepConfig', () => ({ useToolStepConfig: () => undefined }))

vi.mock('../../../hooks/useWorkflowContext', () => ({
  useWorkflowContext: () => ({
    tempIssues: [],
    markIssueDirty: vi.fn(),
    getIssueField,
    selectedStateId: 'tool-1',
  }),
}))

vi.mock('../ToolSelector', () => ({ default: () => <div data-testid="tool-selector" /> }))
vi.mock('../ToolStepConfigFields', () => ({ default: () => null }))
vi.mock('../FieldController', () => ({ default: () => null }))

const toolConfig = {
  id: 'tool-1',
  mcp_server: { name: 'X', enabled: true },
} as unknown as ToolConfiguration

const renderForm = () =>
  render(<ToolForm project="p" toolConfig={toolConfig} showNewIntegrationPopup={vi.fn()} />)

describe('ToolForm unavailable MCP issue', () => {
  beforeEach(() => {
    getIssueField.mockReset()
  })

  it('shows the error text for an issue on mcp_server.name', () => {
    getIssueField.mockImplementation((path: string) =>
      path === 'mcp_server.name'
        ? { fieldError: MCP_MESSAGE, onChange: vi.fn(), issue: { id: 'i1' } }
        : { onChange: vi.fn() }
    )

    renderForm()

    expect(screen.getByText(MCP_MESSAGE)).toBeInTheDocument()
  })

  it('shows no error text when there is no issue', () => {
    getIssueField.mockImplementation(() => ({ onChange: vi.fn() }))

    renderForm()

    expect(screen.queryByText(MCP_MESSAGE)).not.toBeInTheDocument()
  })
})
