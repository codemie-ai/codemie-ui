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

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')

describe('white-label shell files', () => {
  const html = read('index.html')

  it('links brand.css right after config.js so the first paint is branded', () => {
    const configJs = html.indexOf('%VITE_SUFFIX%/config.js')
    const brandCss = html.indexOf('<link rel="stylesheet" href="%VITE_SUFFIX%/brand.css" />')

    expect(configJs).toBeGreaterThan(-1)
    expect(brandCss).toBeGreaterThan(configJs)
  })

  it('ships an empty brand.css that the brand ConfigMap replaces', () => {
    const css = read('public/brand.css')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim()

    expect(css).toBe('')
  })

  it('uses a neutral title until the app sets one', () => {
    expect(html).not.toMatch(/<title>[^<]*(EPAM|CodeMie)/i)
  })

  it('makes nginx revalidate brand.css and /brand/', () => {
    const nginx = read('nginx.conf')

    expect(nginx).toMatch(/location = \/brand\.css \{[^}]*Cache-Control "no-cache"/)
    expect(nginx).toMatch(/location \/brand\/ \{[^}]*Cache-Control "no-cache"/)
  })
})
