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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store/assistants'

import ToolsConfiguration from '../Toolkits/ToolsConfiguration'

vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useFeatureFlags')>()),
  useMcpEnabled: () => [true],
}))

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    attemptFormClose: vi.fn(),
    unblockTransition: vi.fn(),
    blockTransition: vi.fn(),
  }),
}))

vi.mock('../Toolkits/ExternalToolsSection', () => ({
  default: ({ smartToolsEnabled }: { smartToolsEnabled?: boolean }) => (
    <span data-testid="external-section" data-smart={String(smartToolsEnabled)} />
  ),
}))

vi.mock('../Toolkits/McpServersSection', () => ({
  default: ({ smartToolsEnabled }: { smartToolsEnabled?: boolean }) => (
    <span data-testid="mcp-section" data-smart={String(smartToolsEnabled)} />
  ),
}))

const renderConfig = (smartToolsEnabled: boolean) =>
  render(
    <ToolsConfiguration
      toolkits={[]}
      mcpServers={[]}
      onToolkitsChange={vi.fn()}
      onMcpServersChange={vi.fn()}
      showNewIntegrationPopup={vi.fn()}
      showInternalTools={false}
      showExternalTools
      showMcpServers
      showWrapper={false}
      smartToolsEnabled={smartToolsEnabled}
    />
  )

describe('ToolsConfiguration — Smart Tools flag forwarding (CR-003)', () => {
  beforeEach(() => {
    assistantsStore.availableToolkits = []
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue(undefined)
  })
  afterEach(cleanup)

  it('forwards the flag to the external tools and MCP sections when on', async () => {
    renderConfig(true)

    expect(await screen.findByTestId('external-section')).toHaveAttribute('data-smart', 'true')
    expect(screen.getByTestId('mcp-section')).toHaveAttribute('data-smart', 'true')
  })

  it('forwards the flag as off by default', async () => {
    renderConfig(false)

    expect(await screen.findByTestId('external-section')).toHaveAttribute('data-smart', 'false')
    expect(screen.getByTestId('mcp-section')).toHaveAttribute('data-smart', 'false')
  })
})
