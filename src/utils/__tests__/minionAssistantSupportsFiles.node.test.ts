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

import { describe, expect, it } from 'vitest'

import { minionAssistantSupportsFiles } from '../minionAssistantSupportsFiles'

describe('minionAssistantSupportsFiles', () => {
  it('returns the boolean the record carries, either way', () => {
    expect(minionAssistantSupportsFiles({ supports_files: true })).toBe(true)
    expect(minionAssistantSupportsFiles({ supports_files: false })).toBe(false)
  })

  it('returns undefined for a missing input, a missing key or a non-boolean value', () => {
    expect(minionAssistantSupportsFiles(undefined)).toBeUndefined()
    expect(minionAssistantSupportsFiles(null)).toBeUndefined()
    expect(minionAssistantSupportsFiles('supports_files')).toBeUndefined()
    expect(minionAssistantSupportsFiles({})).toBeUndefined()
    expect(minionAssistantSupportsFiles({ supports_files: 'yes' })).toBeUndefined()
    expect(minionAssistantSupportsFiles({ supports_files: null })).toBeUndefined()
  })
})
