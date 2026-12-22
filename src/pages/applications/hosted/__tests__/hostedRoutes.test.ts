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

import { describe, expect, it } from 'vitest'

import { hostedOriginOf, hostedOriginState } from '../hostedRoutes'

describe('hostedOriginOf', () => {
  it('reads back what hostedOriginState recorded', () => {
    expect(hostedOriginOf(hostedOriginState('/assistants?tab=mine#x'))).toBe(
      '/assistants?tab=mine#x'
    )
  })

  it.each([
    ['a protocol-relative address', { from: '//evil.com' }],
    ['an absolute address', { from: 'https://x.test' }],
    ['a relative address', { from: 'assistants' }],
    ['a backslash', { from: '/\\evil.com' }],
    ['a tab', { from: '/\t/evil.com' }],
    ['a newline', { from: '/\n/evil.com' }],
    ['a control character', { from: '/a\u0000b' }],
    ['a non-string', { from: 12 }],
    ['no from', {}],
    ['null', null],
    ['undefined', undefined],
    ['a string state', '/assistants'],
  ])('rejects %s', (_label, state) => {
    expect(hostedOriginOf(state)).toBeNull()
  })
})
