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
import { beforeEach, describe, it, expect, vi } from 'vitest'

import DetailsSidebar from '../DetailsSidebar'

const mockUseGradientsEnabled = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useGradientsEnabled', () => ({ useGradientsEnabled: mockUseGradientsEnabled }))

describe('DetailsSidebar', () => {
  beforeEach(() => {
    mockUseGradientsEnabled.mockReturnValue(true)
  })

  it('renders its children', () => {
    const childContent = 'Child element'

    render(
      <DetailsSidebar>
        <p>{childContent}</p>{' '}
      </DetailsSidebar>
    )

    expect(screen.getByText(childContent)).toBeInTheDocument()
  })

  it('draws the decorative glow when gradients are enabled', () => {
    const { container } = render(<DetailsSidebar>content</DetailsSidebar>)

    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  it('draws no glow when gradients are disabled', () => {
    mockUseGradientsEnabled.mockReturnValue(false)

    const { container } = render(<DetailsSidebar>content</DetailsSidebar>)

    expect(container.querySelector('svg')).not.toBeInTheDocument()
  })
})
