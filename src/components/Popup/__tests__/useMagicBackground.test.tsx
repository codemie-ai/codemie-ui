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

import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMagicBackground } from '../useMagicBackground'

const mockUseTheme = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useTheme', () => ({ useTheme: mockUseTheme }))
vi.mock('@/assets/images/gradient-modal.png', () => ({ default: 'gradient-modal.png' }))

describe('useMagicBackground', () => {
  const html = document.documentElement

  beforeEach(() => {
    mockUseTheme.mockReturnValue({ appearance: null, theme: 'codemieDark' })
  })

  afterEach(() => {
    html.style.removeProperty('--brand-gradients')
    html.style.removeProperty('--colors-surface-specific-gradient')
  })

  it('returns nothing for a popup that is not magic', () => {
    expect(renderHook(() => useMagicBackground(false)).result.current).toEqual({})
  })

  it('uses the default image when the brand sets no token', () => {
    const { result } = renderHook(() => useMagicBackground(true))

    expect(result.current.className).toBeUndefined()
    expect(result.current.style).toMatchObject({ backgroundImage: 'url(gradient-modal.png)' })
  })

  it('recolours the image with the brand token and uses it as a mask', () => {
    html.style.setProperty('--colors-surface-specific-gradient', '20 184 166')
    const { result } = renderHook(() => useMagicBackground(true))

    expect(result.current.className).toContain('before:[mask-image:var(--popup-glow-image)]')
    expect(result.current.style).toEqual({
      '--popup-glow-tint': 'rgb(20 184 166)',
      '--popup-glow-image': 'url(gradient-modal.png)',
    })
  })

  it('ignores a token value that is not three channels', () => {
    html.style.setProperty('--colors-surface-specific-gradient', 'red')
    const { result } = renderHook(() => useMagicBackground(true))

    expect(result.current.style).toMatchObject({ backgroundImage: 'url(gradient-modal.png)' })
  })

  it('removes the glow when the brand sets gradients to none', () => {
    html.style.setProperty('--brand-gradients', 'none')
    html.style.setProperty('--colors-surface-specific-gradient', '20 184 166')

    expect(renderHook(() => useMagicBackground(true)).result.current).toEqual({})
  })

  // At the base commit every magic popup had the glow, whatever the Custom Appearance preset said.
  // Without a brand the look must not change, and every built-in preset sets gradients to false.
  it('keeps the default glow without a brand when the user turns gradients off', () => {
    mockUseTheme.mockReturnValue({ appearance: { gradients: false }, theme: 'custom' })

    const { result } = renderHook(() => useMagicBackground(true))

    expect(result.current.style).toMatchObject({ backgroundImage: 'url(gradient-modal.png)' })
  })

  it('keeps the brand tint when the user turns gradients off and the brand does not', () => {
    html.style.setProperty('--colors-surface-specific-gradient', '20 184 166')
    mockUseTheme.mockReturnValue({ appearance: { gradients: false }, theme: 'custom' })

    const { result } = renderHook(() => useMagicBackground(true))

    expect(result.current.style).toMatchObject({ '--popup-glow-tint': 'rgb(20 184 166)' })
  })

  it('reads the tint again when a preset changes the theme between light and dark', () => {
    html.style.setProperty('--colors-surface-specific-gradient', '10 20 30')
    mockUseTheme.mockReturnValue({ appearance: {}, theme: 'custom', isDark: true })
    const { result, rerender } = renderHook(() => useMagicBackground(true))
    expect(result.current.style).toMatchObject({ '--popup-glow-tint': 'rgb(10 20 30)' })

    // The token has another value in the other theme; `theme` stays "custom", only `isDark` changes.
    html.style.setProperty('--colors-surface-specific-gradient', '200 100 50')
    mockUseTheme.mockReturnValue({ appearance: {}, theme: 'custom', isDark: false })
    rerender()

    expect(result.current.style).toMatchObject({ '--popup-glow-tint': 'rgb(200 100 50)' })
  })
})
