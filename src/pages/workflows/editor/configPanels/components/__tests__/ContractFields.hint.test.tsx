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
import { describe, it, expect, vi } from 'vitest'

import ContractFields from '../ContractFields'

vi.mock('../FieldController', () => ({
  default: ({ render: renderField }: any) =>
    renderField({ field: { value: '', onChange: vi.fn(), ref: vi.fn() }, fieldState: {} }),
}))

const SAVE_HINT_TITLE = 'How contract findings on this node are treated.'
const RUNTIME_HINT_TITLE = 'How a failed contract check on this node is treated during a run.'

/** The hint that opens with `title`, among every field hint rendered. */
const hintOf = (title: string): string => {
  const hint = screen
    .getAllByRole('button', { name: 'More information' })
    .map((button) => button.getAttribute('data-tooltip-content') ?? '')
    .find((content) => content.startsWith(title))
  if (hint === undefined) throw new Error(`No hint opens with "${title}"`)
  return hint
}

describe('ContractFields — validation hints', () => {
  it('explains save validation for the save only', () => {
    render(<ContractFields control={{} as any} showRuntime />)
    const hint = hintOf(SAVE_HINT_TITLE)

    expect(hint).toContain(
      '- warn: a broken requirement declared in an input contract blocks the save; other findings are reported as warnings.'
    )
    expect(hint).toContain('- strict: every contract finding blocks the save.')
    expect(hint).not.toMatch(/run/i)
  })

  it('explains runtime validation for a run only', () => {
    render(<ContractFields control={{} as any} showRuntime />)
    const hint = hintOf(RUNTIME_HINT_TITLE)

    expect(hint).toContain(
      '- warn: a failed check is recorded as a finding and the node continues.'
    )
    expect(hint).toContain('- strict: the node fails and is not retried.')
    expect(hint).not.toMatch(/save/i)
    expect(hint).not.toMatch(/platform/i)
  })

  it('hides runtime validation unless asked to show it', () => {
    render(<ContractFields control={{} as any} />)

    expect(screen.getByText('Save validation')).toBeInTheDocument()
    expect(screen.queryByText('Runtime validation')).not.toBeInTheDocument()
  })
})
