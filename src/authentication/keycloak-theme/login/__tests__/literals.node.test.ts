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
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative, resolve, sep } from 'path'

import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../../../..')
const THEME_DIR = resolve(ROOT, 'src/authentication/keycloak-theme')
const VENDOR = /codemie|epam|ai\/run/i

/** The only allowed vendor literal: the technical Keycloak theme id in `login/i18n.ts`. */
/** The built-in default theme keeps its vendor values in one file; this file is checked by its own tests. */
const VENDOR_DEFAULT_FILE = 'login/vendorDefault.ts'

const ALLOWED_THEME_ID = { file: 'login/i18n.ts', literal: "'codemie'" }

/** Paths use a backslash on Windows: compare them with forward slashes on every OS. */
const toPosix = (file: string) => file.split(sep).join('/')

const stripComments = (source: string) =>
  source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n')

const collect = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : collect(full)
    return /\.(tsx?|html|ftl|properties)$/.test(name) &&
      name !== 'kc.gen.tsx' &&
      !toPosix(full).endsWith(VENDOR_DEFAULT_FILE)
      ? [full]
      : []
  })

const files = [...collect(THEME_DIR), resolve(ROOT, 'index-keycloak.html')]

describe('Keycloak sources contain no vendor literal', () => {
  it('scans a non-empty file set', () => {
    expect(files.length).toBeGreaterThan(5)
  })

  it.each(files.map((file) => [relative(ROOT, file), file]))('%s', (_name, file) => {
    let text = stripComments(readFileSync(file, 'utf8'))
    if (toPosix(file).endsWith(ALLOWED_THEME_ID.file)) {
      text = text.split(ALLOWED_THEME_ID.literal).join('')
    }
    expect(text).not.toMatch(VENDOR)
  })
})
