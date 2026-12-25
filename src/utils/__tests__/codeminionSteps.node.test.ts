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

import type { Thought } from '@/types/entity/conversation'

import {
  appendBackgroundMessage,
  BACKGROUND_DELIVERY_ID_PREFIX,
  BACKGROUND_MESSAGE_MAX_CHARS,
  backgroundDeliveryMeta,
  backgroundTaskMeta,
  canAcceptBackgroundMeta,
  closeBackgroundStep,
  isBackgroundDelivery,
  isBackgroundRunning,
  isBackgroundStep,
  isSessionTerminalFrame,
  mergeBackgroundTaskMeta,
  resolveBackgroundAuthorName,
  splitGatewayMark,
  stripUntrustedBackgroundMeta,
} from '../codeminionSteps'

const makeThought = (overrides: Partial<Thought> = {}): Thought => ({
  id: 'agent:bg:task-1',
  author_name: 'Run tests',
  message: '',
  in_progress: true,
  ...overrides,
})

describe('splitGatewayMark', () => {
  it('splits the ✓ or ✗ a gateway record title ends with', () => {
    expect(splitGatewayMark('POST git-receive-pack ✓')).toEqual({
      title: 'POST git-receive-pack',
      mark: '✓',
    })
    expect(splitGatewayMark('PUT /api/issues  ✗')).toEqual({ title: 'PUT /api/issues', mark: '✗' })
  })

  it('is null for a title with no mark at its end', () => {
    expect(splitGatewayMark('push ✓ allowed')).toBeNull()
    expect(splitGatewayMark('')).toBeNull()
  })
})

describe('backgroundTaskMeta', () => {
  it('extracts valid background_task metadata including open-string kind and stop_reason', () => {
    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: {
            task_id: 'task-1',
            kind: 'command',
            state: 'running',
            exit_code: null,
          },
        },
      })
    ).toEqual({
      task_id: 'task-1',
      kind: 'command',
      state: 'running',
      exit_code: null,
    })

    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: {
            task_id: 'task-2',
            kind: 'workflow_job',
            state: 'stopped',
            exit_code: 137,
            stop_reason: 'custom_policy_limit',
          },
        },
      })
    ).toEqual({
      task_id: 'task-2',
      kind: 'workflow_job',
      state: 'stopped',
      exit_code: 137,
      stop_reason: 'custom_policy_limit',
    })
  })

  it('degrades unknown non-running state values to unknown instead of dropping metadata', () => {
    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: {
            task_id: 't1',
            kind: 'subagent',
            state: 'timed_out',
            exit_code: null,
          },
        },
      })
    ).toEqual({
      task_id: 't1',
      kind: 'subagent',
      state: 'unknown',
      exit_code: null,
    })
  })

  it('returns null for missing or malformed background_task metadata', () => {
    expect(backgroundTaskMeta(null)).toBeNull()
    expect(backgroundTaskMeta({})).toBeNull()
    expect(backgroundTaskMeta({ metadata: { background_task: 'nope' } })).toBeNull()
    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: { task_id: '', kind: 'command', state: 'running', exit_code: null },
        },
      })
    ).toBeNull()
    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: { task_id: 't1', kind: '   ', state: 'running', exit_code: null },
        },
      })
    ).toBeNull()
    expect(
      backgroundTaskMeta({
        metadata: {
          background_task: { task_id: 't1', kind: 'command', state: 'completed', exit_code: '0' },
        },
      })
    ).toBeNull()
  })
})

