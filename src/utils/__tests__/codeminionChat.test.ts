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

import { describe, expect, it, vi } from 'vitest'

import { A2UI_PROTOCOL_VERSION, CATALOG_ID } from '@/a2ui/config'
import type { A2uiEnvelope } from '@/a2ui/types'
import { StatusEnum } from '@/components/StatusBadge/StatusBadge'
import { MONTHLY_QUOTA_COPY } from '@/store/sendRefusal'
import type { ConversationState } from '@/types/entity/conversationStream'
import {
  codeminionDetail,
  codeminionLifecycle,
  isCodeMinionMessage,
  isSessionSleeping,
  isSessionStopped,
  limitStopMessage,
  openQuestionTarget,
  STATE_INFO,
  STOP_REASON_TEXT,
  stateInfo,
} from '@/utils/codeminionChat'

const flags = vi.hoisted(() => ({ codeminions: true }))

vi.mock('@/utils/featureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/featureFlags')>()),
  isCodeMinionsEnabled: () => flags.codeminions,
  isFeatureEnabled: () => flags.codeminions,
}))

const state = (reply: string, input: string, detail?: unknown): ConversationState => ({
  reply,
  can_stop: false,
  input,
  sources:
    detail === undefined
      ? {}
      : { codeminion: { reply, can_stop: false, input, status: 'working', detail } },
})

describe('stateInfo', () => {
  it('gives one label, badge and prompt mode per (reply, input)', () => {
    const rows = [
      ['running', 'message'],
      ['running', 'answer'],
      ['waiting', 'message'],
      ['waiting', 'answer'],
      ['idle', 'message'],
      ['idle', 'answer'],
      ['idle', 'continue'],
      ['idle', 'closed'],
    ].map(([reply, input]) => {
      const { label, badge, promptMode } = stateInfo(state(reply, input))
      return [reply, input, label, badge, promptMode]
    })

    expect(rows).toEqual([
      ['running', 'message', 'Working', StatusEnum.InProgress, 'send'],
      ['running', 'answer', 'Working', StatusEnum.InProgress, 'send'],
      ['waiting', 'message', 'Waiting', StatusEnum.Pending, 'send'],
      ['waiting', 'answer', 'Waiting for an answer', StatusEnum.Pending, 'send'],
      ['idle', 'message', 'Idle', StatusEnum.NotStarted, 'send'],
      ['idle', 'answer', 'Waiting for an answer', StatusEnum.Pending, 'send'],
      ['idle', 'continue', 'Stopped', StatusEnum.Warning, 'continue'],
      ['idle', 'closed', 'Closed', StatusEnum.Error, 'blocked'],
    ])
  })

  it('falls back to a neutral label that sends for an unknown pair or no state', () => {
    const unknown = { label: 'Unknown', badge: StatusEnum.NotStarted, promptMode: 'send' }
    expect(stateInfo(state('mystery', 'message'))).toEqual(unknown)
    expect(stateInfo(null)).toEqual(unknown)
  })
})

describe('codeminionDetail', () => {
  it('reads the CodeMinion source detail', () => {
    const detail = { phase: 'work', continue_until: '2026-12-01T08:30:00Z', stop_reason: 'user' }

    expect(codeminionDetail(state('idle', 'continue', detail))).toEqual(detail)
  })

  it('is empty with no CodeMinion source or a detail that is not an object', () => {
    expect(codeminionDetail(state('idle', 'message'))).toEqual({})
    expect(codeminionDetail(state('idle', 'message', null))).toEqual({})
    expect(codeminionDetail(undefined)).toEqual({})
  })
})

const lifecycleState = (
  status: string,
  detail: object | null,
  reply = 'running',
  input = 'message'
): ConversationState => ({
  reply,
  can_stop: false,
  input,
  sources: { codeminion: { reply, can_stop: false, input, status, detail } },
})

