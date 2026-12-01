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
import { describe, it, expect, vi } from 'vitest'

import { RuntimeFinding } from '@/types/entity/workflow'

import FindingsGroup from '../FindingsGroup'

const finding = (over: Partial<RuntimeFinding>): RuntimeFinding => ({
  id: 'f1',
  executionStateId: 's1',
  stateId: 'n1',
  iterationKey: '',
  check: 'input',
  field: 'topic',
  expected: 'string',
  actual: 'null',
  mode: 'warn',
  message: 'msg',
  provenance: null,
  ...over,
})

describe('FindingsGroup', () => {
  it('renders the heading with count', () => {
    render(<FindingsGroup check="input" findings={[finding({}), finding({ id: 'f2' })]} />)
    expect(screen.getByText('Input contract (2 findings)')).toBeInTheDocument()
  })

  it('uses the output heading and singular', () => {
    render(<FindingsGroup check="output" findings={[finding({ check: 'output' })]} />)
    expect(screen.getByText('Output contract (1 finding)')).toBeInTheDocument()
  })

  it('renders nothing without findings', () => {
    const { container } = render(<FindingsGroup check="input" findings={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders message as literal text', () => {
    const message = '<img src=x onerror=1>**b**'
    const { container } = render(<FindingsGroup check="input" findings={[finding({ message })]} />)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })

  it('hides the field row when empty or missing', () => {
    const { rerender } = render(<FindingsGroup check="input" findings={[finding({ field: '' })]} />)
    expect(screen.queryByText('Field')).toBeNull()
    rerender(<FindingsGroup check="input" findings={[finding({ field: undefined })]} />)
    expect(screen.queryByText('Field')).toBeNull()
    rerender(<FindingsGroup check="input" findings={[finding({})]} />)
    expect(screen.getByText('Field')).toBeInTheDocument()
  })

  it('orders strict before warn', () => {
    render(
      <FindingsGroup
        check="input"
        findings={[
          finding({ id: 'w', message: 'warn one' }),
          finding({ id: 's', message: 'strict one', mode: 'strict' }),
        ]}
      />
    )
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('strict one')
    expect(items[1]).toHaveTextContent('warn one')
  })

  it('links provenance nodes with a run and leaves others plain', () => {
    const onSelectNode = vi.fn()
    const states = [{ id: 'rec-a', name: 'A', resolvedId: 'A', started_at: '2026-01-01' }]
    render(
      <FindingsGroup
        check="input"
        states={states as never}
        onSelectNode={onSelectNode}
        findings={[
          finding({
            provenance: {
              available: true,
              producers: ['A', 'Z'],
              overwrittenBy: null,
              removedBy: null,
            },
          }),
        ]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'A' }))
    expect(onSelectNode).toHaveBeenCalledWith('rec-a')
    expect(screen.queryByRole('button', { name: 'Z' })).toBeNull()
    expect(screen.getByText(/Expected from/)).toBeInTheDocument()
  })
})
