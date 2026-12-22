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

import { readLive } from '@/utils/codeminionChatContract'

describe('readLive', () => {
  it('unwraps decision entries and drops the ones that are not decisions', () => {
    const approval = { decision_id: 'd-1' }
    const decisions = [
      { type: 'decision', item: approval },
      { type: 'other', item: {} },
      null,
      { type: 'decision' },
    ]

    expect(readLive({ live: { cursor: 'c-1', decisions } })).toEqual({
      cursor: 'c-1',
      approvals: [approval],
    })
  })

  it('reads no approvals from a history without a live part', () => {
    expect(readLive({})).toEqual({ cursor: null, approvals: [] })
  })
})
