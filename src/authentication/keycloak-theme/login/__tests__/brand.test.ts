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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applyBrandToHead, BRAND_CSS_TIMEOUT_MS, resolveBrand } from '../brand'
import { VENDOR_DEFAULT_TAB_TITLE, VENDOR_DEFAULT_THEME_NAME } from '../vendorDefault'

const valid = {
  'brand.version': '1',
  'brand.product.name': 'Acme Suite',
  'brand.logo.light': 'logo-light.svg',
  'brand.logo.dark': 'logo-dark.svg',
}

describe('resolveBrand', () => {
  const spy = () => vi.spyOn(console, 'error').mockImplementation(() => {})

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns branded for valid keys', () => {
    expect(
      resolveBrand({ ...valid, 'brand.favicon': 'f.ico', 'brand.faviconSvg': 'f.svg' })
    ).toEqual({
      state: 'branded',
      productName: 'Acme Suite',
      logoLight: 'logo-light.svg',
      logoDark: 'logo-dark.svg',
      favicon: 'f.ico',
      faviconSvg: 'f.svg',
    })
  })

  it('returns unbranded when no brand key exists', () => {
    const error = spy()
    expect(resolveBrand({ parent: 'codemie' })).toEqual({ state: 'unbranded' })
    expect(error).not.toHaveBeenCalled()
  })

  it('returns vendor-default for the built-in default theme without brand keys', () => {
    const error = spy()
    expect(resolveBrand({ parent: 'codemie' }, VENDOR_DEFAULT_THEME_NAME)).toEqual({
      state: 'vendor-default',
    })
    expect(error).not.toHaveBeenCalled()
  })

  it('stays unbranded for any other theme name without brand keys', () => {
    expect(resolveBrand({}, 'acme').state).toBe('unbranded')
    expect(resolveBrand({}, 'codemie-base').state).toBe('unbranded')
  })

  it('does not hide an incomplete brand behind the vendor default', () => {
    spy()
    expect(resolveBrand({ 'brand.version': '1' }, VENDOR_DEFAULT_THEME_NAME).state).toBe(
      'incomplete'
    )
  })

  it('returns incomplete for a wrong version', () => {
    const error = spy()
    expect(resolveBrand({ ...valid, 'brand.version': '2' }).state).toBe('incomplete')
    expect(error).toHaveBeenCalled()
  })

  it('returns incomplete and names missing keys', () => {
    const error = spy()
    const { 'brand.logo.dark': _omit, ...rest } = valid
    expect(resolveBrand(rest).state).toBe('incomplete')
    expect(String(error.mock.calls[0].join(' '))).toContain('brand.logo.dark')
  })

  // biome-ignore lint/suspicious/noTemplateCurlyInString: literal placeholder text is intended
  it.each(['a ${x} b', 'a <b> c'])('returns incomplete for unsafe value %s', (name) => {
    spy()
    expect(resolveBrand({ ...valid, 'brand.product.name': name }).state).toBe('incomplete')
  })

  it('returns incomplete for a product name over 100 chars', () => {
    spy()
    expect(resolveBrand({ ...valid, 'brand.product.name': 'a'.repeat(101) }).state).toBe(
      'incomplete'
    )
  })

  it.each(['../x.svg', '.hidden.svg', 'a/b.svg', 'a b.svg'])('rejects logo filename %s', (file) => {
    spy()
    expect(resolveBrand({ ...valid, 'brand.logo.light': file }).state).toBe('incomplete')
  })

  it('returns incomplete for a bad optional favicon', () => {
    spy()
    expect(resolveBrand({ ...valid, 'brand.favicon': '../f.ico' }).state).toBe('incomplete')
  })
})

describe('applyBrandToHead', () => {
  const fresh = () => {
    document.head.innerHTML = ''
    document.title = ''
  }

  it('sets title, brand.css and favicon links when branded', () => {
    fresh()
    const brand = resolveBrand({ ...valid, 'brand.favicon': 'f.ico' })
    applyBrandToHead(document, brand, '/res', 'Sign in')
    expect(document.title).toBe('Acme Suite')
    const links = Array.from(document.head.querySelectorAll('link'))
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/res/css/brand.css',
      '/res/img/f.ico',
    ])
    expect(links[0].rel).toBe('stylesheet')
    expect(links[1].rel).toBe('icon')
  })

  it('adds no icon link for absent favicon keys', () => {
    fresh()
    applyBrandToHead(document, resolveBrand(valid), '/res', 'Sign in')
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(0)
  })

  it('adds the svg favicon with its type', () => {
    fresh()
    applyBrandToHead(document, resolveBrand({ ...valid, 'brand.faviconSvg': 'f.svg' }), '/res', 'x')
    const icon = document.head.querySelector('link[rel="icon"]')
    expect(icon?.getAttribute('type')).toBe('image/svg+xml')
  })

  it('uses the fallback title and no links when unbranded', () => {
    fresh()
    applyBrandToHead(document, { state: 'unbranded' }, '/res', 'My Realm')
    expect(document.title).toBe('My Realm')
    expect(document.head.querySelectorAll('link')).toHaveLength(0)
  })

  it('sets the vendor tab title and icons, and no brand.css, for the vendor default', async () => {
    await applyBrandToHead(document, { state: 'vendor-default' }, '/res', 'My Realm')
    expect(document.title).toBe(VENDOR_DEFAULT_TAB_TITLE)
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(2)
    expect(document.head.querySelector('link[rel="stylesheet"]')).toBeNull()
  })

  it('uses the fallback title when incomplete', () => {
    fresh()
    applyBrandToHead(document, { state: 'incomplete' }, '/res', 'Sign in')
    expect(document.title).toBe('Sign in')
    expect(document.head.querySelectorAll('link')).toHaveLength(0)
  })

  describe('stylesheet ready promise', () => {
    const brandCss = () => document.head.querySelector('link[rel="stylesheet"]') as HTMLLinkElement
    const settled = async (promise: Promise<void>) => {
      let done = false
      promise.then(() => {
        done = true
      })
      await Promise.resolve()
      await Promise.resolve()
      return done
    }

    afterEach(() => {
      vi.useRealTimers()
    })

    it('resolves at once when unbranded or incomplete', async () => {
      fresh()
      await expect(
        applyBrandToHead(document, { state: 'unbranded' }, '/res', 'x')
      ).resolves.toBeUndefined()
      await expect(
        applyBrandToHead(document, { state: 'incomplete' }, '/res', 'x')
      ).resolves.toBeUndefined()
    })

    it('stays pending until brand.css fires load', async () => {
      fresh()
      const ready = applyBrandToHead(document, resolveBrand(valid), '/res', 'x')
      expect(await settled(ready)).toBe(false)

      brandCss().dispatchEvent(new Event('load'))
      await expect(ready).resolves.toBeUndefined()
    })

    it('resolves when brand.css fails to load', async () => {
      fresh()
      const ready = applyBrandToHead(document, resolveBrand(valid), '/res', 'x')

      brandCss().dispatchEvent(new Event('error'))
      await expect(ready).resolves.toBeUndefined()
    })

    it('resolves after the timeout when brand.css never settles', async () => {
      fresh()
      vi.useFakeTimers()
      const ready = applyBrandToHead(document, resolveBrand(valid), '/res', 'x')
      expect(await settled(ready)).toBe(false)

      await vi.advanceTimersByTimeAsync(BRAND_CSS_TIMEOUT_MS)
      await expect(ready).resolves.toBeUndefined()
    })
  })
})
