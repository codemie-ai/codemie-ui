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

import { useGradientsEnabled } from '../useGradientsEnabled'

const mockUseTheme = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useTheme', () => ({ useTheme: mockUseTheme }))

describe('useGradientsEnabled', () => {
  const html = document.documentElement

  beforeEach(() => {
    mockUseTheme.mockReturnValue({ appearance: null })
  })

  afterEach(() => {
    html.style.removeProperty('--brand-gradients')
  })

  it('is true by default', () => {
    expect(renderHook(() => useGradientsEnabled()).result.current).toBe(true)
  })

  it('follows the Custom Appearance setting', () => {
    mockUseTheme.mockReturnValue({ appearance: { gradients: false } })
    expect(renderHook(() => useGradientsEnabled()).result.current).toBe(false)

    mockUseTheme.mockReturnValue({ appearance: { gradients: true } })
    expect(renderHook(() => useGradientsEnabled()).result.current).toBe(true)
  })

  it('is false when the brand sets the option to none', () => {
    html.style.setProperty('--brand-gradients', 'none')

    expect(renderHook(() => useGradientsEnabled()).result.current).toBe(false)
  })

  it('lets the brand win over Custom Appearance', () => {
    html.style.setProperty('--brand-gradients', 'none')
    mockUseTheme.mockReturnValue({ appearance: { gradients: true } })

    expect(renderHook(() => useGradientsEnabled()).result.current).toBe(false)
  })
})
