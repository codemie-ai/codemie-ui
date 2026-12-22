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

const IGNORED_ERRORS = [
  'Error: Could not parse CSS stylesheet',
  'inside a test was not wrapped in act(...)',
  'quill Cannot',
  'quill:toolbar',
]
const IGNORED_WARNINGS = ['quill']

// Workers are reused, so without the stored originals every file would wrap the previous file's filter.
const workerGlobals = globalThis as { originalConsole?: Pick<Console, 'error' | 'warn'> }
workerGlobals.originalConsole ??= { error: console.error, warn: console.warn }
const { originalConsole } = workerGlobals

const withoutMessages =
  (print: Console['error'], ignored: string[]) =>
  (...params: unknown[]) => {
    const message = params.join(' ')
    if (!ignored.some((text) => message.includes(text))) print(...params)
  }

console.error = withoutMessages(originalConsole.error, IGNORED_ERRORS)
console.warn = withoutMessages(originalConsole.warn, IGNORED_WARNINGS)

// Vitest creates jsdom before its own console, so jsdom would print its errors past the filter above.
const { virtualConsole } =
  (globalThis as { jsdom?: { virtualConsole?: NodeJS.EventEmitter } }).jsdom ?? {}
virtualConsole?.removeAllListeners('jsdomError')
virtualConsole?.on('jsdomError', (error: Error & { detail?: unknown }) =>
  console.error(error.stack, error.detail)
)
