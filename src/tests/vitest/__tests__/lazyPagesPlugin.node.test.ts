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

import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'

import { readSource } from '../../listSourceFiles'
import { lazyPagesPlugin } from '../lazyPagesPlugin'

const ALLOWED_EAGER_IMPORTS = [
  // Their tests query the page right after render.
  '@/authentication/local/SignInPage',
  '@/authentication/local/SignUpPage',
  // Constants and enums that the routes use.
  '@/pages/applications/applicationsRoutes',
  '@/pages/applications/hosted/hostedRoutes',
  '@/pages/skills/components/SkillsNavigation',
  '@/pages/workflows/constants',
  // The router also needs its KatasCategory enum.
  '@/pages/katas/KatasPage',
]

const routerSource = readSource('src/router.tsx')

const importedPages = (code: string) =>
  parseSync('router.tsx', code)
    .module.staticImports.map(({ moduleRequest }) => moduleRequest.value)
    .filter((source) => /\/pages\/|Page$/.test(source))

describe('lazyPagesPlugin', () => {
  it('leaves no eager page import in the router of the integration tests', () => {
    const lazyRouter = lazyPagesPlugin().transform(routerSource, '/src/router.tsx') ?? ''

    const eagerPages = importedPages(lazyRouter).filter(
      (source) => !ALLOWED_EAGER_IMPORTS.includes(source)
    )

    expect(eagerPages, 'src/router.tsx still imports these pages eagerly').toEqual([])
  })
})
