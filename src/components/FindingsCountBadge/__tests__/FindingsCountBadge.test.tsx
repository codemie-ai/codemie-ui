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
import { describe, it, expect } from 'vitest'

import FindingsCountBadge from '../FindingsCountBadge'

describe('FindingsCountBadge', () => {
  it('renders nothing at zero', () => {
    const { container } = render(<FindingsCountBadge count={0} hasStrict={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('uses singular for one', () => {
    render(<FindingsCountBadge count={1} hasStrict={false} />)
    expect(screen.getByText('1 finding')).toBeInTheDocument()
  })

  it('uses plural and warn colour', () => {
    render(<FindingsCountBadge count={3} hasStrict={false} />)
    expect(screen.getByText('3 findings').className).toContain('aborted')
  })

  it('uses error colour when strict', () => {
    render(<FindingsCountBadge count={2} hasStrict />)
    expect(screen.getByText('2 findings').className).toContain('error')
  })
})
