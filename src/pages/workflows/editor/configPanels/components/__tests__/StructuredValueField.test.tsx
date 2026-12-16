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

import { render, screen, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'

import { InvalidJsonDraft, STRUCTURED_TEXT_NOTE } from '@/utils/workflowEditor/structuredValue'

import StructuredValueField from '../StructuredValueField'

const arrayValue = [{ x: 'first' }, { x: 'second' }]

describe('StructuredValueField', () => {
  it('renders an array value as formatted JSON in a textarea', () => {
    render(<StructuredValueField value={arrayValue} onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveValue(JSON.stringify(arrayValue, null, 2))
    expect(screen.getByRole('textbox').tagName).toBe('TEXTAREA')
  })

  it.each([['abc'], [''], [undefined]])('renders a single-line input for %j', (value) => {
    render(<StructuredValueField value={value} onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox').tagName).toBe('INPUT')
  })

  it('links the visible label to the JSON box', () => {
    render(
      <StructuredValueField
        name="else_value"
        label="Else Value"
        value={arrayValue}
        onCommit={vi.fn()}
      />
    )
    expect(screen.getByLabelText('Else Value').tagName).toBe('TEXTAREA')
  })

  describe('JSON mode memory', () => {
    it('reopens a cleared JSON box as JSON, so a pasted array stays an array', () => {
      const memory = { current: new Set<string>() }
      const onCommit = vi.fn()
      const first = render(
        <StructuredValueField
          name="value"
          value={arrayValue}
          onCommit={onCommit}
          jsonModeMemory={memory}
        />
      )
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
      expect(onCommit).toHaveBeenLastCalledWith(undefined)
      first.unmount()

      render(
        <StructuredValueField
          name="value"
          value={undefined}
          onCommit={onCommit}
          jsonModeMemory={memory}
        />
      )
      expect(screen.getByRole('textbox').tagName).toBe('TEXTAREA')
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '[{"x":"a"}]' } })
      expect(onCommit).toHaveBeenLastCalledWith([{ x: 'a' }])
    })

    it('stays a single-line input when the field was never JSON', () => {
      const memory = { current: new Set<string>() }
      render(
        <StructuredValueField name="value" value="" onCommit={vi.fn()} jsonModeMemory={memory} />
      )
      expect(screen.getByRole('textbox').tagName).toBe('INPUT')
    })

    it('does not force JSON mode when the saved value is a scalar', () => {
      const memory = { current: new Set(['value']) }
      render(
        <StructuredValueField name="value" value="abc" onCommit={vi.fn()} jsonModeMemory={memory} />
      )
      expect(screen.getByRole('textbox').tagName).toBe('INPUT')
    })
  })

  it('commits the typed string in scalar mode', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value="" onCommit={onCommit} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'abc' } })
    expect(onCommit).toHaveBeenCalledWith('abc')
  })

  it('does not commit on focus and blur without typing', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value={arrayValue} onCommit={onCommit} />)
    fireEvent.focus(screen.getByRole('textbox'))
    fireEvent.blur(screen.getByRole('textbox'))
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('commits parsed JSON and keeps the text exactly as typed', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value={arrayValue} onCommit={onCommit} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '[{"x":"a"}]' } })
    expect(onCommit).toHaveBeenCalledWith([{ x: 'a' }])
    expect(screen.getByRole('textbox')).toHaveValue('[{"x":"a"}]')
  })

  it('commits a marker for invalid JSON and keeps the text', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value={arrayValue} onCommit={onCommit} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{bad' } })
    const marker = onCommit.mock.calls[0][0]
    expect(marker).toBeInstanceOf(InvalidJsonDraft)
    expect(marker.scalar).toBe(false)
    expect(screen.getByRole('textbox')).toHaveValue('{bad')
  })

  it('commits a scalar marker for scalar JSON', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value={arrayValue} onCommit={onCommit} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '42' } })
    expect(onCommit.mock.calls[0][0]).toMatchObject({ raw: '42', scalar: true })
  })

  it('commits undefined for empty text', () => {
    const onCommit = vi.fn()
    render(<StructuredValueField value={arrayValue} onCommit={onCommit} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
    expect(onCommit).toHaveBeenCalledWith(undefined)
  })

  it('replaces the text when the value changes to a different one (row removed)', () => {
    const { rerender } = render(<StructuredValueField value={[{ x: 1 }]} onCommit={vi.fn()} />)
    rerender(<StructuredValueField value={[{ x: 2 }]} onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveValue(JSON.stringify([{ x: 2 }], null, 2))
  })

  it('switches to the single-line input when the new value is a scalar', () => {
    const { rerender } = render(<StructuredValueField value={[{ x: 1 }]} onCommit={vi.fn()} />)
    rerender(<StructuredValueField value="plain" onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox').tagName).toBe('INPUT')
    expect(screen.getByRole('textbox')).toHaveValue('plain')
  })

  it('keeps the user text for a deep-equal copy or a marker with the same raw text', () => {
    const { rerender } = render(<StructuredValueField value={[1]} onCommit={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '[1,   2]' } })
    rerender(<StructuredValueField value={[1, 2]} onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveValue('[1,   2]')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{bad' } })
    rerender(<StructuredValueField value={new InvalidJsonDraft('{bad')} onCommit={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveValue('{bad')
  })

  it('calls onBeforeChange before onCommit', () => {
    const calls: string[] = []
    render(
      <StructuredValueField
        value={arrayValue}
        onBeforeChange={() => calls.push('before')}
        onCommit={() => calls.push('commit')}
      />
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '[]' } })
    expect(calls).toEqual(['before', 'commit'])
  })

  it('shows the error on the control', () => {
    render(
      <StructuredValueField value={arrayValue} onCommit={vi.fn()} error="Invalid JSON format" />
    )
    expect(screen.getByText('Invalid JSON format')).toBeInTheDocument()
  })

  describe('YAML-editor note on single-line values', () => {
    it.each([['[1]'], ['{"x": 42}'], ['  [1]'], ['\n{"x": 1}']])('shows the note for %j', (v) => {
      render(<StructuredValueField value={v} onCommit={vi.fn()} />)
      expect(screen.getByText(STRUCTURED_TEXT_NOTE)).toBeInTheDocument()
    })

    it.each([[''], ['high'], ['42']])('does not show the note for %j', (v) => {
      render(<StructuredValueField value={v} onCommit={vi.fn()} />)
      expect(screen.queryByText(STRUCTURED_TEXT_NOTE)).not.toBeInTheDocument()
    })

    it('shows the note when the caller warning is an empty string', () => {
      render(<StructuredValueField value="[1]" onCommit={vi.fn()} warning="" />)
      expect(screen.getByText(STRUCTURED_TEXT_NOTE)).toBeInTheDocument()
    })

    it('prefers a caller-supplied warning over the note', () => {
      render(<StructuredValueField value="[1]" onCommit={vi.fn()} warning="Caller warning" />)
      expect(screen.getByText('Caller warning')).toBeInTheDocument()
      expect(screen.queryByText(STRUCTURED_TEXT_NOTE)).not.toBeInTheDocument()
    })

    it('does not show the note in the multi-line JSON box', () => {
      render(<StructuredValueField value={[1]} onCommit={vi.fn()} />)
      expect(screen.getByRole('textbox').tagName).toBe('TEXTAREA')
      expect(screen.queryByText(STRUCTURED_TEXT_NOTE)).not.toBeInTheDocument()
    })

    it('renders the note amber and linked to the control via aria-describedby', () => {
      render(<StructuredValueField value="[1]" onCommit={vi.fn()} />)
      const note = screen.getByText(STRUCTURED_TEXT_NOTE)
      expect(note.className).toContain('input-warning-message')
      const describedBy = screen.getByRole('textbox').getAttribute('aria-describedby') ?? ''
      expect(describedBy.split(' ')).toContain(note.closest('[id]')?.id)
    })

    it('shows the note while typing and still commits the string', () => {
      const onCommit = vi.fn()
      const Harness = () => {
        const [v, setV] = useState<unknown>('')
        return (
          <StructuredValueField
            value={v}
            onCommit={(n) => {
              onCommit(n)
              setV(n)
            }}
          />
        )
      }
      render(<Harness />)
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"x": 42}' } })
      expect(screen.getByText(STRUCTURED_TEXT_NOTE)).toBeInTheDocument()
      expect(onCommit).toHaveBeenCalledWith('{"x": 42}')
    })
  })
})
