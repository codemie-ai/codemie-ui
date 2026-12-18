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

interface ModuleNode {
  evaluated: boolean
  importers: Set<string>
}

interface EvaluatedModules {
  getModuleById(id: string): ModuleNode | undefined
  invalidateModule(node: ModuleNode): void
}

interface MockerRegistry {
  registryById: Map<string, unknown>
}

interface WorkerMocker {
  evaluatedModules: EvaluatedModules
  registries: Map<string, MockerRegistry>
  mockPath(...args: [string, string, ...unknown[]]): void
  unmockPath(id: string): void
  invalidatesMockDependents?: boolean
}

const invalidateMockDependents = (mocker: WorkerMocker, mockedIds: Iterable<string>) => {
  const pending = [...mockedIds]
  const visited = new Set(pending)
  while (pending.length) {
    const node = mocker.evaluatedModules.getModuleById(pending.pop() as string)
    if (node) {
      node.importers.forEach((importer) => {
        if (visited.has(importer)) return
        visited.add(importer)
        pending.push(importer)
      })
      if (node.evaluated) mocker.evaluatedModules.invalidateModule(node)
    }
  }
}

const invalidateDependentsOnEveryMock = (mocker: WorkerMocker) => {
  const { mockPath, unmockPath } = mocker
  mocker.mockPath = function mockPathAndInvalidateDependents(this: WorkerMocker, ...args) {
    mockPath.apply(this, args)
    invalidateMockDependents(this, [args[1]])
  }
  mocker.unmockPath = function unmockPathAndInvalidateDependents(this: WorkerMocker, id) {
    unmockPath.call(this, id)
    invalidateMockDependents(this, [id])
  }
  mocker.invalidatesMockDependents = true
}

const forgetMocksOfPreviousFiles = (mocker: WorkerMocker) => {
  const previouslyMockedIds = new Set<string>()
  mocker.registries.forEach((registry) => {
    registry.registryById.forEach((_, id) => previouslyMockedIds.add(id))
  })
  mocker.registries.clear()
  invalidateMockDependents(mocker, previouslyMockedIds)
}

// A worker reused across files (isolate: false) would otherwise keep modules bound to the mocks of the file that first loaded them.
const mocker = (globalThis as { __vitest_mocker__?: WorkerMocker }).__vitest_mocker__
if (mocker) {
  if (!mocker.invalidatesMockDependents) invalidateDependentsOnEveryMock(mocker)
  forgetMocksOfPreviousFiles(mocker)
}

const workerGlobals = globalThis as { pristineClipboard?: PropertyDescriptor | null }
if (typeof navigator !== 'undefined' && workerGlobals.pristineClipboard === undefined) {
  workerGlobals.pristineClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard') ?? null
}

const restoreClipboard = () => {
  if (typeof navigator === 'undefined') return
  const { pristineClipboard } = workerGlobals
  if (pristineClipboard) Object.defineProperty(navigator, 'clipboard', pristineClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
}

const resetDocument = () => {
  if (typeof document === 'undefined') return
  document.title = ''
  document.head.replaceChildren()
  document.body.replaceChildren()
  for (const { name } of [...document.documentElement.attributes]) {
    document.documentElement.removeAttribute(name)
  }
  for (const { name } of [...document.body.attributes]) {
    document.body.removeAttribute(name)
  }
}

afterAll(() => {
  resetDocument()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  restoreClipboard()
})
