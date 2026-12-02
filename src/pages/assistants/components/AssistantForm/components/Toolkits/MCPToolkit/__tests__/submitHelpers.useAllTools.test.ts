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

import { describe, expect, it, vi } from 'vitest'

import type { MCPServerDetails } from '@/types/entity/mcp'

import { handleFormSubmit } from '../MCPToolkitForm/submitHelpers'

const submit = (selectedTools: { name: string }[]) => {
  const updateMcpServer = vi.fn()
  return handleFormSubmit({
    serverConfig: { name: 'docs', description: '' } as MCPServerDetails,
    settings: undefined,
    manualEnvVarValues: {},
    project: 'proj',
    isEditing: false,
    selectedTools: selectedTools as never,
    shouldCreateNewEnvVarSetting: () => false,
    validateManualEnvVars: () => true,
    refreshSettings: vi.fn(),
    updateMcpServer,
    reset: vi.fn(),
    resetEnvVarState: vi.fn(),
  }).then(() => updateMcpServer)
}

describe('MCP server save — use all tools (CR-003)', () => {
  it('stores an empty tool list when no tools are picked, the same payload as the use-all toggle', async () => {
    const updateMcpServer = await submit([])

    expect(updateMcpServer).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'docs', enabled: true, tools: [] })
    )
  })

  it('stores the picked tool names otherwise', async () => {
    const updateMcpServer = await submit([{ name: 'search' }])

    expect(updateMcpServer).toHaveBeenCalledWith(expect.objectContaining({ tools: ['search'] }))
  })
})
