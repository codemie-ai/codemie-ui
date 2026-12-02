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

import { act, render } from '@testing-library/react'
import { describe, it, expect, afterEach } from 'vitest'

import { LIGHT_THEME_KEY } from '@/constants'
import { themeService } from '@/utils/themeService'

import { useContentGradient } from '../ContentGradient'

const Probe = ({ visible }: { visible: boolean }) => {
  const g = useContentGradient(visible, { size: 'contain', position: 'bottom' })
  return (
    <div data-testid="box" className={g.className} style={g.style}>
      {g.layer}
    </div>
  )
}

const setTint = (value: string | null) => {
  if (value) document.documentElement.style.setProperty('--colors-surface-specific-gradient', value)
  else document.documentElement.style.removeProperty('--colors-surface-specific-gradient')
}

describe('useContentGradient', () => {
  afterEach(() => {
    setTint(null)
    act(() => themeService.setTheme(LIGHT_THEME_KEY))
  })

  it('uses the bundled image as CSS background without a tint', () => {
    const { getByTestId, queryByTestId } = render(<Probe visible />)
    expect(getByTestId('box').style.backgroundImage).toContain('url(')
    expect(queryByTestId('content-gradient-tint')).toBeNull()
  })

  it('renders a masked brand layer and no CSS image with a tint', () => {
    setTint('10 20 30')
    const { getByTestId } = render(<Probe visible />)
    const layer = getByTestId('content-gradient-tint')
    expect(layer.style.backgroundColor).toBe('rgb(10, 20, 30)')
    expect(layer).toHaveAttribute('aria-hidden', 'true')
    expect(getByTestId('box').style.backgroundImage).toBe('none')
    expect(getByTestId('box')).toHaveClass('relative', 'isolate')
  })

  it('shows nothing when not visible, with or without a tint', () => {
    setTint('10 20 30')
    const { getByTestId, queryByTestId } = render(<Probe visible={false} />)
    expect(queryByTestId('content-gradient-tint')).toBeNull()
    expect(getByTestId('box').style.backgroundImage).toBe('none')
  })
})
