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

import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Thought } from '@/types/entity/conversation'
import type { GatewaySummaryRow } from '@/utils/gatewayGrouping'

import { GatewayHostSummary } from '../GatewayHostSummary'

const records = (n: number): Thought[] =>
  Array.from({ length: n }, (_, i) => ({ id: `g${i}`, message: `GET ${i}` } as Thought))

const summaryOf = (count: number, denied = 0): GatewaySummaryRow => ({
  kind: 'summary',
  key: 'gwsum:setup:github.com',
  host: 'github.com',
  count,
  denied,
  thoughts: records(count),
})

const renderRow = (thought: Thought) => <span data-testid="row">{thought.id}</span>

// The virtualizer sizes its scroll element from offsetWidth and offsetHeight, which jsdom leaves at 0
const mockElementSize = () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
}

const toggle = () => screen.getByRole('button', { name: /github\.com/ })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('GatewayHostSummary', () => {
  it('labels the host and its request count', () => {
    render(<GatewayHostSummary summary={summaryOf(6)} renderRow={renderRow} />)
    expect(toggle()).toHaveTextContent('github.com: 6 allowed')
    expect(toggle()).not.toHaveTextContent('denied')
  })

  it('adds the denied count when there are denied requests', () => {
    render(<GatewayHostSummary summary={summaryOf(6, 2)} renderRow={renderRow} />)
    expect(toggle()).toHaveTextContent('github.com: 6 allowed, 2 denied')
  })

  it('renders no rows while collapsed', () => {
    const spy = vi.fn(renderRow)
    render(<GatewayHostSummary summary={summaryOf(6)} renderRow={spy} />)
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('gateway-host-rows')).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('renders only the visible window of a long list once expanded', async () => {
    mockElementSize()
    const spy = vi.fn(renderRow)
    render(<GatewayHostSummary summary={summaryOf(1000)} renderRow={spy} />)

    await act(async () => {
      await userEvent.click(toggle())
    })

    const rows = within(screen.getByTestId('gateway-host-rows')).getAllByTestId('row')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThan(60)
    expect(spy.mock.calls.length).toBeLessThan(60)
  })

  it('keeps the expansion when the count grows', async () => {
    mockElementSize()
    const { rerender } = render(
      <GatewayHostSummary summary={summaryOf(1000)} renderRow={renderRow} />
    )
    await act(async () => {
      await userEvent.click(toggle())
    })
    const listBefore = screen.getByTestId('gateway-host-rows')

    rerender(<GatewayHostSummary summary={summaryOf(1001)} renderRow={renderRow} />)

    expect(toggle()).toHaveTextContent('github.com: 1001 allowed')
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('gateway-host-rows')).toBe(listBefore)
  })
})
