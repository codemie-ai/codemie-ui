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
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getBrand } from '@/utils/brand'

import Login from '../pages/Login'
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

const renderLogin = (properties: Record<string, string>, themeName?: string) => {
  const kcContext = {
    pageId: 'login.ftl',
    properties,
    themeName,
    realm: { displayName: 'Realm' },
    url: { resourcesPath: '/res', loginAction: '/action' },
    login: {},
    social: { providers: [] },
    message: undefined,
  } as any
  return render(
    <Login kcContext={kcContext} i18n={{} as any} Template={Template as any} {...({} as any)} />
  )
}

describe('Keycloak Login brand states', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('prints the product name in the heading when branded', () => {
    renderLogin(branded)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome to Acme Suite')
  })

  it('prints the original heading for the vendor default theme', () => {
    renderLogin({}, 'codemie')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome to CodeMie')
  })

  it.each([
    ['unbranded', {}],
    ['incomplete', { 'brand.version': '1' }],
  ])('prints the neutral heading when %s', (_state, props) => {
    renderLogin(props)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Welcome$/)
    expect(screen.getByText('Please, sign in to continue.')).toBeInTheDocument()
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  it.each([
    ['branded', branded],
    ['unbranded', {}],
    ['incomplete', { 'brand.version': '1' }],
  ])('never calls getBrand and shows no vendor text when %s', (_state, props) => {
    const { container } = renderLogin(props)
    expect(getBrand).not.toHaveBeenCalled()
    expect(container.textContent).not.toMatch(VENDOR)
    container.querySelectorAll('*').forEach((el) => {
      ;['src', 'alt', 'href', 'title'].forEach((attr) => {
        expect(el.getAttribute(attr) ?? '').not.toMatch(VENDOR)
      })
    })
    expect(document.title).not.toMatch(VENDOR)
  })
})
