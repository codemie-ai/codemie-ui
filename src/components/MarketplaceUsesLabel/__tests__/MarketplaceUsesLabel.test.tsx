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
import { describe, expect, it } from 'vitest'

import MarketplaceUsesLabel from '../MarketplaceUsesLabel'

describe('MarketplaceUsesLabel', () => {
  it('shows zero as "0 uses" and one as "1 use"', () => {
    const { rerender } = render(<MarketplaceUsesLabel count={0} />)
    expect(screen.getByText('0 uses')).toBeInTheDocument()
    rerender(<MarketplaceUsesLabel count={1} />)
    expect(screen.getByText('1 use')).toBeInTheDocument()
    expect(screen.getByLabelText('1 total use')).toBeInTheDocument()
  })

  it('uses a compact form with an exact aria-label', () => {
    render(<MarketplaceUsesLabel count={1234} />)
    expect(screen.getByText('1.2K uses')).toBeInTheDocument()
    expect(screen.getByLabelText('1,234 total uses')).toBeInTheDocument()
  })

  it('puts the diagram icon beside the count and carries the exact count in the tooltip', () => {
    render(<MarketplaceUsesLabel count={4} />)
    const label = screen.getByLabelText('4 total uses')
    expect(label.querySelector('svg')).not.toBeNull()
    expect(label).toHaveClass('gap-1')
    expect(label).toHaveAttribute('data-tooltip-content', '4 total uses')
  })
})
