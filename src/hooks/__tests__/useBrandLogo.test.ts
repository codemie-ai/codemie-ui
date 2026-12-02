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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { resetBrandErrorLog } from '@/utils/brand'

import { useBrandLogo } from '../useBrandLogo'

const setBrand = (assets?: Record<string, string>) => {
  resetBrandErrorLog()
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = assets
    ? { BRAND: { product: { name: 'Acme AI', shortName: 'AC' }, assets } }
    : undefined
}

describe('useBrandLogo', () => {
  afterEach(() => {
    setBrand()
    vi.restoreAllMocks()
  })

  it('returns no logo when no brand is set', () => {
    const { result } = renderHook(() => useBrandLogo(false))

    expect(result.current.src).toBeNull()
  })

  it('returns no logo when the brand has no logo files', () => {
    setBrand({})

    const { result } = renderHook(() => useBrandLogo(true))

    expect(result.current.src).toBeNull()
  })

  it('returns the logo of the active theme', () => {
    setBrand({ logoLight: 'acme-light.svg', logoDark: 'acme-dark.svg' })

    const light = renderHook(() => useBrandLogo(false))
    const dark = renderHook(() => useBrandLogo(true))

    expect(light.result.current.src).toMatch(/\/brand\/acme-light\.svg$/)
    expect(dark.result.current.src).toMatch(/\/brand\/acme-dark\.svg$/)
  })

  it('returns no logo after the image failed to load, and logs the URL once', () => {
    setBrand({ logoLight: 'acme-light.svg', logoDark: 'acme-dark.svg' })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = renderHook(() => useBrandLogo(false))
    const failedSrc = result.current.src

    act(() => result.current.onError())

    expect(result.current.src).toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0][0]).toContain(failedSrc as string)
  })
})
