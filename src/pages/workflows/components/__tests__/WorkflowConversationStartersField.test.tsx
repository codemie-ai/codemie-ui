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
import { describe, expect, it, vi } from 'vitest'

import WorkflowConversationStartersField, {
  BLANK_STARTERS_NOTE,
  STARTERS_LIMIT_NOTE,
} from '../WorkflowConversationStartersField'

const renderField = (value: string[]) =>
  render(<WorkflowConversationStartersField value={value} onChange={vi.fn()} />)

describe('WorkflowConversationStartersField', () => {
  it('shows no notes for the untouched placeholder row', () => {
    renderField([''])
    expect(screen.queryByText(STARTERS_LIMIT_NOTE)).not.toBeInTheDocument()
    expect(screen.queryByText(BLANK_STARTERS_NOTE)).not.toBeInTheDocument()
  })

  it('explains the limit once four starters are listed', () => {
    renderField(['a', 'b', 'c', 'd'])
    expect(screen.getByText(STARTERS_LIMIT_NOTE)).toBeInTheDocument()
  })

  it('does not show the limit below four starters', () => {
    renderField(['a', 'b', 'c'])
    expect(screen.queryByText(STARTERS_LIMIT_NOTE)).not.toBeInTheDocument()
  })

  it('says that an added blank row will not be saved', () => {
    renderField(['a', '  '])
    expect(screen.getByText(BLANK_STARTERS_NOTE)).toBeInTheDocument()
  })

  it('shows no blank note when every row has text', () => {
    renderField(['a', 'b'])
    expect(screen.queryByText(BLANK_STARTERS_NOTE)).not.toBeInTheDocument()
  })

  it('keeps an empty live region mounted so a note is announced when it appears', () => {
    const { rerender } = renderField(['a', 'b', 'c'])
    const region = screen.getByTestId('starters-notes')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toBeEmptyDOMElement()

    rerender(<WorkflowConversationStartersField value={['a', 'b', 'c', '']} onChange={vi.fn()} />)

    expect(screen.getByTestId('starters-notes')).toBe(region)
    expect(region).toHaveTextContent(STARTERS_LIMIT_NOTE)
    expect(region).toHaveTextContent(BLANK_STARTERS_NOTE)
  })
})
