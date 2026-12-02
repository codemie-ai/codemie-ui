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

import { canSendContextOverride, resolveActiveAssistantId } from '../resolveActiveAssistant'

describe('resolveActiveAssistantId', () => {
  it('prefers the first mention', () => {
    expect(
      resolveActiveAssistantId({ mentions: ['m'], assistantIds: ['a'], defaultAssistantId: 'd' })
    ).toBe('m')
  })

  it('falls back to the chat assistant, then the default', () => {
    expect(
      resolveActiveAssistantId({ mentions: [], assistantIds: ['a'], defaultAssistantId: 'd' })
    ).toBe('a')
    expect(
      resolveActiveAssistantId({ mentions: [], assistantIds: [], defaultAssistantId: 'd' })
    ).toBe('d')
  })
})

describe('canSendContextOverride', () => {
  it('is true when the message has no tag or only the chat assistant tag', () => {
    expect(canSendContextOverride([], 'a')).toBe(true)
    expect(canSendContextOverride(['a'], 'a')).toBe(true)
  })

  it('is false when the message tags another assistant', () => {
    expect(canSendContextOverride(['b'], 'a')).toBe(false)
    expect(canSendContextOverride(['a', 'b'], 'a')).toBe(false)
  })

  it('is false when there is no chat assistant', () => {
    expect(canSendContextOverride([], undefined)).toBe(false)
  })
})

describe('canSendContextOverride in a multi-assistant chat', () => {
  it('is false once the chat has more than one assistant, even with no tag', () => {
    expect(canSendContextOverride([], 'a', ['a', 'b'])).toBe(false)
  })

  it('is true for a single-assistant chat', () => {
    expect(canSendContextOverride([], 'a', ['a'])).toBe(true)
  })
})
