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

import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import EnforcementConfirmation from '../EnforcementConfirmation'

// ConfirmationModal and Popup are real: the test checks what the dialog actually renders.

vi.mock('@/assets/icons/cross.svg?react', () => ({
  default: () => <span aria-label="close icon"></span>,
}))

// The approved AC2 / AC3 wording. Splitting the text into paragraphs must not change a word.
const OFF_TEXT =
  'Members will no longer be capped one by one and can draw on the full project budget. The project budget cap still applies, spend is still tracked per member, and members with their own fixed limit stay capped.'
const ON_TEXT =
  'Each member will be capped at their own limit: their share of the project budget, or their fixed limit if they have one. Members who are already over their limit will be blocked right away.'

const renderConfirmation = (nextValue: boolean) => {
  render(
    <EnforcementConfirmation
      nextValue={nextValue}
      isConfirming={false}
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
    />
  )
  return screen.getByRole('dialog')
}

const paragraphsOf = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByText(/./, { selector: 'p' })
    .map((p) => p.textContent ?? '')

describe('EnforcementConfirmation — message paragraphs', () => {
  it('shows the OFF explanation as two paragraphs with the approved wording', () => {
    const paragraphs = paragraphsOf(renderConfirmation(false))

    expect(paragraphs).toEqual([
      'Members will no longer be capped one by one and can draw on the full project budget.',
      'The project budget cap still applies, spend is still tracked per member, and members with their own fixed limit stay capped.',
    ])
    expect(paragraphs.join(' ')).toBe(OFF_TEXT)
  })

  it('shows the ON explanation as two paragraphs with the approved wording', () => {
    const paragraphs = paragraphsOf(renderConfirmation(true))

    expect(paragraphs).toEqual([
      'Each member will be capped at their own limit: their share of the project budget, or their fixed limit if they have one.',
      'Members who are already over their limit will be blocked right away.',
    ])
    expect(paragraphs.join(' ')).toBe(ON_TEXT)
  })
})
