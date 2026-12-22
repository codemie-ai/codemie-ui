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

import { AssistantType } from '@/constants/assistants'

import {
  asksLiveState,
  clearPolicy,
  codeMinionKind,
  listenPolicy,
  modelPresentation,
  REGULAR_CLEAR_POLICY,
  REGULAR_PRESENTATION,
  resolveShownModel,
} from '../chatKindPolicy'

const regular = { type: 'codemie' as AssistantType }
const minion = { type: AssistantType.CODEMINION }

const CASES = [
  { chat: 'empty', assistants: [], any: false, every: false },
  { chat: 'regular', assistants: [regular], any: false, every: false },
  { chat: 'CodeMinion', assistants: [minion], any: true, every: true },
  { chat: 'mixed', assistants: [regular, minion], any: true, every: false },
]

describe('codeMinionKind', () => {
  it.each(CASES)(
    'resolves a $chat chat, and is off with the flag off',
    ({ assistants, any, every }) => {
      expect(codeMinionKind(assistants)).toEqual({ any, every })
      expect(codeMinionKind(assistants, false)).toEqual({ any: false, every: false })
    }
  )
})

describe('listenPolicy', () => {
  it.each(CASES)(
    'applies the CodeMinion row to a $chat chat when any is one, the regular row with the flag off',
    (row) => {
      const policy = listenPolicy(row.assistants, true)

      expect(policy.backoffMaxMs).toBe(row.any ? 4_000 : 30_000)
      expect(policy.listensWhileIdle({ input: 'message' })).toBe(row.any)
      expect(policy.listensWhileIdle({ input: 'closed' })).toBe(false)
      expect(policy.listensWhileIdle(undefined)).toBe(false)

      const off = listenPolicy(row.assistants, false)
      expect(off.backoffMaxMs).toBe(30_000)
      expect(off.listensWhileIdle({ input: 'message' })).toBe(false)
    }
  )
})

describe('clearPolicy', () => {
  const regularAssistant = { id: 'r1', type: 'codemie' }
  const minionAssistant = { id: 'm1', type: AssistantType.CODEMINION }

  it.each([
    {
      name: 'a chat started with a regular assistant though a CodeMinion joined later (AR-11)',
      list: [regularAssistant, minionAssistant],
      initial: 'r1',
      flag: true,
    },
    { name: 'an empty chat', list: [], initial: 'm1', flag: true },
    { name: 'an unknown initial assistant', list: [minionAssistant], initial: null, flag: true },
    { name: 'the flag off', list: [minionAssistant], initial: 'm1', flag: false },
  ])('gives the regular dialog to $name', ({ list, initial, flag }) => {
    expect(clearPolicy(list, initial, flag)).toBe(REGULAR_CLEAR_POLICY)
  })

  it('gives a chat started with a CodeMinion the session dialog (AR-11)', () => {
    const policy = clearPolicy([minionAssistant, regularAssistant], 'm1', true)

    expect(policy).not.toBe(REGULAR_CLEAR_POLICY)
    expect(policy.points.length).toBeGreaterThan(0)
    expect(clearPolicy([minionAssistant], 'm1', true)).toBe(policy)
  })

  it('follows the named initial assistant, not the list order', () => {
    expect(clearPolicy([regularAssistant, minionAssistant], 'm1', true)).not.toBe(
      REGULAR_CLEAR_POLICY
    )
    expect(clearPolicy([minionAssistant, regularAssistant], 'r1', true)).toBe(REGULAR_CLEAR_POLICY)
  })

  it('has no awaited reset or deadline: Clear is the same call for every kind', () => {
    expect(clearPolicy([minionAssistant], 'm1', true)).not.toHaveProperty('awaited')
    expect(clearPolicy([minionAssistant], 'm1', true)).not.toHaveProperty('deadlineMs')
    expect(REGULAR_CLEAR_POLICY).not.toHaveProperty('awaited')
    expect(REGULAR_CLEAR_POLICY).not.toHaveProperty('deadlineMs')
  })
})

describe('modelPresentation', () => {
  it('offers the recommended model to a regular chat only', () => {
    expect(modelPresentation([regular], true).offersRecommended).toBe(true)
    expect(modelPresentation([minion], true).offersRecommended).toBe(false)
    expect(modelPresentation([regular, minion], true).offersRecommended).toBe(true)
  })
})

describe('resolveShownModel', () => {
  const CODEMINION_PRESENTATION = { ...REGULAR_PRESENTATION, showsEffectiveModel: true }
  // A payload that still says model_locked: false must not lock anything
  const chat = (extra: Record<string, unknown> = {}) =>
    ({ llmModel: 'stored', effectiveModel: 'effective', modelLocked: false, ...extra } as any)

  it('shows the stored pick, whatever the raw switch flag says', () => {
    expect(resolveShownModel(chat(), REGULAR_PRESENTATION)).toBe('stored')
    expect(resolveShownModel(chat(), CODEMINION_PRESENTATION)).toBe('stored')
  })

  it('falls back to the effective model for a kind that shows it', () => {
    expect(resolveShownModel(chat({ llmModel: null }), CODEMINION_PRESENTATION)).toBe('effective')
  })

  it('is null with no pick for a kind that shows no effective model', () => {
    expect(resolveShownModel(chat({ llmModel: null }), REGULAR_PRESENTATION)).toBeNull()
    expect(resolveShownModel(null, REGULAR_PRESENTATION)).toBeNull()
  })
})

describe('asksLiveState', () => {
  it.each(CASES)('is $any for a $chat chat with the flag on, never with the flag off', (row) => {
    expect(asksLiveState(row.assistants, true)).toBe(row.any)
    expect(asksLiveState(row.assistants, false)).toBe(false)
  })

  it('never asks for a chat with no assistants', () => {
    expect(asksLiveState(undefined, true)).toBe(false)
  })
})
