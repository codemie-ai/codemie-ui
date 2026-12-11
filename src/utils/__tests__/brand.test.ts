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

import { APP_TITLE } from '@/constants/pageTitles'

import {
  applyBrandToDocument,
  areBrandGradientsEnabled,
  brandAssetUrl,
  brandCssUrl,
  getBrand,
  getBrandGradientTint,
  getBrandLogoSrc,
  getProductName,
  notifyBrandStylesLoaded,
  resetBrandErrorLog,
  subscribeToBrandStyles,
} from '../brand'

const setEnv = (env: Record<string, unknown> | undefined) => {
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = env
}

beforeEach(() => {
  resetBrandErrorLog()
  setEnv(undefined)
})

describe('getBrand validation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs the failing key once and returns null for an invalid BRAND', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    setEnv({ BRAND: { product: { name: 'Acme', shortName: 5 }, assets: {} } })
    expect(getBrand()).toBeNull()
    expect(getBrand()).toBeNull()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toContain('BRAND.product.shortName')
  })

  it('rejects a non-string asset file name', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    setEnv({
      BRAND: { product: { name: 'Acme', shortName: 'A' }, assets: { logoLight: { a: 1 } } },
    })
    expect(getBrand()).toBeNull()
    expect(spy.mock.calls[0][0]).toContain('BRAND.assets.logoLight')
  })

  it.each(['../x.svg', 'a b.svg', '.hidden.svg', 'a"b.svg', `${'a'.repeat(101)}.svg`])(
    'rejects unsafe asset file name %s',
    (name) => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      setEnv({
        BRAND: { product: { name: 'Acme', shortName: 'A' }, assets: { manifest: name } },
      })
      expect(getBrand()).toBeNull()
      expect(spy).toHaveBeenCalled()
    }
  )

  it('does not log when BRAND is simply absent', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    setEnv({})
    expect(getBrand()).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('getBrand', () => {
  it('returns null when _env_ is absent', () => {
    expect(getBrand()).toBeNull()
  })

  it('returns null when BRAND is absent', () => {
    setEnv({})
    expect(getBrand()).toBeNull()
  })

  it('returns null when BRAND is malformed (missing product)', () => {
    setEnv({ BRAND: { assets: {} } })
    expect(getBrand()).toBeNull()
  })

  it('returns null when BRAND.product.name is empty string', () => {
    setEnv({
      BRAND: {
        product: { name: '', shortName: 'X' },
        assets: { logoLight: 'a.svg', logoDark: 'b.svg' },
      },
    })
    expect(getBrand()).toBeNull()
  })

  it('returns parsed BrandConfig when BRAND is valid with assets', () => {
    setEnv({
      BRAND: {
        product: { name: 'Acme', shortName: 'A' },
        assets: {
          logoLight: 'logo-light.svg',
          logoDark: 'logo-dark.svg',
          favicon: 'favicon.ico',
          faviconSvg: 'favicon.svg',
          manifest: 'site.webmanifest',
        },
      },
    })
    expect(getBrand()).toMatchObject({ product: { name: 'Acme' } })
  })

  it('returns parsed BrandConfig when BRAND is valid without assets', () => {
    setEnv({ BRAND: { product: { name: 'Acme', shortName: 'A' }, assets: {} } })
    expect(getBrand()?.product.name).toBe('Acme')
  })
})

const fullBrand = {
  product: { name: 'Acme <b>Suite</b>', shortName: 'A' },
  assets: {
    logoLight: 'logo-light.svg',
    logoDark: 'logo-dark.svg',
    favicon: 'favicon.ico',
    faviconSvg: 'favicon.svg',
    manifest: 'site.webmanifest',
  },
}

describe('brand asset urls', () => {
  it('builds asset and css urls from the deployment base', () => {
    expect(brandAssetUrl('logo-dark.svg')).toBe('/brand/logo-dark.svg')
    expect(brandCssUrl()).toBe('/brand.css')
  })

  it('encodes unsafe filename characters', () => {
    expect(brandAssetUrl('a b"c.svg')).toBe('/brand/a%20b%22c.svg')
  })

  it('picks the logo matching the theme and returns null without a logo pair', () => {
    expect(getBrandLogoSrc(fullBrand, true)).toBe('/brand/logo-dark.svg')
    expect(getBrandLogoSrc(fullBrand, false)).toBe('/brand/logo-light.svg')
    expect(getBrandLogoSrc({ ...fullBrand, assets: {} }, true)).toBeNull()
    expect(getBrandLogoSrc(null, true)).toBeNull()
  })

  describe('single configured logo', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('uses logoLight for both themes and warns once naming logoDark', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const brand = { ...fullBrand, assets: { logoLight: 'logo-light.svg' } }
      expect(getBrandLogoSrc(brand, true)).toBe('/brand/logo-light.svg')
      expect(getBrandLogoSrc(brand, false)).toBe('/brand/logo-light.svg')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toContain('logoDark')
    })

    it('uses logoDark for both themes and warns once naming logoLight', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const brand = { ...fullBrand, assets: { logoDark: 'logo-dark.svg' } }
      expect(getBrandLogoSrc(brand, true)).toBe('/brand/logo-dark.svg')
      expect(getBrandLogoSrc(brand, false)).toBe('/brand/logo-dark.svg')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toContain('logoLight')
    })

    it('does not warn when both logos are set', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      getBrandLogoSrc(fullBrand, true)
      expect(spy).not.toHaveBeenCalled()
    })
  })
})

