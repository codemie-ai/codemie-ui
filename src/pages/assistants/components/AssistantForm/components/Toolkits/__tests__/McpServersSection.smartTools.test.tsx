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
import { afterEach, describe, expect, it, vi } from 'vitest'

import McpServersSection from '../McpServersSection'

vi.mock('@/components/Accordion', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../MCPToolkit/MCPToolkit', () => ({
  default: ({ smartToolsEnabled }: { smartToolsEnabled?: boolean }) => (
    <span data-testid="mcp-toolkit" data-smart={String(smartToolsEnabled)} />
  ),
}))

const renderSection = (smartToolsEnabled?: boolean) =>
  render(
    <McpServersSection
      mcpServers={[]}
      onMcpServersChange={vi.fn()}
      project="proj"
      showNewIntegrationPopup={vi.fn()}
      refreshSettings={vi.fn()}
      singleToolSelection={false}
      defaultOpen
      scrollRef={{ current: null }}
      smartToolsEnabled={smartToolsEnabled}
    />
  )

describe('McpServersSection — Smart Tools (CR-004)', () => {
  afterEach(cleanup)

  it('forwards the flag to MCPToolkit', () => {
    renderSection(true)

    expect(screen.getByTestId('mcp-toolkit')).toHaveAttribute('data-smart', 'true')
  })

  it('defaults the flag to off', () => {
    renderSection()

    expect(screen.getByTestId('mcp-toolkit')).toHaveAttribute('data-smart', 'false')
  })
})
