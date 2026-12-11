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

import { converter } from 'culori'
import { describe, it, expect } from 'vitest'

import { DARK_THEME_KEY, LIGHT_THEME_KEY } from '@/constants'

import { runRules } from '../engine'
import { DEFAULT_PRESET } from '../presets'

import type { AppearanceInputs } from '../schema'

const inputs = (overrides: Partial<AppearanceInputs> = {}): AppearanceInputs => ({
  ...DEFAULT_PRESET.values,
  ...overrides,
})

const toOklch = converter('oklch')
const lightnessOf = (rgbChannels: string): number => {
  const [r, g, b] = rgbChannels.split(' ').map(Number)

  return toOklch({ mode: 'rgb', r: r / 255, g: g / 255, b: b / 255 })?.l ?? 0
}

// WCAG relative luminance + contrast ratio, computed directly from "r g b" channel strings.
const relativeLuminance = (rgbChannels: string): number => {
  const channel = (c: number) => {
    const s = c / 255

    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = rgbChannels.split(' ').map(Number).map(channel)

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrastRatio = (a: string, b: string): number => {
  const [l1, l2] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)

  return (l1 + 0.05) / (l2 + 0.05)
}

describe('rules', () => {
  describe('runRules (engine)', () => {
    it('is deterministic for identical inputs', () => {
      expect(runRules(inputs())).toEqual(runRules(inputs()))
    })

    it('merges outputs across rule groups into a single map', () => {
      const result = runRules(inputs())
      // color (map), font, and gradient groups all contribute
      expect(result['--colors-text-accent']).toBeDefined()
      expect(result['--font-family-body']).toBeDefined()
      expect(result['--backgroundImage-magical-button']).toBeDefined()
    })
  })

  describe('map rules emit RGB channel strings', () => {
    it.each([
      ['#ffffff', '255 255 255'],
      ['#000000', '0 0 0'],
      ['#ff8040', '255 128 64'],
    ])('accentColor %s -> %s', (hex, channels) => {
      expect(runRules(inputs({ accentColor: hex }))['--colors-text-accent']).toBe(channels)
    })
  })

  describe('map.sidebarToggle', () => {
    it('uses the sidebar color channels when matching the background', () => {
      const result = runRules(
        inputs({ sidebarColor: '#ff8040', sidebarToggleMatchesBackground: true })
      )
      expect(result['--colors-surface-specific-sidebar-toggle']).toBe('255 128 64')
    })

    it('derives a neutral gray from the card background otherwise', () => {
      const result = runRules(
        inputs({
          sidebarColor: '#ff8040',
          cardBackground: '#ffffff',
          sidebarToggleMatchesBackground: false,
        })
      )
      const value = result['--colors-surface-specific-sidebar-toggle'] as string
      const channels = value.split(' ')
      // neutral gray => all three channels equal, and not the sidebar color
      expect(channels).toHaveLength(3)
      expect(channels[0]).toBe(channels[1])
      expect(channels[1]).toBe(channels[2])
      expect(value).not.toBe('255 128 64')
    })
  })

  describe('derive.navigationFadeText', () => {
    it('keeps the mapped navigation link color when fading is off', () => {
      const result = runRules(inputs({ navigationTextColor: '#ff8040', navigationFadeText: false }))
      expect(result['--colors-text-specific-navigation-link']).toBe('255 128 64')
    })

    it('overrides the navigation link color with a faded value when on', () => {
      const result = runRules(inputs({ navigationTextColor: '#ff8040', navigationFadeText: true }))
      expect(result['--colors-text-specific-navigation-link']).not.toBe('255 128 64')
    })
  })

  describe('font.fontFamilyBody', () => {
    it('maps a known font stack', () => {
      expect(runRules(inputs({ fontStack: 'serif' }))['--font-family-body']).toContain('Georgia')
    })

    it('falls back to the geist stack for an unknown value', () => {
      const result = runRules(inputs({ fontStack: 'unknown' as AppearanceInputs['fontStack'] }))
      expect(result['--font-family-body']).toContain('GeistMono')
    })
  })

  describe('font.fontFamilyUiSans', () => {
    it('stays sans-serif Geist for the default option, so controls set in Geist sans look as before', () => {
      const result = runRules(inputs({ fontStack: 'geist' }))
      expect(result['--font-family-ui-sans']).toContain('Geist')
      expect(result['--font-family-ui-sans']).not.toContain('GeistMono')
    })

    it('matches the chosen font for the other options', () => {
      ;(['system', 'sans', 'serif'] as const).forEach((fontStack) => {
        const result = runRules(inputs({ fontStack }))
        expect(result['--font-family-ui-sans']).toBe(result['--font-family-body'])
      })
    })

    it('falls back to sans-serif Geist for an unknown value', () => {
      const result = runRules(inputs({ fontStack: 'unknown' as AppearanceInputs['fontStack'] }))
      expect(result['--font-family-ui-sans']).not.toContain('GeistMono')
    })
  })

  describe('font.fontFamilyBodyProse', () => {
    it('stays sans-serif Geist for the default geist stack, unlike --font-family-body', () => {
      const result = runRules(inputs({ fontStack: 'geist' }))
      expect(result['--font-family-body-prose']).toContain('Geist')
      expect(result['--font-family-body-prose']).not.toContain('GeistMono')
      expect(result['--font-family-body']).toContain('GeistMono')
    })

    it('matches --font-family-body for non-default font stacks', () => {
      ;(['system', 'sans', 'serif'] as const).forEach((fontStack) => {
        const result = runRules(inputs({ fontStack }))
        expect(result['--font-family-body-prose']).toBe(result['--font-family-body'])
      })
    })

    it('falls back to sans-serif Geist for an unknown value', () => {
      const result = runRules(inputs({ fontStack: 'unknown' as AppearanceInputs['fontStack'] }))
      expect(result['--font-family-body-prose']).toContain('Geist')
      expect(result['--font-family-body-prose']).not.toContain('GeistMono')
    })
  })

  describe('font.codeBlockFontStack', () => {
    it('maps geist-mono', () => {
      expect(
        runRules(inputs({ codeBlockFontStack: 'geist-mono' }))['--font-family-code-block']
      ).toContain('GeistMono')
    })

    it('maps jetbrains-mono', () => {
      expect(
        runRules(inputs({ codeBlockFontStack: 'jetbrains-mono' }))['--font-family-code-block']
      ).toContain('JetBrains Mono')
    })

    it('maps ibm-plex-mono', () => {
      expect(
        runRules(inputs({ codeBlockFontStack: 'ibm-plex-mono' }))['--font-family-code-block']
      ).toContain('IBM Plex Mono')
    })

    it('falls back to geist-mono for an unknown value', () => {
      const result = runRules(
        inputs({ codeBlockFontStack: 'unknown' as AppearanceInputs['codeBlockFontStack'] })
      )
      expect(result['--font-family-code-block']).toContain('GeistMono')
    })
  })

  describe('opacity.bottomNavigationLabelSurface', () => {
    it('meets WCAG AA contrast (4.5:1) against the blended label text on a dark background', () => {
      const result = runRules(
        inputs({ navigationBackground: '#000000', navigationTextColor: '#A3A3A3' })
      )
      const text = result['--colors-text-specific-bottom-navigation-label'] as string
      const surface = result['--colors-surface-specific-bottom-navigation-label'] as string

      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    })

    it('meets WCAG AA contrast (4.5:1) against the blended label text on a light background', () => {
      const result = runRules(
        inputs({ navigationBackground: '#ffffff', navigationTextColor: '#525252' })
      )
      const text = result['--colors-text-specific-bottom-navigation-label'] as string
      const surface = result['--colors-surface-specific-bottom-navigation-label'] as string

      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    })

    it('meets WCAG AA contrast (4.5:1) against the blended label text on a saturated violet background', () => {
      const result = runRules(
        inputs({ navigationBackground: '#7c3aed', navigationTextColor: '#e5e7eb' })
      )
      const text = result['--colors-text-specific-bottom-navigation-label'] as string
      const surface = result['--colors-surface-specific-bottom-navigation-label'] as string

      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    })

    it('meets WCAG AA contrast (4.5:1) against the blended label text on a saturated dark-blue background', () => {
      const result = runRules(
        inputs({ navigationBackground: '#1e40af', navigationTextColor: '#e5e7eb' })
      )
      const text = result['--colors-text-specific-bottom-navigation-label'] as string
      const surface = result['--colors-surface-specific-bottom-navigation-label'] as string

      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    })
  })

  describe('gradient.block', () => {
    it('emits gradient strings from the raw hex inputs and accent channels for borders', () => {
      const result = runRules(
        inputs({ gradientFrom: '#112233', gradientTo: '#445566', accentColor: '#778899' })
      )
      expect(result['--backgroundImage-magical-button']).toBe(
        'linear-gradient(90deg, #112233 0%, #445566 100%)'
      )
      expect(result['--backgroundImage-gradient-switch-on']).toBe(
        'linear-gradient(to right, #112233, #445566)'
      )
      expect(result['--colors-border-specific-primary-button-from']).toBe('119 136 153')
    })
  })

  describe('derive.inProgressGroup', () => {
    it('generates distinct values for primary, secondary, and tertiary', () => {
      const result = runRules(inputs({ accentColor: '#52519A' }))
      const primary = result['--colors-in-progress-primary']
      const secondary = result['--colors-in-progress-secondary']
      const tertiary = result['--colors-in-progress-tertiary']

      expect(primary).not.toBe(secondary)
      expect(primary).not.toBe(tertiary)
      expect(secondary).not.toBe(tertiary)
    })

    it.each([
      ['#525252'], // Clean White — dark gray, L≈0.44
      ['#A3A3A3'], // Clean Black — light gray, L≈0.68
      ['#B4637A'], // Rosé Pine Dawn — rose, L≈0.55
      ['#2D6A4F'], // Sage Forest — dark green, L≈0.42
      ['#BD93F9'], // Dracula — light lavender, L≈0.75
      ['#006494'], // Navy Gold — dark blue, L≈0.41
      ['#0F069F'], // Custom 1 — very dark blue, L≈0.23
      ['#52519A'], // Custom 2 — dark purple, L≈0.39
      ['#02ADE6'], // Custom 3 — sky blue, L≈0.67
    ])('tertiary differs from primary for accent %s', (hex) => {
      const result = runRules(inputs({ accentColor: hex }))
      expect(result['--colors-in-progress-tertiary']).not.toBe(
        result['--colors-in-progress-primary']
      )
    })

    it.each([
      ['#525252'], // dark gray, L≈0.44
      ['#B4637A'], // Rosé Pine Dawn rose, L≈0.60 — lighter than the 0.5 midpoint
      ['#02ADE6'], // Custom 3 sky blue, L≈0.70 — well above the 0.5 midpoint
    ])('on a light base theme, badge background stays lighter than the accent for %s', (hex) => {
      const result = runRules(inputs({ baseTheme: LIGHT_THEME_KEY, accentColor: hex }))
      const primaryL = lightnessOf(result['--colors-in-progress-primary'] as string)
      const tertiaryL = lightnessOf(result['--colors-in-progress-tertiary'] as string)

      expect(tertiaryL).toBeGreaterThan(primaryL)
    })

    it.each([
      ['#A3A3A3'], // light gray, L≈0.72
      ['#BD93F9'], // Dracula lavender, L≈0.74
    ])('on a dark base theme, badge background stays darker than the accent for %s', (hex) => {
      const result = runRules(inputs({ baseTheme: DARK_THEME_KEY, accentColor: hex }))
      const primaryL = lightnessOf(result['--colors-in-progress-primary'] as string)
      const tertiaryL = lightnessOf(result['--colors-in-progress-tertiary'] as string)

      expect(tertiaryL).toBeLessThan(primaryL)
    })
  })
})
