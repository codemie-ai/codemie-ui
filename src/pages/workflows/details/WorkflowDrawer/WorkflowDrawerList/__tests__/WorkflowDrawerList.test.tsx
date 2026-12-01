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

import WorkflowDrawerList from '../WorkflowDrawerList'

vi.mock('../../../WorkflowStateIcon', () => ({ default: () => <svg /> }))

const states = [
  {
    id: 'it',
    name: 'Loop',
    type: 'iterator',
    status: 'Succeeded',
    items: [
      { id: 'a', name: 'i0', iteration_number: 0 },
      { id: 'b', name: 'i1', iteration_number: 1 },
    ],
  },
] as never

describe('WorkflowDrawerList findings', () => {
  it('sums child findings on a collapsed iterator row', () => {
    const map = new Map([
      ['a', { count: 1, hasStrict: false }],
      ['b', { count: 2, hasStrict: true }],
    ])
    render(
      <WorkflowDrawerList
        states={states}
        stateId={null}
        onSelectedStateIdChange={vi.fn()}
        findingsByRecord={map}
      />
    )
    expect(screen.getByText('3 findings')).toBeInTheDocument()
  })

  it('renders no chip without the prop', () => {
    render(<WorkflowDrawerList states={states} stateId={null} onSelectedStateIdChange={vi.fn()} />)
    expect(screen.queryByText(/finding/)).not.toBeInTheDocument()
  })

  describe('summary and selection', () => {
    const summary = { total: 105, nodes: 1, dropped: 5, hasStrict: true }
    const map = new Map([['b', { count: 2, hasStrict: true }]])

    it('renders the summary and selects the first finding row, expanding a collapsed group', () => {
      const onSelect = vi.fn()
      const { rerender } = render(
        <WorkflowDrawerList
          states={states}
          stateId={null}
          onSelectedStateIdChange={onSelect}
          findingsByRecord={map}
          findingsSummary={summary}
        />
      )
      expect(screen.getByText('105 contract findings on 1 node')).toBeInTheDocument()
      expect(screen.getByText('5 not shown')).toBeInTheDocument()
      expect(screen.queryByText('i1')).not.toBeInTheDocument()

      fireEvent.click(screen.getByText('105 contract findings on 1 node'))
      expect(onSelect).toHaveBeenCalledWith('b')

      rerender(
        <WorkflowDrawerList
          states={states}
          stateId="b"
          onSelectedStateIdChange={onSelect}
          findingsByRecord={map}
          findingsSummary={summary}
        />
      )
      expect(screen.getByText('i1')).toBeInTheDocument()
    })

    it('expands a collapsed group when a hidden row is selected programmatically', () => {
      const { rerender } = render(
        <WorkflowDrawerList states={states} stateId={null} onSelectedStateIdChange={vi.fn()} />
      )
      rerender(<WorkflowDrawerList states={states} stateId="a" onSelectedStateIdChange={vi.fn()} />)
      expect(screen.getByText('i0')).toBeInTheDocument()
    })

    it('scrolls a programmatically selected row into view, inside a group it expands', () => {
      const scrollIntoView = vi.mocked(Element.prototype.scrollIntoView)
      const { rerender } = render(
        <WorkflowDrawerList states={states} stateId={null} onSelectedStateIdChange={vi.fn()} />
      )
      scrollIntoView.mockClear()

      rerender(<WorkflowDrawerList states={states} stateId="b" onSelectedStateIdChange={vi.fn()} />)

      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByText('i1').closest('button'))
    })

    it('selects nothing when no row has a finding yet but still shows the summary', () => {
      const onSelect = vi.fn()
      render(
        <WorkflowDrawerList
          states={states}
          stateId={null}
          onSelectedStateIdChange={onSelect}
          findingsByRecord={new Map()}
          findingsSummary={summary}
        />
      )
      fireEvent.click(screen.getByText('105 contract findings on 1 node'))
      expect(onSelect).not.toHaveBeenCalled()
    })

    it('updates the summary on rerender without remounting', () => {
      const { rerender } = render(
        <WorkflowDrawerList
          states={states}
          stateId={null}
          onSelectedStateIdChange={vi.fn()}
          findingsSummary={{ ...summary, total: 1, dropped: 0 }}
        />
      )
      const el = screen.getByText('1 contract finding on 1 node')
      rerender(
        <WorkflowDrawerList
          states={states}
          stateId={null}
          onSelectedStateIdChange={vi.fn()}
          findingsSummary={{ ...summary, total: 2, dropped: 0 }}
        />
      )
      expect(screen.getByText('2 contract findings on 1 node')).toBe(el)
    })
  })
})
