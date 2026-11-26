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

import { extractFileItems } from '../quillModules'

const segment = (value: string) => `${Array.from(value).length}~${value}`
const currentId = (name: string) => btoa(segment('text/plain') + segment('owner') + segment(name))
const legacyId = (name: string) => btoa(`text/plain_owner_${name}`)

const historyOf = (...fileNames: string[]) => [[{ fileNames }]] as any

describe('extractFileItems', () => {
  it('lists current-format and legacy names, sorted', () => {
    const items = extractFileItems(historyOf(legacyId('b.txt'), currentId('a.txt')))

    expect(items.map((item) => item.value)).toEqual(['a.txt', 'b.txt'])
  })

  it('skips undecodable and empty-name ids without throwing and keeps valid ones', () => {
    const items = extractFileItems(
      historyOf('not base64!', 'README', currentId(''), legacyId(''), currentId('ok.txt'))
    )

    expect(items.map((item) => item.value)).toEqual(['ok.txt'])
  })
})
