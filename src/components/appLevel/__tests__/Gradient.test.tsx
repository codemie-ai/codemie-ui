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

import { act, render } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { CUSTOM_THEME_KEY, DARK_THEME_KEY, LIGHT_THEME_KEY } from '@/constants'
import { themeService } from '@/utils/themeService'

import Gradient from '../Gradient'

vi.mock('@/utils/helpers', () => ({
  getSidebarMaxWidthClass: vi.fn(() => 'max-w-sidebar-expanded'),
}))

const { getSidebarMaxWidthClass } = vi.mocked(await import('@/utils/helpers'))

describe('Gradient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('basic rendering', () => {
    it('renders without crashing', () => {
      const { container } = render(<Gradient />)
      expect(container.firstChild).toBeInTheDocument()
    })

    it('applies sidebar max width class from helper', () => {
      getSidebarMaxWidthClass.mockReturnValue('max-w-custom')
      const { container } = render(<Gradient />)
      const gradientContainer = container.firstChild as HTMLElement
      expect(getSidebarMaxWidthClass).toHaveBeenCalled()
      expect(gradientContainer).toHaveClass('max-w-custom')
    })
  })

  describe('gradient images', () => {
    it('renders two gradient images', () => {
      const { container } = render(<Gradient />)
      const images = container.querySelectorAll('img')
      expect(images).toHaveLength(2)
    })

    it('renders light theme gradient image', () => {
      const { container } = render(<Gradient />)
      const images = container.querySelectorAll('img')
      const lightImage = images[0]
      expect(lightImage).toHaveAttribute('alt', '')
      expect(lightImage).toHaveClass('codemieLight:hidden')
    })

    it('renders dark theme gradient image', () => {
      const { container } = render(<Gradient />)
      const images = container.querySelectorAll('img')
      const darkImage = images[1]
      expect(darkImage).toHaveAttribute('alt', '')
      expect(darkImage).toHaveClass('min-w-[600px]')
      expect(darkImage).toHaveClass('codemieDark:hidden')
    })

    it('both images are hidden from assistive technologies', () => {
      const { container } = render(<Gradient />)
      const images = container.querySelectorAll('img')
      images.forEach((img) => {
        expect(img).toHaveAttribute('alt', '')
      })
    })

    it('both images have source attributes', () => {
      const { container } = render(<Gradient />)
      const images = container.querySelectorAll('img')
      images.forEach((img) => {
        expect(img).toHaveAttribute('src')
        expect(img.getAttribute('src')).toBeTruthy()
      })
    })
  })

  describe('theme-specific visibility', () => {
    it('light gradient is hidden in light theme', () => {
      const { container } = render(<Gradient />)
      const lightImage = container.querySelectorAll('img')[0]
      expect(lightImage).toHaveClass('codemieLight:hidden')
    })

    it('dark gradient is hidden in dark theme', () => {
      const { container } = render(<Gradient />)
      const darkImage = container.querySelectorAll('img')[1]
      expect(darkImage).toHaveClass('codemieDark:hidden')
    })
  })

  it('updates when sidebar width class changes', () => {
    getSidebarMaxWidthClass.mockReturnValue('max-w-sidebar-collapsed')
    const { container, rerender } = render(<Gradient />)
    let gradientContainer = container.firstChild as HTMLElement
    expect(gradientContainer).toHaveClass('max-w-sidebar-collapsed')

    getSidebarMaxWidthClass.mockReturnValue('max-w-sidebar-expanded')
    rerender(<Gradient />)
    gradientContainer = container.firstChild as HTMLElement
    expect(gradientContainer).toHaveClass('max-w-sidebar-expanded')
  })

  it('calls getSidebarMaxWidthClass on every render', () => {
    getSidebarMaxWidthClass.mockClear()
    const { rerender } = render(<Gradient />)
    expect(getSidebarMaxWidthClass).toHaveBeenCalledTimes(1)

    rerender(<Gradient />)
    expect(getSidebarMaxWidthClass).toHaveBeenCalledTimes(2)
  })
  describe('brand gradient token', () => {
    const html = document.documentElement
    const setTint = (value: string) =>
      html.style.setProperty('--colors-surface-specific-gradient', value)

    afterEach(() => {
      html.style.removeProperty('--colors-surface-specific-gradient')
    })

    it('keeps the images visible and adds no mask without the token', () => {
      const { container } = render(<Gradient />)

      container.querySelectorAll('img').forEach((img) => expect(img).not.toHaveClass('invisible'))
      expect(container.querySelectorAll('[data-testid="gradient-tint"]')).toHaveLength(0)
    })

    it('hides the images and masks them with the token colour', () => {
      setTint('20 184 166')
      const { container } = render(<Gradient />)

      container.querySelectorAll('img').forEach((img) => expect(img).toHaveClass('invisible'))
      const tints = container.querySelectorAll<HTMLElement>('[data-testid="gradient-tint"]')
      expect(tints).toHaveLength(2)
      tints.forEach((tint) => {
        expect(tint).toHaveAttribute('aria-hidden', 'true')
        expect(tint.style.backgroundColor).toBe('rgb(20, 184, 166)')
      })
    })

    // jsdom has no layout, so this guards the structure only. The real check (each mask box equals its
    // image box in every sidebar state) needs a browser: see the stand check.
    it('puts each mask in the same box as its image, and that box carries the min width', () => {
      setTint('20 184 166')
      const { container } = render(<Gradient />)
      const tints = Array.from(
        container.querySelectorAll<HTMLElement>('[data-testid="gradient-tint"]')
      )

      expect(tints).toHaveLength(2)
      tints.forEach((tint) => {
        const box = tint.parentElement as HTMLElement
        expect(box).not.toBe(container.firstChild)
        expect(box.querySelectorAll('img')).toHaveLength(1)
        expect(box).toHaveClass('relative')
        expect(box.className).toMatch(/min-w-\[\d+px\]/)
        expect(box.className).toMatch(/codemie(Light|Dark):hidden/)
      })
    })

    it('keeps the images as direct children of the container without the token', () => {
      const { container } = render(<Gradient />)

      container
        .querySelectorAll('img')
        .forEach((img) => expect(img.parentElement).toBe(container.firstChild))
    })

    it('keeps the theme classes on the masks', () => {
      setTint('20 184 166')
      const { container } = render(<Gradient />)
      const [light, dark] = Array.from(
        container.querySelectorAll('[data-testid="gradient-tint"]')
      ).map((tint) => tint.parentElement)

      expect(light).toHaveClass('codemieLight:hidden')
      expect(dark).toHaveClass('codemieDark:hidden')
    })

    it('reads the token again when the theme changes', () => {
      act(() => themeService.setTheme(LIGHT_THEME_KEY))
      const { container } = render(<Gradient />)
      expect(container.querySelectorAll('[data-testid="gradient-tint"]')).toHaveLength(0)

      setTint('124 58 237')
      act(() => themeService.setTheme(DARK_THEME_KEY))

      expect(container.querySelectorAll('[data-testid="gradient-tint"]')).toHaveLength(2)
    })

    // A Custom Appearance preset keeps the theme at "custom" and flips the dark and light class, so the
    // tint must follow the preset and not only the theme name.
    it('reads the token again when a preset switches between dark and light', () => {
      act(() => {
        themeService.setTheme(CUSTOM_THEME_KEY)
        themeService.selectPreset('Clean Black')
      })
      setTint('10 20 30')
      const { container } = render(<Gradient />)
      const tintColour = () =>
        container.querySelector<HTMLElement>('[data-testid="gradient-tint"]')?.style.backgroundColor
      expect(tintColour()).toBe('rgb(10, 20, 30)')

      setTint('200 100 50')
      act(() => themeService.selectPreset('Clean White'))

      expect(tintColour()).toBe('rgb(200, 100, 50)')
      act(() => themeService.setTheme(LIGHT_THEME_KEY))
    })
  })
})
