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

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { notifyBrandStylesLoaded } from '@/utils/brand'

import { useBrandGradientTint } from '../useBrandGradientTint'

const mockUseTheme = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useTheme', () => ({ useTheme: mockUseTheme }))

describe('useBrandGradientTint', () => {
  const html = document.documentElement

  beforeEach(() => {
    mockUseTheme.mockReturnValue({ theme: 'dark', isDark: true })
  })

  afterEach(() => {
    html.style.removeProperty('--colors-surface-specific-gradient')
  })

  it('is null when the brand sets no gradient color', () => {
    expect(renderHook(() => useBrandGradientTint()).result.current).toBeNull()
  })

  it('reads the gradient color of the brand', () => {
    html.style.setProperty('--colors-surface-specific-gradient', '255 122 26')

    expect(renderHook(() => useBrandGradientTint()).result.current).toBe('255 122 26')
  })

  it('adopts the color when the brand stylesheet loads after the screen opened', () => {
    const { result } = renderHook(() => useBrandGradientTint())
    expect(result.current).toBeNull()

    html.style.setProperty('--colors-surface-specific-gradient', '10 20 30')
    act(() => notifyBrandStylesLoaded())

    expect(result.current).toBe('10 20 30')
  })

  it('does not miss a stylesheet that loads between the first read and the subscription', () => {
    let first = true
    const { result } = renderHook(() => {
      const tint = useBrandGradientTint()
      if (first) {
        first = false
        html.style.setProperty('--colors-surface-specific-gradient', '1 2 3') // arrives while the screen opens
      }

      return tint
    })

    expect(result.current).toBe('1 2 3')
  })

  it('stops listening when the screen closes', () => {
    const { unmount } = renderHook(() => useBrandGradientTint())
    unmount()

    expect(() => act(() => notifyBrandStylesLoaded())).not.toThrow()
  })
})