describe('backgroundDeliveryMeta', () => {
  it('extracts delivery metadata including event_id and deliveries array', () => {
    expect(
      backgroundDeliveryMeta({
        metadata: {
          background_delivery: {
            delivery_id: 'del-1',
            task_id: 'task-1',
            kind: 'monitor',
            event_id: 'evt-9',
            continuing: true,
            deliveries: [
              { delivery_id: 'del-1', task_id: 'task-1', task_kind: 'monitor', event_id: 'evt-9' },
              { delivery_id: 'del-2' },
            ],
          },
        },
      })
    ).toEqual({
      delivery_id: 'del-1',
      task_id: 'task-1',
      kind: 'monitor',
      event_id: 'evt-9',
      continuing: true,
      deliveries: [
        { delivery_id: 'del-1', task_id: 'task-1', task_kind: 'monitor', event_id: 'evt-9' },
        { delivery_id: 'del-2' },
      ],
    })
  })

  it('requires only delivery_id so dedup works when optional fields are omitted', () => {
    expect(
      backgroundDeliveryMeta({
        metadata: {
          background_delivery: {
            delivery_id: 'del-min',
          },
        },
      })
    ).toEqual({
      delivery_id: 'del-min',
    })

    expect(
      backgroundDeliveryMeta({
        metadata: {
          background_delivery: {
            delivery_id: '',
          },
        },
      })
    ).toBeNull()
  })
})

describe('isBackgroundStep / isBackgroundRunning / isBackgroundDelivery', () => {
  it('identifies background steps, running background steps, and deliveries with agent:bg-turn: id', () => {
    const running = makeThought({
      in_progress: true,
      metadata: {
        background_task: { task_id: 't1', kind: 'command', state: 'running', exit_code: null },
      },
    })
    const closedRunning = makeThought({ ...running, in_progress: false })
    const completed = makeThought({
      in_progress: false,
      metadata: {
        background_task: { task_id: 't1', kind: 'command', state: 'completed', exit_code: 0 },
      },
    })
    const delivery = makeThought({
      id: `${BACKGROUND_DELIVERY_ID_PREFIX}del-1`,
      in_progress: false,
      metadata: {
        background_delivery: {
          delivery_id: 'del-1',
        },
      },
    })

    expect(isBackgroundStep(running)).toBe(true)
    expect(isBackgroundStep(delivery)).toBe(false)
    expect(isBackgroundRunning(running)).toBe(true)
    expect(isBackgroundRunning(closedRunning)).toBe(false)
    expect(isBackgroundRunning(completed)).toBe(false)
    expect(isBackgroundRunning({ ...running, aborted: true })).toBe(false)
    expect(isBackgroundRunning({ ...running, error: true })).toBe(false)
    expect(isBackgroundDelivery(delivery)).toBe(true)
    expect(isBackgroundDelivery(running)).toBe(false)
  })
})

describe('isSessionTerminalFrame', () => {
  it('detects session_terminal on a frame thought or thought directly', () => {
    expect(isSessionTerminalFrame({ thought: { metadata: { session_terminal: true } } })).toBe(true)
    expect(isSessionTerminalFrame({ metadata: { session_terminal: true } })).toBe(true)
    expect(isSessionTerminalFrame({ thought: { metadata: { session_terminal: false } } })).toBe(
      false
    )
    expect(isSessionTerminalFrame({ thought: { metadata: { session_terminal: 'true' } } })).toBe(
      false
    )
    expect(isSessionTerminalFrame({ thought: null })).toBe(false)
    expect(isSessionTerminalFrame(null)).toBe(false)
  })
})

describe('appendBackgroundMessage', () => {
  it('joins non-empty updates with newline, dedupes consecutive identical text, and caps to 64 KiB tail', () => {
    expect(appendBackgroundMessage('', 'line 1')).toBe('line 1')
    expect(appendBackgroundMessage('line 1', '')).toBe('line 1')
    expect(appendBackgroundMessage('line 1', 'line 1')).toBe('line 1')
    expect(appendBackgroundMessage('line 1', 'line 2')).toBe('line 1\nline 2')
    expect(appendBackgroundMessage('line 1\nline 2', 'line 2')).toBe('line 1\nline 2')

    const large = 'x'.repeat(BACKGROUND_MESSAGE_MAX_CHARS + 500)
    const capped = appendBackgroundMessage('prefix', large)
    expect(capped.length).toBe(BACKGROUND_MESSAGE_MAX_CHARS)
    expect(capped.endsWith('x'.repeat(100))).toBe(true)
  })
})

