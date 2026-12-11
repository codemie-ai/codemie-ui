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
import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getBrand } from '@/utils/brand'

import Template from '../Template'

const { mockUseTheme } = vi.hoisted(() => ({
  mockUseTheme: { isDark: false, appearance: null, setTheme: vi.fn() },
}))

vi.mock('@/hooks/useTheme', () => ({ useTheme: vi.fn(() => mockUseTheme) }))
vi.mock('@/utils/brand', () => ({
  getBrand: vi.fn(() => null),
  getBrandLogoSrc: vi.fn(() => null),
  getBrandGradientTint: vi.fn(() => null),
  areBrandGradientsEnabled: vi.fn(() => true),
  subscribeToBrandStyles: vi.fn(() => () => {}),
}))

const VENDOR = /codemie|epam|ai\/run/i

const branded = {
  'brand.version': '1',
  'brand.product.name': 'Acme Suite',
  'brand.logo.light': 'logo-light.svg',
  'brand.logo.dark': 'logo-dark.svg',
}

const renderTemplate = (properties: Record<string, string>, themeName?: string) => {
  const kcContext = {
    pageId: 'login.ftl',
    properties,
    themeName,
    url: { resourcesPath: '/res' },
    message: undefined,
  } as any
  return render(
    <Template kcContext={kcContext} i18n={{} as any} doUseDefaultCss={false} {...({} as any)}>
      <p>body</p>
    </Template>
  )
}

const vendorMatches = (root: HTMLElement) => {
  const hits: string[] = []
  const walk = (el: Element) => {
    ;['src', 'alt', 'href', 'title'].forEach((attr) => {
      const value = el.getAttribute(attr)
      if (value && VENDOR.test(value)) hits.push(`${attr}=${value}`)
    })
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE && VENDOR.test(n.textContent ?? '')) hits.push('text')
    })
    Array.from(el.children).forEach(walk)
  }
  walk(root)
  return hits
}

describe('Keycloak Template brand states', () => {
  beforeEach(() => {
    mockUseTheme.isDark = false
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the branded logo from resourcesPath, following the light theme', () => {
    const { getByAltText } = renderTemplate(branded)
    expect(getByAltText('Acme Suite logo')).toHaveAttribute('src', '/res/img/logo-light.svg')
  })

  it('renders no logo and logs the URL once when the brand logo fails to load', () => {
    const { getByAltText, queryByAltText } = renderTemplate(branded)
    fireEvent.error(getByAltText('Acme Suite logo'))
    expect(queryByAltText('Acme Suite logo')).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(console.error).mock.calls[0][0]).toContain('/res/img/logo-light.svg')
  })

  it('renders the dark logo in the dark theme', () => {
    mockUseTheme.isDark = true
    const { getByAltText } = renderTemplate(branded)
    expect(getByAltText('Acme Suite logo')).toHaveAttribute('src', '/res/img/logo-dark.svg')
  })

  it('shows gradients only when branded', () => {
    expect(renderTemplate(branded).container.querySelectorAll('img[alt=""]')).toHaveLength(3)
  })

  it('keeps the original look for the vendor default theme: built-in logo and gradients', () => {
    const { container } = renderTemplate({}, 'codemie')
    expect(container.querySelectorAll('img[alt=""]')).toHaveLength(3)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(getBrand).toHaveBeenCalled()
  })

  it.each([
    ['unbranded', {}],
    ['incomplete', { 'brand.version': '1' }],
  ])('renders no logo and no gradients when %s', (_state, props) => {
    const { container } = renderTemplate(props)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(container.querySelector('svg[data-testid]')).toBeNull()
  })

  it.each([
    ['branded', branded],
    ['unbranded', {}],
    ['incomplete', { 'brand.version': '1' }],
  ])('never calls getBrand and has no vendor literal when %s', (_state, props) => {
    const { container } = renderTemplate(props)
    expect(getBrand).not.toHaveBeenCalled()
    expect(vendorMatches(container)).toEqual([])
  })
})
