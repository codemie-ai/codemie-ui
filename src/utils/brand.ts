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

import { APP_TITLE } from '@/constants/pageTitles'

export interface BrandAssets {
  logoLight?: string
  logoDark?: string
  favicon?: string
  faviconSvg?: string
  manifest?: string
}

export interface BrandConfig {
  product: { name: string; shortName: string }
  assets: BrandAssets
}

// Same rule as FILE_NAME in authentication/keycloak-theme/login/brand.ts (kept as a copy: the
// Keycloak theme must not import this module).
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
const ASSET_KEYS: (keyof BrandAssets)[] = [
  'logoLight',
  'logoDark',
  'favicon',
  'faviconSvg',
  'manifest',
]

const reportedKeys = new Set<string>()

/** Clears the once-per-key error log. Intended for tests. */
export const resetBrandErrorLog = (): void => reportedKeys.clear()

const reportInvalid = (key: string): null => {
  if (!reportedKeys.has(key)) {
    reportedKeys.add(key)
    // eslint-disable-next-line no-console
    console.error(`BRAND config is invalid, using default branding. Failing key: ${key}`)
  }

  return null
}

/**
 * Reads the white-label BRAND object injected into window._env_ by the Helm ConfigMap.
 * Returns null when no (valid) brand is configured so callers fall back to defaults.
 * A present but invalid BRAND is reported once with console.error, naming the failing key.
 */
export function getBrand(): BrandConfig | null {
  try {
    const env = (window as unknown as { _env_?: Record<string, unknown> })._env_
    if (!env) return null

    const raw = env.BRAND
    if (raw === undefined || raw === null || raw === '') return null
    if (typeof raw !== 'object') return reportInvalid('BRAND')

    const brand = raw as Record<string, unknown>
    const product = brand.product as Record<string, unknown> | undefined
    if (!product || typeof product !== 'object') return reportInvalid('BRAND.product')
    if (typeof product.name !== 'string' || !product.name) {
      return reportInvalid('BRAND.product.name')
    }
    if (typeof product.shortName !== 'string') return reportInvalid('BRAND.product.shortName')

    const rawAssets = brand.assets ?? {}
    if (typeof rawAssets !== 'object' || Array.isArray(rawAssets)) {
      return reportInvalid('BRAND.assets')
    }

    const assets: BrandAssets = {}
    // eslint-disable-next-line no-restricted-syntax
    for (const key of ASSET_KEYS) {
      const value = (rawAssets as Record<string, unknown>)[key]
      if (value !== undefined && value !== null && value !== '') {
        if (typeof value !== 'string' || !FILE_NAME.test(value)) {
          return reportInvalid(`BRAND.assets.${key}`)
        }
        assets[key] = value
      }
    }

    return {
      product: { name: product.name, shortName: product.shortName },
      assets,
    }
  } catch {
    return null
  }
}

/** Visible product name: the brand product name, or "CodeMie" when no valid brand is set. */
export const getProductName = (): string => getBrand()?.product.name ?? 'CodeMie'

const brandBase = (): string => {
  const base = import.meta.env.BASE_URL || '/'

  return base.endsWith('/') ? base : `${base}/`
}

/** URL of a file delivered in the brand-assets ConfigMap, honouring the deployment base path. */
export function brandAssetUrl(filename: string): string {
  return `${brandBase()}brand/${encodeURIComponent(filename)}`
}

/** URL of the brand.css override sheet, honouring the deployment base path. */
export function brandCssUrl(): string {
  return `${brandBase()}brand.css`
}

/**
 * Returns the brand logo URL for the active theme, or null when the brand has no logo.
 * If only one of logoLight/logoDark is configured, that logo is used for both themes and the
 * missing key is reported once with console.warn.
 */
export function getBrandLogoSrc(brand: BrandConfig | null, isDark: boolean): string | null {
  const light = brand?.assets?.logoLight
  const dark = brand?.assets?.logoDark
  if (!light && !dark) return null

  if (!light || !dark) {
    const missing = light ? 'logoDark' : 'logoLight'
    const key = `BRAND.assets.${missing}.missing`
    if (!reportedKeys.has(key)) {
      reportedKeys.add(key)
      // eslint-disable-next-line no-console
      console.warn(
        `BRAND config has no assets.${missing}; using the configured logo for both themes.`
      )
    }
  }

  const file = isDark ? dark || light : light || dark

  return file ? brandAssetUrl(file) : null
}