describe('resolveBackgroundAuthorName / mergeBackgroundTaskMeta / stripUntrustedBackgroundMeta', () => {
  it('replaces generic background author names with a specific name and preserves specific names', () => {
    expect(resolveBackgroundAuthorName('Tool', 'Run build')).toBe('Run build')
    expect(resolveBackgroundAuthorName('Background task', 'Run build')).toBe('Run build')
    expect(resolveBackgroundAuthorName('Background monitor', 'Watch CI')).toBe('Watch CI')
    expect(resolveBackgroundAuthorName('Run build', 'Tool')).toBe('Run build')
    expect(resolveBackgroundAuthorName('Run build', 'Background command')).toBe('Run build')
  })

  it('keeps task_id and kind immutable when merging background_task metadata', () => {
    expect(
      mergeBackgroundTaskMeta(
        { task_id: 'task-1', kind: 'command', state: 'running', exit_code: null },
        { task_id: 'spoofed', kind: 'monitor', state: 'completed', exit_code: 0 }
      )
    ).toEqual({
      task_id: 'task-1',
      kind: 'command',
      state: 'completed',
      exit_code: 0,
    })
  })

  it('strips untrusted background metadata from non-agent brand-new thoughts while allowing agent: and gateway', () => {
    expect(canAcceptBackgroundMeta('agent:tool-1', 'agent')).toBe(true)
    expect(canAcceptBackgroundMeta('setup', 'gateway')).toBe(true)
    expect(canAcceptBackgroundMeta('setup', 'agent')).toBe(false)
    expect(canAcceptBackgroundMeta('setup', undefined)).toBe(false)

    const untrusted: Partial<Thought> = {
      id: 'setup:1',
      metadata: {
        background_task: { task_id: 't1', kind: 'command', state: 'running', exit_code: null },
        background_delivery: { delivery_id: 'd1' },
        keep: true,
      },
    }
    stripUntrustedBackgroundMeta(untrusted, 'agent')
    expect(untrusted.metadata).toEqual({ keep: true })
  })
})

describe('closeBackgroundStep', () => {
  it('closes a running background step to stopped and sets aborted: true (matching server fold)', () => {
    const step = makeThought({
      in_progress: true,
      metadata: {
        background_task: { task_id: 'task-1', kind: 'command', state: 'running', exit_code: null },
      },
    })

    expect(closeBackgroundStep(step, 'stopped', 'session_stopped')).toBe(true)
    expect(step.in_progress).toBe(false)
    expect(step.aborted).toBe(true)
    expect(backgroundTaskMeta(step)).toEqual({
      task_id: 'task-1',
      kind: 'command',
      state: 'stopped',
      exit_code: null,
      stop_reason: 'session_stopped',
    })
  })

  it('supports unknown state without setting aborted, preserves terminal states, and ignores non-background steps', () => {
    const sleeping = makeThought({
      in_progress: true,
      metadata: {
        background_task: { task_id: 'task-2', kind: 'monitor', state: 'running', exit_code: null },
      },
    })
    expect(closeBackgroundStep(sleeping, 'unknown')).toBe(true)
    expect(sleeping.in_progress).toBe(false)
    expect(sleeping.aborted).toBeUndefined()
    expect(backgroundTaskMeta(sleeping)?.state).toBe('unknown')

    const completed = makeThought({
      in_progress: false,
      metadata: {
        background_task: { task_id: 'task-3', kind: 'command', state: 'completed', exit_code: 0 },
      },
    })
    expect(closeBackgroundStep(completed, 'stopped')).toBe(false)
    expect(backgroundTaskMeta(completed)?.state).toBe('completed')

    const foreground = makeThought({ id: 'agent:tool-1', in_progress: true, metadata: {} })
    expect(closeBackgroundStep(foreground, 'stopped')).toBe(false)
    expect(foreground.in_progress).toBe(true)
  })
})