describe('applyBrandToDocument', () => {
  beforeEach(() => {
    document.head.innerHTML = `
      <link rel="icon" href="/assets/favicon-hash.ico" />
      <link rel="manifest" href="/assets/site-hash.webmanifest" />`
    document.title = 'EPAM AI/Run CodeMie'
  })

  it('replaces the Loading title with the default title when no brand is configured', () => {
    setEnv({})
    document.title = 'Loading...'
    applyBrandToDocument()
    expect(document.title).toBe(APP_TITLE)
  })

  it('leaves favicon, manifest and brand.css untouched when no brand is configured', () => {
    applyBrandToDocument()
    expect(document.title).toBe(APP_TITLE)
    expect(document.head.querySelector('link[href="/brand.css"]')).toBeNull()
    expect(document.head.querySelector('link[rel="icon"]')).toHaveAttribute(
      'href',
      '/assets/favicon-hash.ico'
    )
  })

  it('replaces favicon and manifest, sets the title and appends brand.css last', () => {
    setEnv({ BRAND: fullBrand })
    applyBrandToDocument()

    expect(document.title).toBe('Acme <b>Suite</b>')
    const icons = [...document.head.querySelectorAll('link[rel="icon"]')]
    expect(icons.map((l) => l.getAttribute('href'))).toEqual([
      '/brand/favicon.ico',
      '/brand/favicon.svg',
    ])
    expect(document.head.querySelector('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/brand/site.webmanifest'
    )
    expect(document.head.lastElementChild).toHaveAttribute('href', '/brand.css')
    expect(document.head.querySelector('b')).toBeNull()
  })

  it('removes the existing svg icon link when only faviconSvg is set', () => {
    document.head.innerHTML +=
      '<link rel="icon" href="/assets/favicon-hash.svg" type="image/svg+xml" />'
    setEnv({ BRAND: { ...fullBrand, assets: { faviconSvg: 'favicon.svg' } } })
    applyBrandToDocument()

    const svgIcons = [...document.head.querySelectorAll('link[rel="icon"][type="image/svg+xml"]')]
    expect(svgIcons.map((l) => l.getAttribute('href'))).toEqual(['/brand/favicon.svg'])
    expect(document.head.querySelector('link[href="/assets/favicon-hash.ico"]')).not.toBeNull()
  })

  it('still loads brand.css when the brand has no assets', () => {
    setEnv({ BRAND: { ...fullBrand, assets: {} } })
    applyBrandToDocument()
    expect(document.head.lastElementChild).toHaveAttribute('href', '/brand.css')
    expect(document.head.querySelector('link[rel="icon"]')).toHaveAttribute(
      'href',
      '/assets/favicon-hash.ico'
    )
  })
})

describe('getBrandGradientTint', () => {
  const html = document.documentElement

  afterEach(() => {
    html.style.removeProperty('--colors-surface-specific-gradient')
  })

  it('returns null when the brand sets no gradient token', () => {
    expect(getBrandGradientTint()).toBeNull()
  })

  it('returns the channels of the token', () => {
    html.style.setProperty('--colors-surface-specific-gradient', ' 20 184 166 ')

    expect(getBrandGradientTint()).toBe('20 184 166')
  })

  it.each(['red', '1 2', '300 0 0', '1 2 3 4', 'url(x) 1 2', '-1 0 0'])(
    'returns null for the invalid value %s',
    (value) => {
      html.style.setProperty('--colors-surface-specific-gradient', value)

      expect(getBrandGradientTint()).toBeNull()
    }
  )
})

describe('areBrandGradientsEnabled', () => {
  const html = document.documentElement

  afterEach(() => {
    html.style.removeProperty('--brand-gradients')
  })

  it('is true when the brand does not set the option', () => {
    expect(areBrandGradientsEnabled()).toBe(true)
  })

  it('is false when the brand sets it to none', () => {
    html.style.setProperty('--brand-gradients', ' none ')

    expect(areBrandGradientsEnabled()).toBe(false)
  })

  it.each(['default', 'None2', 'red', ''])('is true for the value "%s"', (value) => {
    html.style.setProperty('--brand-gradients', value)

    expect(areBrandGradientsEnabled()).toBe(true)
  })
})

describe('getProductName', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns CodeMie when no brand is set', () => {
    expect(getProductName()).toBe('CodeMie')
  })

  it('returns CodeMie when the brand is invalid', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setEnv({ BRAND: { product: { name: 'Acme', shortName: 5 }, assets: {} } })
    expect(getProductName()).toBe('CodeMie')
  })

  it('returns the brand product name when set', () => {
    setEnv({ BRAND: { product: { name: 'Acme', shortName: 'AC' }, assets: {} } })
    expect(getProductName()).toBe('Acme')
  })
})

describe('subscribeToBrandStyles', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
  })

  it('calls the listener when a brand stylesheet loads, and not after it is removed', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToBrandStyles(listener)

    notifyBrandStylesLoaded()
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    notifyBrandStylesLoaded()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('notifies when the brand.css link that applyBrandToDocument adds finishes loading', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToBrandStyles(listener)
    setEnv({ BRAND: fullBrand })

    applyBrandToDocument()
    document.head.querySelector('link[href="/brand.css"]')!.dispatchEvent(new Event('load'))

    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('notifies when the brand.css link of index.html is still loading and finishes later', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToBrandStyles(listener)
    document.head.innerHTML = '<link rel="stylesheet" href="/brand.css" id="first" />'

    applyBrandToDocument()
    document.getElementById('first')!.dispatchEvent(new Event('load'))

    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('does not watch other stylesheets', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToBrandStyles(listener)
    document.head.innerHTML = '<link rel="stylesheet" href="/assets/app.css" id="other" />'

    applyBrandToDocument()
    document.getElementById('other')!.dispatchEvent(new Event('load'))

    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })
})
