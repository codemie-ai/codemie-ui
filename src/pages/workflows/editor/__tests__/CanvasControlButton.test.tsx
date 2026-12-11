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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import CanvasControlButton from '../CanvasControlButton'

vi.mock('@xyflow/react', () => ({
  ControlButton: ({
    children,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children?: React.ReactNode }) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
}))

const TestIcon = (props: React.SVGProps<SVGSVGElement>) => <svg data-testid="icon" {...props} />

describe('CanvasControlButton', () => {
  afterEach(cleanup)

  it('sets the icon color from the icon.primary token, so a brand can change it', () => {
    render(<CanvasControlButton onClick={vi.fn()} title="Zoom in" icon={TestIcon} />)

    expect(screen.getByTitle('Zoom in').className).toContain('!text-icon-primary')
  })

  it('calls onClick', () => {
    const onClick = vi.fn()
    render(<CanvasControlButton onClick={onClick} title="Zoom in" icon={TestIcon} />)

    fireEvent.click(screen.getByTitle('Zoom in'))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
