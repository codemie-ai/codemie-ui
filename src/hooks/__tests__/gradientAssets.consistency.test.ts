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

import { listSourceFiles, readSource, stripComments } from '@/test-utils/listSourceFiles'

// A brand that sets effects.gradients to "none" removes every background gradient. A component that draws a
// gradient image has to call useGradientsEnabled() (brand and Custom Appearance) or areBrandGradientsEnabled()
// (brand only), directly or as the initializer of useState. The check looks at the code: an import or a comment does not count.
const GATE_CALL =
  /\b(useGradientsEnabled|useBrandGradientsEnabled|areBrandGradientsEnabled)\s*\(|\buseState\(\s*areBrandGradientsEnabled\s*\)/
const GRADIENT_IMAGE = /assets\/images\/[\w/-]*gradient[\w-]*\.(png|svg)/

// Not checked here: the Keycloak login theme reads the brand variable itself. Gated by the caller: App.tsx renders
// Gradient only when useGradientsEnabled() is true, and PageLayout and Pagination pass that value to
// useContentGradient.
const NOT_APPLICABLE = [
  'src/authentication/keycloak-theme/',
  'src/components/appLevel/Gradient.tsx',
  'src/components/ContentGradient/ContentGradient.tsx',
]

describe('gradient images respect the gradients setting', () => {
  const files = listSourceFiles(['.ts', '.tsx']).filter(
    (file) =>
      GRADIENT_IMAGE.test(stripComments(readSource(file))) &&
      !NOT_APPLICABLE.some((entry) => file.startsWith(entry))
  )

  it('finds the components that draw a gradient image', () => {
    expect(files.length).toBeGreaterThan(5)
  })

  it.each(files)('%s calls the gradients setting', (file) => {
    expect(GATE_CALL.test(stripComments(readSource(file)))).toBe(true)
  })

  it('counts areBrandGradientsEnabled as the initializer of useState', () => {
    expect(GATE_CALL.test(stripComments('const [on] = useState(areBrandGradientsEnabled)'))).toBe(
      true
    )
  })

  it('does not count a mention in an import or a comment as a call', () => {
    const source = `import { useGradientsEnabled } from '@/hooks/useGradientsEnabled'\n// useGradientsEnabled() is not called\nconst a = 1`

    expect(GATE_CALL.test(stripComments(source))).toBe(false)
  })
})
