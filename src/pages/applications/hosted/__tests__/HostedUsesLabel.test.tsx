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

import HostedUsesLabel from '../HostedUsesLabel'

describe('HostedUsesLabel', () => {
  it('shows no icon', () => {
    const { container } = render(<HostedUsesLabel count={4} />)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('renders "total uses"', () => {
    const { rerender } = render(<HostedUsesLabel count={3} />)
    expect(screen.getByText('3 total uses')).toBeInTheDocument()
    rerender(<HostedUsesLabel count={1} />)
    expect(screen.getByText('1 total use')).toBeInTheDocument()
  })

  it('renders nothing for null or undefined', () => {
    const { container, rerender } = render(<HostedUsesLabel count={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<HostedUsesLabel count={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })
})
