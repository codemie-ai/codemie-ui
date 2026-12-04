// src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx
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

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const blockedTool = { name: 'write_file', label: 'Write File', settings_config: false }

const baseProps = {
  toolkit: { toolkit: 'FileSystem', label: 'FileSystem', tools: [blockedTool] } as never,
  selectedToolkits: [{ toolkit: 'FileSystem', tools: [blockedTool] } as never],
  settings: {} as never,
  toggleTool: vi.fn(),
  toggleAllTools: vi.fn(),
  updateToolSetting: vi.fn(),
  updateToolkitSetting: vi.fn(),
  onAddSettingClick: vi.fn(),
}

describe('Toolkit — blocked-by-policy badge', () => {
  afterEach(cleanup)

  it('shows no badge when the tool is not blocked', () => {
    render(<Toolkit {...baseProps} />)

    expect(screen.queryByText(/blocked by policy/i)).not.toBeInTheDocument()
  })

  it('shows a badge with the reason when getBlockedReason returns one', () => {
    render(
      <Toolkit
        {...baseProps}
        getBlockedReason={() =>
          "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy."
        }
      />
    )

    expect(screen.getByText(/blocked by policy/i)).toBeInTheDocument()
  })
})
