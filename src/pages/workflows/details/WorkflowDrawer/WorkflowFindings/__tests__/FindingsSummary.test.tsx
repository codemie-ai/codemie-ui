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

import FindingsSummary from '../FindingsSummary'

describe('FindingsSummary', () => {
  it('renders nothing with no findings and nothing dropped', () => {
    const { container } = render(
      <FindingsSummary total={0} nodes={0} dropped={0} hasStrict={false} onSelect={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('uses singular and plural text', () => {
    const { rerender } = render(
      <FindingsSummary total={1} nodes={1} dropped={0} hasStrict={false} onSelect={vi.fn()} />
    )
    expect(screen.getByText('1 contract finding on 1 node')).toBeInTheDocument()
    rerender(
      <FindingsSummary total={3} nodes={2} dropped={0} hasStrict={false} onSelect={vi.fn()} />
    )
    expect(screen.getByText('3 contract findings on 2 nodes')).toBeInTheDocument()
    expect(screen.queryByText(/not shown/)).not.toBeInTheDocument()
  })

  it('shows the dropped count and calls onSelect', () => {
    const onSelect = vi.fn()
    render(<FindingsSummary total={105} nodes={1} dropped={5} hasStrict onSelect={onSelect} />)
    expect(screen.getByText('5 not shown')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button'))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('uses the error style when strict, else the warning style', () => {
    const { rerender } = render(
      <FindingsSummary total={1} nodes={1} dropped={0} hasStrict onSelect={vi.fn()} />
    )
    expect(screen.getByRole('button').className).toContain('text-text-error')
    rerender(
      <FindingsSummary total={1} nodes={1} dropped={0} hasStrict={false} onSelect={vi.fn()} />
    )
    expect(screen.getByRole('button').className).not.toContain('text-text-error')
  })
})
