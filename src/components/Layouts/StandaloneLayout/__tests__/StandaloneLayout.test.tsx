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

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getBrand } from '@/utils/brand'

import StandaloneLayout from '../StandaloneLayout'

const { mockUseTheme } = vi.hoisted(() => ({
  mockUseTheme: { isDark: true, appearance: null, setTheme: vi.fn() },
}))

vi.mock('@/hooks/useTheme', () => ({
  useTheme: vi.fn(() => mockUseTheme),
}))

vi.mock('@/utils/brand', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/brand')>()),
  getBrand: vi.fn(() => null),
}))

vi.mock('@/assets/images/logo-full-dark.svg?react', () => ({
  default: () => <svg data-testid="logo-dark" />,
}))

vi.mock('@/assets/images/logo-full-light.svg?react', () => ({
  default: () => <svg data-testid="logo-light" />,
}))

const mockGetBrand = getBrand as unknown as ReturnType<typeof vi.fn>

const brand = {
  product: { name: 'Acme Suite', shortName: 'Acme' },
  assets: { logoDark: 'logo-dark.svg', logoLight: 'logo-light.svg' },
}

describe('StandaloneLayout brand logo', () => {
  beforeEach(() => {
    mockUseTheme.isDark = true
    mockGetBrand.mockReturnValue(null)
  })

  it('renders the compiled vendor logo when no brand is configured', () => {
    render(<StandaloneLayout>content</StandaloneLayout>)
    expect(screen.getByTestId('logo-dark')).toBeInTheDocument()
  })

  it('renders the brand logo matching the dark theme with brand alt text', () => {
    mockGetBrand.mockReturnValue(brand)
    render(<StandaloneLayout>content</StandaloneLayout>)
    const img = screen.getByAltText('Acme Suite logo')
    expect(img).toHaveAttribute('src', '/brand/logo-dark.svg')
    expect(screen.queryByTestId('logo-dark')).not.toBeInTheDocument()
  })

  it('renders the light brand logo in the light theme', () => {
    mockGetBrand.mockReturnValue(brand)
    mockUseTheme.isDark = false
    render(<StandaloneLayout>content</StandaloneLayout>)
    expect(screen.getByAltText('Acme Suite logo')).toHaveAttribute('src', '/brand/logo-light.svg')
  })
})

describe('StandaloneLayout logo order', () => {
  it('prefers the brand logo over the admin custom logo when both are set', () => {
    mockUseTheme.isDark = true
    mockGetBrand.mockReturnValue(brand)
    ;(mockUseTheme as any).appearance = {
      logoMode: 'custom',
      rectangularLogo: 'https://cdn.example/custom.png',
      squareLogo: 'https://cdn.example/custom-square.png',
    }
    render(<StandaloneLayout>content</StandaloneLayout>)
    expect(screen.getByAltText('Acme Suite logo')).toHaveAttribute('src', '/brand/logo-dark.svg')
    expect(screen.queryByAltText('Logo')).not.toBeInTheDocument()
    ;(mockUseTheme as any).appearance = null
  })
})

describe('StandaloneLayout broken brand logo', () => {
  it('falls back to the vendor logo and logs the URL once when the brand image fails', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockUseTheme.isDark = true
    mockGetBrand.mockReturnValue(brand)
    render(<StandaloneLayout>content</StandaloneLayout>)
    fireEvent.error(screen.getByAltText('Acme Suite logo'))
    expect(screen.queryByAltText('Acme Suite logo')).not.toBeInTheDocument()
    expect(screen.getByTestId('logo-dark')).toBeInTheDocument()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toContain('/brand/logo-dark.svg')
    spy.mockRestore()
  })
})

describe('StandaloneLayout overrides', () => {
  beforeEach(() => {
    mockUseTheme.isDark = true
    mockGetBrand.mockReset()
    mockGetBrand.mockReturnValue(null)
  })

  it('renders no logo and no vendor svg when logoNode is null', () => {
    render(<StandaloneLayout logoNode={null}>content</StandaloneLayout>)
    expect(screen.queryByTestId('logo-dark')).not.toBeInTheDocument()
    expect(screen.queryByTestId('logo-light')).not.toBeInTheDocument()
    expect(mockGetBrand).not.toHaveBeenCalled()
  })

  it('renders a provided logoNode', () => {
    render(<StandaloneLayout logoNode={<img data-testid="x" alt="" />}>content</StandaloneLayout>)
    expect(screen.getByTestId('x')).toBeInTheDocument()
    expect(screen.queryByTestId('logo-dark')).not.toBeInTheDocument()
    expect(mockGetBrand).not.toHaveBeenCalled()
  })

  it('shows gradients by default and hides them when showGradients is false', () => {
    const { container, rerender } = render(<StandaloneLayout>content</StandaloneLayout>)
    expect(container.querySelectorAll('img[alt=""]')).toHaveLength(3)
    rerender(<StandaloneLayout showGradients={false}>content</StandaloneLayout>)
    expect(container.querySelectorAll('img[alt=""]')).toHaveLength(0)
  })
})
