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

import { afterAll, vi } from 'vitest'

import { countOpenRouters, failOnOpenRouters, forgetSelectorResults } from './globalCleanup'

interface ModuleNode {
  meta?: unknown
  promise?: unknown
  exports?: unknown
  evaluated: boolean
  importers: Set<string>
}

interface WorkerMocker {
  evaluatedModules: { idToModuleMap: Map<string, ModuleNode> }
  registries: Map<string, unknown>
}

const VITEST_MODULE = /\/vitest\/dist\/|@vitest\/|vitest-virtual-/

const workerGlobals = globalThis as {
  __vitest_mocker__?: WorkerMocker
  pristineClipboard?: PropertyDescriptor | null
}

/** What Vitest does for each file with `isolate: true`, except that packages from node_modules stay loaded. */
const resetAppModulesAndMocks = ({ evaluatedModules, registries }: WorkerMocker) => {
  registries.clear()
  evaluatedModules.idToModuleMap.forEach((node, id) => {
    if (VITEST_MODULE.test(id)) return
    // Free the compiled code that the previous file didn't use.
    if (!node.evaluated) node.meta = undefined
    node.promise = undefined
    node.exports = undefined
    node.evaluated = false
    node.importers.clear()
  })
}

/** Importing `@/router` already opens the app's router, so a test can't know that it has to close it. */
const closeAppRouter = () => {
  workerGlobals.__vitest_mocker__?.evaluatedModules.idToModuleMap.forEach(({ exports }, id) => {
    if (!id.endsWith('/src/router.tsx')) return
    const { router } = (exports ?? {}) as { router?: { dispose: () => void } }
    router?.dispose()
  })
}

const rememberClipboard = () => {
  if (typeof navigator === 'undefined' || workerGlobals.pristineClipboard !== undefined) return
  workerGlobals.pristineClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard') ?? null
}

const restoreClipboard = () => {
  if (typeof navigator === 'undefined') return
  const { pristineClipboard } = workerGlobals
  if (pristineClipboard) Object.defineProperty(navigator, 'clipboard', pristineClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
}

const removeAttributes = (element: HTMLElement) => {
  for (const name of element.getAttributeNames()) element.removeAttribute(name)
}

const resetPage = () => {
  if (globalThis.window === undefined) return
  document.title = ''
  document.head.replaceChildren()
  document.body.replaceChildren()
  removeAttributes(document.documentElement)
  removeAttributes(document.body)
  globalThis.history.replaceState(null, '', '/')
  globalThis.sessionStorage.clear()
}

if (workerGlobals.__vitest_mocker__) resetAppModulesAndMocks(workerGlobals.__vitest_mocker__)
rememberClipboard()
const openRoutersBefore = countOpenRouters()

afterAll(async () => {
  // Wait for running imports, or they would put their modules and mocks into the next file.
  await vi.dynamicImportSettled()
  // Stubs go first: the resets below need the real window and document.
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  restoreClipboard()
  closeAppRouter()
  forgetSelectorResults()
  resetPage()
  failOnOpenRouters(openRoutersBefore)
})
