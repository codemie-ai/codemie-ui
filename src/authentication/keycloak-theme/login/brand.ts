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
/**
 * Pure resolver for the white-label brand a child Keycloak theme passes through
 * `kcContext.properties` (`brand.*` keys). It must not import the main-app brand module:
 * Keycloak pages never read `getBrand()`, `window._env_` or brand asset URLs.
 */

import {
  VENDOR_DEFAULT_FAVICON,
  VENDOR_DEFAULT_FAVICON_SVG,
  VENDOR_DEFAULT_TAB_TITLE,
  VENDOR_DEFAULT_THEME_NAME,
} from './vendorDefault'

export type KcBrand =
  | {
      state: 'branded'
      productName: string
      logoLight: string
      logoDark: string
      favicon?: string
      faviconSvg?: string
    }
  | { state: 'incomplete' | 'unbranded' | 'vendor-default' }

const BRAND_PREFIX = 'brand.'
const SUPPORTED_VERSION = '1'
const MAX_NAME_LENGTH = 100
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
const UNSAFE_VALUE = /\$\{|[<>"]/

const isSafe = (value: string) => !UNSAFE_VALUE.test(value)

/**
 * `themeName` is the Keycloak theme in use (`kcContext.themeName`). Only the built-in default theme
 * turns "no brand keys" into the vendor look. Any other theme without brand keys stays neutral.
 */
export function resolveBrand(
  properties: Record<string, string | undefined>,
  themeName?: string
): KcBrand {
  const props = properties ?? {}
  const hasBrandKey = Object.keys(props).some((key) => key.startsWith(BRAND_PREFIX))
  if (!hasBrandKey) {
    return { state: themeName === VENDOR_DEFAULT_THEME_NAME ? 'vendor-default' : 'unbranded' }
  }

  const problems: string[] = []
  const get = (key: string) => props[key]?.trim() || undefined

  if (get('brand.version') !== SUPPORTED_VERSION) problems.push('brand.version')

  const name = get('brand.product.name')
  if (!name || name.length > MAX_NAME_LENGTH || !isSafe(name)) problems.push('brand.product.name')

  const fileKey = (key: string, required: boolean): string | undefined => {
    const value = get(key)
    const valid = value !== undefined && FILE_NAME.test(value)
    if (!valid && (required || value !== undefined)) problems.push(key)
    return valid ? value : undefined
  }

  const logoLight = fileKey('brand.logo.light', true)
  const logoDark = fileKey('brand.logo.dark', true)
  const favicon = fileKey('brand.favicon', false)
  const faviconSvg = fileKey('brand.faviconSvg', false)

  if (problems.length > 0 || !name || !logoLight || !logoDark) {
    // eslint-disable-next-line no-console
    console.error(
      `Keycloak brand is incomplete or invalid, using neutral default: ${problems.join(', ')}`
    )
    return { state: 'incomplete' }
  }

  return { state: 'branded', productName: name, logoLight, logoDark, favicon, faviconSvg }
}

/** Longest wait for brand.css before the page renders without it (a blank login page is worse). */
export const BRAND_CSS_TIMEOUT_MS = 3000

/**
 * Applies the brand to the document head. The returned promise resolves when brand.css has loaded or
 * failed, or after BRAND_CSS_TIMEOUT_MS, and at once when there is nothing to load. It never rejects.
 * The page renders only then, so code that reads brand CSS variables (for example --brand-gradients)
 * sees the brand sheet and the first paint has the brand colours.
 */
export function applyBrandToHead(
  doc: Document,
  brand: KcBrand,
  resourcesPath: string,
  fallbackTitle: string
): Promise<void> {
  if (brand.state === 'vendor-default') {
    doc.title = VENDOR_DEFAULT_TAB_TITLE
    const addIcon = (href: string, type?: string) => {
      const link = doc.createElement('link')
      link.rel = 'icon'
      link.href = href
      if (type) link.type = type
      doc.head.appendChild(link)
    }
    addIcon(VENDOR_DEFAULT_FAVICON)
    addIcon(VENDOR_DEFAULT_FAVICON_SVG, 'image/svg+xml')
    return Promise.resolve()
  }

  if (brand.state !== 'branded') {
    doc.title = fallbackTitle
    return Promise.resolve()
  }

  doc.title = brand.productName

  const addLink = (rel: string, href: string, type?: string) => {
    const link = doc.createElement('link')
    link.rel = rel
    link.href = href
    if (type) link.type = type
    doc.head.appendChild(link)
    return link
  }

  const ready = new Promise<void>((resolve) => {
    const sheet = doc.createElement('link')
    sheet.rel = 'stylesheet'
    sheet.href = `${resourcesPath}/css/brand.css`
    const timer = setTimeout(resolve, BRAND_CSS_TIMEOUT_MS)
    const settle = () => {
      clearTimeout(timer)
      resolve()
    }
    sheet.addEventListener('load', settle, { once: true })
    sheet.addEventListener('error', settle, { once: true })
    doc.head.appendChild(sheet)
  })

  if (brand.favicon) addLink('icon', `${resourcesPath}/img/${brand.favicon}`)
  if (brand.faviconSvg) addLink('icon', `${resourcesPath}/img/${brand.faviconSvg}`, 'image/svg+xml')

  return ready
}