describe('codeminionLifecycle', () => {
  const SNAP = '2026-12-01T08:30:00Z'

  it('returns sleeping for status sleeping', () => {
    expect(codeminionLifecycle(lifecycleState('sleeping', {}, 'idle'))).toEqual({
      kind: 'sleeping',
      snapshotTime: null,
    })
  })

  it('returns waking for status waking', () => {
    expect(codeminionLifecycle(lifecycleState('waking', {}))).toEqual({
      kind: 'waking',
      snapshotTime: null,
    })
  })

  it('returns recovering with the snapshot time while recovered_at is null', () => {
    const detail = { recovery: { snapshot_time: SNAP, recovered_at: null } }
    expect(codeminionLifecycle(lifecycleState('recovering', detail))).toEqual({
      kind: 'recovering',
      snapshotTime: SNAP,
    })
  })

  it('returns recovered with the snapshot time when recovered_at is set and the session is live', () => {
    const detail = { recovery: { snapshot_time: SNAP, recovered_at: '2026-12-01T09:00:00Z' } }
    expect(codeminionLifecycle(lifecycleState('working', detail))).toEqual({
      kind: 'recovered',
      snapshotTime: SNAP,
    })
  })

  it('returns null for recovered_at set when the input is continue or closed', () => {
    const detail = { recovery: { snapshot_time: SNAP, recovered_at: '2026-12-01T09:00:00Z' } }
    expect(codeminionLifecycle(lifecycleState('stopped', detail, 'idle', 'continue'))).toBeNull()
    expect(codeminionLifecycle(lifecycleState('failed', detail, 'idle', 'closed'))).toBeNull()
  })

  it('returns null for working with null recovery and agent', () => {
    expect(
      codeminionLifecycle(lifecycleState('working', { recovery: null, agent: null }))
    ).toBeNull()
  })

  it('returns null for unknown status and for a missing source', () => {
    expect(codeminionLifecycle(lifecycleState('mystery', {}))).toBeNull()
    expect(codeminionLifecycle(state('running', 'message'))).toBeNull()
    expect(codeminionLifecycle(null)).toBeNull()
  })

  it('ignores agent.turn', () => {
    const detail = { agent: { state: 'sleeping', turn: 'sleeping' } }
    expect(codeminionLifecycle(lifecycleState('working', detail))).toBeNull()
  })

  it('STATE_INFO keeps its eight rows', () => {
    expect(Object.keys(STATE_INFO)).toHaveLength(8)
  })
})

describe('isSessionStopped', () => {
  it('is true when input is continue or closed, or stop_reason is limit', () => {
    expect(isSessionStopped(state('idle', 'continue'))).toBe(true)
    expect(isSessionStopped(state('idle', 'closed'))).toBe(true)
    expect(isSessionStopped(state('idle', 'message', { stop_reason: 'limit' }))).toBe(true)
  })

  it('is false for non-stopped states and missing state', () => {
    expect(isSessionStopped(state('running', 'message'))).toBe(false)
    expect(isSessionStopped(state('waiting', 'answer'))).toBe(false)
    expect(isSessionStopped(state('idle', 'message', { stop_reason: 'user' }))).toBe(false)
    expect(isSessionStopped(null)).toBe(false)
    expect(isSessionStopped(undefined)).toBe(false)
  })
})

describe('isSessionSleeping', () => {
  it('is true when status is sleeping, not live, and not stopped', () => {
    expect(isSessionSleeping(lifecycleState('sleeping', {}, 'idle', 'message'))).toBe(true)
  })

  it('is false when live even if status is sleeping', () => {
    expect(isSessionSleeping(lifecycleState('sleeping', {}, 'running', 'message'))).toBe(false)
    expect(isSessionSleeping(lifecycleState('sleeping', {}, 'waiting', 'message'))).toBe(false)
  })

  it('is false when stopped even if status is sleeping', () => {
    expect(isSessionSleeping(lifecycleState('sleeping', {}, 'idle', 'continue'))).toBe(false)
    expect(isSessionSleeping(lifecycleState('sleeping', {}, 'idle', 'closed'))).toBe(false)
    expect(
      isSessionSleeping(lifecycleState('sleeping', { stop_reason: 'limit' }, 'idle', 'message'))
    ).toBe(false)
  })

  it('is false for non-sleeping statuses or missing state', () => {
    expect(isSessionSleeping(lifecycleState('working', {}, 'idle', 'message'))).toBe(false)
    expect(isSessionSleeping(lifecycleState('waking', {}, 'idle', 'message'))).toBe(false)
    expect(isSessionSleeping(null)).toBe(false)
    expect(isSessionSleeping(undefined)).toBe(false)
  })
})

