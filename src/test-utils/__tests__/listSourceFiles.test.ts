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

import { describe, it, expect } from 'vitest'

import { stripComments, toPosix } from '../listSourceFiles'

describe('toPosix', () => {
  it('turns Windows separators into forward slashes', () => {
    expect(toPosix('src\\authentication\\keycloak-theme\\login\\pages\\Login.tsx')).toBe(
      'src/authentication/keycloak-theme/login/pages/Login.tsx'
    )
  })

  it('keeps a path that has forward slashes', () => {
    expect(toPosix('src/a/b.ts')).toBe('src/a/b.ts')
  })
})

describe('stripComments', () => {
  it('removes line and block comments', () => {
    expect(stripComments('a // c1\nb /* c2 */ c')).toBe('a \nb  c')
  })

  it('keeps // and /* inside a string', () => {
    const code = `const url = 'https://example.com/a'; const b = "/* x */"; const c = \`//y\``

    expect(stripComments(code)).toBe(code)
  })

  it('keeps real code after a string that holds //', () => {
    expect(stripComments(`const u = 'http://a'; useGradientsEnabled() // note`)).toBe(
      `const u = 'http://a'; useGradientsEnabled() `
    )
  })

  it('handles an escaped quote in a string', () => {
    const code = `const s = 'it\\'s // fine'; call()`

    expect(stripComments(code)).toBe(code)
  })
})
