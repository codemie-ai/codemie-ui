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

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import ToolCallPolicyDropdown, { ToolCallPolicy } from '../ToolCallPolicyDropdown'

const open = () => fireEvent.click(screen.getByRole('combobox'))

describe('ToolCallPolicyDropdown accessible name', () => {
  it('names the combobox with the given aria label', () => {
    render(
      <ToolCallPolicyDropdown
        value={ToolCallPolicy.AUTO_APPROVE}
        onChange={vi.fn()}
        ariaLabel="Outgoing requests:"
      />
    )
    // The focusable input carries the name, the trigger button repeats it
    const named = screen.getAllByLabelText('Outgoing requests:')
    expect(named.some((element) => element.tagName === 'INPUT')).toBe(true)
  })
})

describe('ToolCallPolicyDropdown subtitles', () => {
  it('shows the subtitles override for the given value and the default for the others', () => {
    render(
      <ToolCallPolicyDropdown
        value={ToolCallPolicy.AUTO_APPROVE}
        onChange={vi.fn()}
        subtitles={{ [ToolCallPolicy.APPROVE_FOR_ME]: 'Custom guarded text.' }}
      />
    )
    open()
    expect(screen.getByText('Custom guarded text.')).toBeInTheDocument()
    expect(screen.getByText('Ask before every tool call.')).toBeInTheDocument()
    expect(screen.getByText('Run tools without confirmation.')).toBeInTheDocument()
  })

  it('renders the original subtitles without the prop', () => {
    render(<ToolCallPolicyDropdown value={ToolCallPolicy.AUTO_APPROVE} onChange={vi.fn()} />)
    open()
    expect(screen.getByText('Ask before every tool call.')).toBeInTheDocument()
    expect(
      screen.getByText('Automatically approve safe actions, but ask before risky operations.')
    ).toBeInTheDocument()
    expect(screen.getByText('Run tools without confirmation.')).toBeInTheDocument()
  })
})
