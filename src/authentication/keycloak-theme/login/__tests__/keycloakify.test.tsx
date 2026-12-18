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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BRAND_CSS_TIMEOUT_MS } from '../brand'

const render = vi.fn()

vi.mock('react-dom/client', () => ({
  default: { createRoot: vi.fn(() => ({ render })) },
}))
vi.mock('../../kc.gen', () => ({ KcPage: () => null }))
vi.mock('@/utils/themeService', () => ({ themeService: { watchSystemTheme: vi.fn() } }))
vi.mock('@/assets/stylesheets/main.scss', () => ({}))
vi.mock('@/assets/stylesheets/vue_components.scss', () => ({}))

const baseContext = (properties: Record<string, string>, displayName = 'Realm') => ({
  properties,
  url: { resourcesPath: '/resources/x' },
  realm: { displayName },
})

const brandedContext = () =>
  baseContext({
    'brand.version': '1',
    'brand.product.name': 'Acme Suite',
    'brand.logo.light': 'l.svg',
    'brand.logo.dark': 'd.svg',
  })

const flush = async () => {
  for (let i = 0; i < 5; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: test steps must run in order
    await Promise.resolve()
  }
}

const load = async (kcContext: unknown) => {
  vi.resetModules()
  ;(window as any).kcContext = kcContext
  await import('../../keycloakify')
}

describe('keycloakify entry point', () => {
  beforeEach(() => {
    render.mockClear()
    document.head.innerHTML = ''
    document.body.innerHTML = '<div id="app"></div>'
    document.title = ''
  })

  afterEach(() => {
    vi.useRealTimers()
    delete (window as any).kcContext
  })

  it('applies the branded title and brand.css before render', async () => {
    await load(brandedContext())
    expect(document.title).toBe('Acme Suite')
    expect(document.head.querySelector("link[href$='/css/brand.css']")).not.toBeNull()
  })

  describe('render waits for brand.css', () => {
    const brandCss = () => document.head.querySelector("link[href$='/css/brand.css']")!

    it('does not render until brand.css fires load', async () => {
      await load(brandedContext())
      await flush()
      expect(render).not.toHaveBeenCalled()

      brandCss().dispatchEvent(new Event('load'))
      await flush()
      expect(render).toHaveBeenCalledTimes(1)
    })

    it('renders when brand.css fails to load', async () => {
      await load(brandedContext())
      await flush()
      expect(render).not.toHaveBeenCalled()

      brandCss().dispatchEvent(new Event('error'))
      await flush()
      expect(render).toHaveBeenCalledTimes(1)
    })

    it('renders after the timeout when brand.css never settles', async () => {
      vi.useFakeTimers()
      await load(brandedContext())
      await vi.advanceTimersByTimeAsync(BRAND_CSS_TIMEOUT_MS - 1)
      expect(render).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1)
      expect(render).toHaveBeenCalledTimes(1)
    })

    it('renders once when brand.css loads and the timeout fires later', async () => {
      vi.useFakeTimers()
      await load(brandedContext())
      brandCss().dispatchEvent(new Event('load'))
      await vi.advanceTimersByTimeAsync(BRAND_CSS_TIMEOUT_MS * 2)
      expect(render).toHaveBeenCalledTimes(1)
    })

    it('renders when applying the brand throws', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.doMock('../brand', () => ({
        BRAND_CSS_TIMEOUT_MS: 3000,
        resolveBrand: () => ({ state: 'branded' }),
        applyBrandToHead: () => {
          throw new Error('boom')
        },
      }))
      try {
        await load(brandedContext())
        await flush()
        expect(render).toHaveBeenCalledTimes(1)
        expect(consoleError).toHaveBeenCalled()
      } finally {
        vi.doUnmock('../brand')
        consoleError.mockRestore()
      }
    })

    it('renders without waiting when unbranded', async () => {
      await load(baseContext({}))
      await flush()
      expect(render).toHaveBeenCalledTimes(1)
    })
  })

  it('uses the realm display name when unbranded', async () => {
    await load(baseContext({}, 'My Realm'))
    expect(document.title).toBe('My Realm')
  })

  it('falls back to "Sign in" for an empty realm display name', async () => {
    await load(baseContext({}, '  '))
    expect(document.title).toBe('Sign in')
  })
})