describe('limitStopMessage', () => {
  it('uses MONTHLY_QUOTA_COPY for project and member limit_scope', () => {
    expect(limitStopMessage({ limit_scope: 'project' })).toBe(MONTHLY_QUOTA_COPY.project)
    expect(limitStopMessage({ limit_scope: 'member' })).toBe(MONTHLY_QUOTA_COPY.member)
  })

  it('falls back to STOP_REASON_TEXT.limit when limit_scope is null or absent', () => {
    expect(limitStopMessage({ limit_scope: null })).toBe(STOP_REASON_TEXT.limit)
    expect(limitStopMessage({})).toBe(STOP_REASON_TEXT.limit)
    expect(limitStopMessage(null)).toBe(STOP_REASON_TEXT.limit)
    expect(limitStopMessage()).toBe(STOP_REASON_TEXT.limit)
  })
})

describe('isCodeMinionMessage', () => {
  const chat = {
    assistantData: [
      { id: 'cm', type: 'codeminion' },
      { id: 'as', type: 'codemie' },
    ],
  } as never

  it('is true for a CodeMinion message and false for an ordinary assistant', () => {
    expect(isCodeMinionMessage(chat, { assistantId: 'cm' })).toBe(true)
    expect(isCodeMinionMessage(chat, { assistantId: 'as' })).toBe(false)
  })
})

describe('openQuestionTarget', () => {
  const chatWith = (history: unknown[][]) =>
    ({
      assistantData: [
        { id: 'cm', type: 'codeminion' },
        { id: 'as', type: 'codemie' },
      ],
      history,
    } as never)

  /** A surface whose input binds `/answers/0` (a question card) or `/name` (an ordinary form) */
  const card = (surfaceId: string, path = '/answers/0'): A2uiEnvelope[] => [
    { version: A2UI_PROTOCOL_VERSION, createSurface: { surfaceId, catalogId: CATALOG_ID } },
    {
      version: A2UI_PROTOCOL_VERSION,
      updateComponents: {
        surfaceId,
        components: [{ id: 'q0', component: 'TextField', label: 'Repo', value: { path } }],
      },
    },
  ]

  const open = state('waiting', 'answer', {})

  it('is the latest question card of the newest CodeMinion entry while a question is open', () => {
    const entry = {
      assistantId: 'cm',
      a2uiEnvelopes: [...card('q-old'), ...card('q-new'), ...card('form', '/name')],
    }

    expect(openQuestionTarget(chatWith([[entry]]), open)).toEqual({ entry, surfaceId: 'q-new' })
  })

  it('is null without an open question, a CodeMinion newest entry or a question card', () => {
    const cm = { assistantId: 'cm', a2uiEnvelopes: card('q') }

    expect(openQuestionTarget(chatWith([[cm]]), state('idle', 'closed', {}))).toBeNull()
    expect(
      openQuestionTarget(chatWith([[cm, { assistantId: 'as', a2uiEnvelopes: card('q2') }]]), open)
    ).toBeNull()
    expect(
      openQuestionTarget(
        chatWith([[{ assistantId: 'cm', a2uiEnvelopes: card('f', '/name') }]]),
        open
      )
    ).toBeNull()
    expect(openQuestionTarget(null, open)).toBeNull()
  })

  it('gives the same target with features:codeminions on and off', () => {
    const entry = { assistantId: 'cm', a2uiEnvelopes: card('q') }
    const chat = chatWith([[entry]])

    flags.codeminions = true
    const withFlag = openQuestionTarget(chat, open)
    flags.codeminions = false
    const withoutFlag = openQuestionTarget(chat, open)
    flags.codeminions = true

    expect(withFlag).toEqual({ entry, surfaceId: 'q' })
    expect(withoutFlag).toEqual(withFlag)
  })
})
