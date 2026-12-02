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
import { readFileSync } from 'fs'
import { resolve } from 'path'

import { describe, expect, it } from 'vitest'

const EMAIL_DIR = resolve(__dirname, '../../email')
const properties = readFileSync(resolve(EMAIL_DIR, 'theme.properties'), 'utf8')
const ftl = readFileSync(resolve(EMAIL_DIR, 'html/template.ftl'), 'utf8')
const ftlCode = ftl.replace(/<#--[\s\S]*?-->/g, '').replace(/<!--[\s\S]*?-->/g, '')

const ALLOWED_KEYS = [
  'brand.product.name',
  'brand.email.logo',
  'brand.email.color.primary',
  'brand.email.color.primaryText',
  'brand.email.color.text',
  'brand.email.color.background',
  'brand.email.color.surface',
  'brand.email.signature',
]

const PALETTE_DEFAULTS: Record<string, string> = {
  'brand.email.color.primary': '#374151',
  'brand.email.color.primaryText': '#FFFFFF',
  'brand.email.color.text': '#111827',
  'brand.email.color.background': '#F3F4F6',
  'brand.email.color.surface': '#FFFFFF',
}

const reads = Array.from(ftlCode.matchAll(/properties\['([^']+)'\][^\n]*/g))

describe('Keycloak email theme sources', () => {
  it('sets parent=base', () => {
    expect(properties).toMatch(/^parent=base$/m)
  })

  it('reads only allowed brand.* keys from properties', () => {
    expect(reads.length).toBeGreaterThan(0)
    reads.forEach(([, key]) => expect(ALLOWED_KEYS).toContain(key))
    expect(ftlCode.match(/properties\b/g)?.length).toBe(reads.length)
  })

  it('relies on Keycloak auto-escaping and does not use the legacy ?html built-in', () => {
    expect(ftlCode).not.toContain('?html')
  })

  it('keeps lang and dir on the html element like the base layout', () => {
    expect(ftlCode).toContain(`<html lang="\${locale.language}" dir="\${(ltr)?then('ltr','rtl')}">`)
  })

  it('reads every property through properties[...] with ?trim', () => {
    reads.forEach(([line]) => expect(line).toContain('?trim'))
  })

  it('falls back to the product name as text when no logo is valid', () => {
    expect(ftlCode).toContain('<#if hasLogo>')
    expect(ftlCode).toMatch(/<#else>\s*\$\{productName\}/)
    expect(ftlCode).toContain('realm.displayName')
  })

  it('allows only https and raster data URL logos', () => {
    expect(ftlCode).toContain('https://')
    expect(ftlCode).toContain('data:image/(png|jpeg|gif);base64,')
    expect(ftlCode).not.toMatch(/svg/i)
  })

  it.each(Object.entries(PALETTE_DEFAULTS))(
    'guards %s with a hex check and neutral default',
    (key, def) => {
      const readLine = reads.find(([, k]) => k === key)![0]
      expect(readLine).toContain('?trim')
      const guard = ftlCode
        .split('\n')
        .find((l) => l.includes("?matches('#[0-9A-Fa-f]{6}')") && l.includes(`'${def}'`))
      expect(guard).toBeDefined()
    }
  )

  // FreeMarker string literals: '\\n' is a backslash and n, '\n' is a real line feed. Java properties
  // loading turns a written \n into a real line feed, so the template must accept both.
  it('turns a literal backslash-n into a line feed, then splits the signature on the line feed', () => {
    expect(ftlCode).toContain("signature?replace('\\\\n', '\\n')?split('\\n')")
  })

  it('does not split the signature on the literal backslash-n alone', () => {
    expect(ftlCode).not.toContain("signature?split('\\\\n')")
  })

  it.each([
    ['a real line feed', 'Best regards,\nThe Acme Team'],
    ['a literal backslash-n', 'Best regards,\\nThe Acme Team'],
  ])('model: %s gives two signature lines', (_name, value) => {
    // Same steps as the template: replace the literal \n with LF, split on LF, trim each line.
    const lines = value
      .split('\\n')
      .join('\n')
      .split('\n')
      .map((line) => line.trim())
    expect(lines).toEqual(['Best regards,', 'The Acme Team'])
  })

  it('has no vendor literal', () => {
    expect(`${properties}\n${ftlCode}`).not.toMatch(/codemie|epam|ai\/run/i)
  })
})
