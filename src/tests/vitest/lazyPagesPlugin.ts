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

const ROUTER = '/src/router.tsx'
const DEFAULT_PAGE_IMPORT = /^import (\w+) from '([@.]\/pages\/[^']+)'$/gm
const NAMED_PAGES_IMPORT = /^import \{((?:\s*\w+Page,?)+\s*)\} from '([^']+)'$/gm

/**
 * Makes `@/router` load a page when a test first opens it, not the whole app at once. Only for integration tests:
 * Vitest reports pages that no unit test loads with 0 lines, which would inflate the coverage.
 */
export const lazyPagesPlugin = () => ({
  name: 'lazy-pages-in-tests',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!id.endsWith(ROUTER)) return undefined
    const lazyCode = code
      .replaceAll(DEFAULT_PAGE_IMPORT, "const $1 = lazyPage(() => import('$2'))")
      .replaceAll(NAMED_PAGES_IMPORT, (_, names: string, source: string) =>
        (names.match(/\w+/g) ?? [])
          .map(
            (name) =>
              `const ${name} = lazyPage(() => import('${source}').then((pages) => ({ default: pages.${name} })))`
          )
          .join('\n')
      )
    return `import { lazy as lazyPage } from 'react'\n${lazyCode}`
  },
})
