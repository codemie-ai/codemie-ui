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

import './shared'

import { vi } from 'vitest'

vi.mock('@/utils/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/utils/api')>()
  return {
    default: {
      get: vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve([]) }),
      post: vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(null) }),
      put: vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(null) }),
      delete: vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(null) }),
      patch: vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(null) }),
      handleError: mod.default.handleError,
      downloadFileStream: mod.default.downloadFileStream.bind(mod.default),
    },
    parseContentDispositionFilename: mod.parseContentDispositionFilename,
    sanitizeFileName: mod.sanitizeFileName,
    hostedDownloadFileName: mod.hostedDownloadFileName,
    stripUuidPrefix: mod.stripUuidPrefix,
    artifactFileName: mod.artifactFileName,
    formatErrorMessage: mod.formatErrorMessage,
  }
})

vi.mock('@/utils/storage', () => ({
  default: {
    getObject: vi.fn().mockReturnValue([]),
    get: vi.fn().mockReturnValue([]),
    put: vi.fn(),
    remove: vi.fn(),
  },
}))

vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  useSnapshot: vi.fn().mockImplementation((store) => store),
  subscribe: vi.fn().mockImplementation(() => () => {}),
}))