const replaceHeadLink = (selector: string, attrs: Record<string, string>) => {
  document.head.querySelectorAll(selector).forEach((node) => node.remove())
  const link = document.createElement('link')
  Object.entries(attrs).forEach(([name, value]) => link.setAttribute(name, value))
  document.head.appendChild(link)
}

const brandStyleListeners = new Set<() => void>()

/**
 * Calls `listener` each time a brand stylesheet finishes loading, so a screen that is already open can read the
 * brand variables again. This covers a stylesheet that arrives late, for example after a failed first request.
 * Returns the function that removes the listener.
 */
export function subscribeToBrandStyles(listener: () => void): () => void {
  brandStyleListeners.add(listener)

  return () => {
    brandStyleListeners.delete(listener)
  }
}

/** Tells the listeners of subscribeToBrandStyles that a brand stylesheet has loaded. */
export function notifyBrandStylesLoaded(): void {
  brandStyleListeners.forEach((listener) => listener())
}

/** Watches the brand.css links that are still loading, such as the one in index.html. */
const watchPendingBrandLinks = (): void => {
  document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach((link) => {
    if (link.sheet || !link.getAttribute('href')?.endsWith('brand.css')) return
    link.addEventListener('load', notifyBrandStylesLoaded, { once: true })
  })
}

const GRADIENT_TINT_VAR = '--colors-surface-specific-gradient'
const RGB_CHANNELS = /^(\d{1,3}) (\d{1,3}) (\d{1,3})$/

/**
 * Returns the channels ("r g b") of the brand token surface.specific.gradient for the active theme, or
 * null when the brand does not set it. Anything that is not three channels from 0 to 255 is ignored.
 */
export function getBrandGradientTint(): string | null {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(GRADIENT_TINT_VAR)
    .trim()
  const match = RGB_CHANNELS.exec(value)
  if (!match || match.slice(1).some((channel) => Number(channel) > 255)) return null

  return value
}

const GRADIENTS_VAR = '--brand-gradients'

/**
 * False only when the brand package sets effects.gradients to "none". Callers check it before they
 * render a gradient, so a disabled gradient is never added; a missing value keeps gradients on.
 */
export function areBrandGradientsEnabled(): boolean {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(GRADIENTS_VAR).trim() !== 'none'
  )
}

/**
 * Applies the white-label brand to the document shell at runtime: favicon, manifest, title and the
 * brand.css override sheet (appended last so it follows the compiled stylesheet). Values are set
 * through DOM properties and attributes only, so nothing is parsed as HTML.
 * No-op when no valid brand is configured.
 */
export function applyBrandToDocument(): void {
  const brand = getBrand()

  // index.html ships the neutral title "Loading..." and the routes outside App (sign-in, sign-up,
  // login-success) never call usePageTitle, so set the final title here, also without a brand.
  document.title = brand?.product.name ?? APP_TITLE
  watchPendingBrandLinks()
  if (!brand) return

  const { assets } = brand
  if (assets.favicon) {
    replaceHeadLink('link[rel="icon"]', {
      rel: 'icon',
      href: brandAssetUrl(assets.favicon),
      sizes: 'any',
    })
  }
  if (assets.faviconSvg) {
    document.head.querySelectorAll('link[rel="icon"][type="image/svg+xml"]').forEach((node) => {
      node.remove()
    })
    document.head.appendChild(
      Object.assign(document.createElement('link'), {
        rel: 'icon',
        type: 'image/svg+xml',
        href: brandAssetUrl(assets.faviconSvg),
      })
    )
  }
  if (assets.manifest) {
    replaceHeadLink('link[rel="manifest"]', {
      rel: 'manifest',
      href: brandAssetUrl(assets.manifest),
      crossorigin: 'use-credentials',
    })
  }

  // index.html already links brand.css so the first paint is branded. That link sits before the compiled
  // stylesheet, and brand.css relies on coming after it, so this second link (a cache hit) restores the order.
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = brandCssUrl()
  css.addEventListener('load', notifyBrandStylesLoaded, { once: true })
  document.head.appendChild(css)
}
