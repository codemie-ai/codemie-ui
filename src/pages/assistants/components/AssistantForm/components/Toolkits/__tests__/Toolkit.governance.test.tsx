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

const tool = { name: 'generic_jira_tool', label: 'Generic Jira', settings_config: true }

const baseProps = {
  toolkit: {
    toolkit: 'Project Management',
    label: 'Project Management',
    settings_config: true,
    tools: [tool],
  } as never,
  selectedToolkits: [{ toolkit: 'Project Management', tools: [tool] } as never],
  settings: { jira: [{ id: 'int-1', alias: 'My Jira', setting_type: 'USER' }] } as never,
  toggleTool: vi.fn(),
  toggleAllTools: vi.fn(),
  updateToolSetting: vi.fn(),
  updateToolkitSetting: vi.fn(),
  onAddSettingClick: vi.fn(),
}

describe('Toolkit — governance mode hides credential affordances', () => {
  afterEach(cleanup)

  it('shows the integration dropdown by default', () => {
    render(<Toolkit {...baseProps} />)

    expect(screen.getByText('Integrations')).toBeInTheDocument()
  })

  it('hides the integration dropdown and per-tool switch when hideCredentialAffordances is set', () => {
    render(<Toolkit {...baseProps} hideCredentialAffordances />)

    expect(screen.queryByText('Integrations')).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
})
