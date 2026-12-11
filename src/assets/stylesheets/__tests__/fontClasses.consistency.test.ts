import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

import { listSourceFiles, readSource } from '@/test-utils/listSourceFiles'

const tailwindConfig = readFileSync(resolve(__dirname, '../../../../tailwind.config.ts'), 'utf-8')

// The Keycloak login bundle is built apart from the app and has its own brand handling, so it may keep font-mono.
// Everywhere else: plain UI text uses font-body (GeistMono fallback), font-ui-mono (stock monospace fallback) or
// font-ui-sans, and code, ids and raw text use font-code or font-ui-code.
const FONT_MONO_ALLOWED_DIRS = ['src/authentication/keycloak-theme/']

// A class token: after a space, a quote, a variant colon, or the important mark; not part of a longer name.
const FONT_MONO = /(^|[\s'"`:!])font-mono(?![\w-])/m

// The places where Tailwind finds classes: the content list of tailwind.config.ts (index.html and the script files below
// src/), plus the stylesheets, because they use the classes with @apply. A test below keeps this list equal to the config.
const TAILWIND_CONTENT = "content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}']"
const CONTENT_EXTENSIONS = ['.vue', '.js', '.ts', '.jsx', '.tsx', '.scss', '.css']
const ROOT_CONTENT_FILES = ['index.html']

const contentFiles = () => [...listSourceFiles(CONTENT_EXTENSIONS), ...ROOT_CONTENT_FILES]

const filesUsing = (pattern: RegExp) =>
  contentFiles().filter((file) => pattern.test(readSource(file)))

describe('font classes follow the brand font', () => {
  it('the guard covers the content list of the Tailwind config', () => {
    expect(tailwindConfig).toContain(TAILWIND_CONTENT)
    expect(contentFiles()).toContain('index.html')
  })

  it('font-body reads --font-family-body with GeistMono as the fallback', () => {
    expect(tailwindConfig).toContain(`body: ['var(--font-family-body, "GeistMono", monospace)']`)
  })

  it('font-ui-sans reads the Custom Appearance variable, then the brand body font, then Geist', () => {
    expect(tailwindConfig).toContain(
      `'var(--font-family-ui-sans, var(--font-family-body, Geist, Arial, Helvetica, sans-serif))'`
    )
  })

  it('font-code reads --font-family-code-block with GeistMono as the fallback', () => {
    expect(tailwindConfig).toContain(
      `code: ['var(--font-family-code-block, "GeistMono", monospace)']`
    )
  })

  it('font-ui-mono and font-ui-code keep the stock Tailwind monospace stack as the fallback', () => {
    const stock =
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

    expect(tailwindConfig).toContain(`'var(--font-family-body, ${stock})'`)
    expect(tailwindConfig).toContain(`'var(--font-family-code-block, ${stock})'`)
  })

  it('font-geist reads --font-family-body-sans (the prose font) with Geist as the fallback', () => {
    expect(tailwindConfig).toContain(
      `geist: ['var(--font-family-body-sans, Geist, Arial, Helvetica, sans-serif)']`
    )
  })

  it('no source file uses the fixed class font-geist-mono', () => {
    expect(filesUsing(/font-geist-mono/)).toEqual([])
  })

  it('the font-mono pattern finds the class in the forms that Tailwind accepts', () => {
    ;['font-mono', '!font-mono', 'md:font-mono', 'a font-mono b', '@apply px-1 font-mono;'].forEach(
      (text) => expect(FONT_MONO.test(text)).toBe(true)
    )
    ;['font-monospace', 'font-mono-x', 'my-font-mono'].forEach((text) =>
      expect(FONT_MONO.test(text)).toBe(false)
    )
  })

  it('font-mono is used only in the Keycloak login bundle', () => {
    const unexpected = filesUsing(FONT_MONO).filter(
      (file) => !FONT_MONO_ALLOWED_DIRS.some((dir) => file.startsWith(dir))
    )

    expect(unexpected).toEqual([])
  })
})
