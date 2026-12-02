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

import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { resetBrandErrorLog } from '@/utils/brand'

import MobileTopBar from '../MobileTopBar'

vi.mock('@/hooks/useTheme', () => ({
  useTheme: vi.fn(() => ({ isDark: false, appearance: null })),
}))

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router')
  return { ...actual, useMatches: vi.fn(() => []) }
})

const setBrand = (assets?: Record<string, string>) => {
  resetBrandErrorLog()
  ;(window as unknown as { _env_?: Record<string, unknown> })._env_ = assets
    ? { BRAND: { product: { name: 'Acme AI', shortName: 'AC' }, assets } }
    : undefined
}

const renderTopBar = () =>
  render(
    <MemoryRouter initialEntries={['/chats']}>
      <MobileTopBar />
    </MemoryRouter>
  )

describe('MobileTopBar brand logo', () => {
  afterEach(() => {
    cleanup()
    setBrand()
  })

  it('shows the brand logo in the logo button, not the bundled logo', () => {
    setBrand({ logoLight: 'acme-light.svg', logoDark: 'acme-dark.svg' })

    renderTopBar()

    const logoButton = screen.getByRole('button', { name: 'New chat' })
    const img = logoButton.querySelector('img') as HTMLImageElement
    expect(img.src).toMatch(/\/brand\/acme-(light|dark)\.svg$/)
    expect(logoButton.querySelector('svg')).toBeNull()
  })

  it('shows the bundled logo when no brand is set', () => {
    renderTopBar()

    const logoButton = screen.getByRole('button', { name: 'New chat' })
    expect(logoButton.querySelector('img')).toBeNull()
    expect(logoButton.querySelector('svg')).not.toBeNull()
  })
})
