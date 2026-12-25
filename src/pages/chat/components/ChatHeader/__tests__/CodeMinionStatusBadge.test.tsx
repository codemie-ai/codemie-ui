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

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { conversationStateStore } from '@/store/conversationState'
import type { ConversationState } from '@/types/entity/conversationStream'
import { formatDateTime } from '@/utils/helpers'

import CodeMinionStatusBadge from '../CodeMinionStatusBadge'

const CHAT_ID = 'chat-1'

const SNAPSHOT = '2026-12-01T08:30:00.000Z'

const setState = (
  reply: string,
  input: string,
  detail: Record<string, unknown> = {},
  status = 'working'
) => {
  const state: ConversationState = {
    reply,
    can_stop: false,
    input,
    sources: { codeminion: { reply, can_stop: false, input, status, detail } },
  }
  conversationStateStore.apply(CHAT_ID, state)
}

describe('CodeMinionStatusBadge', () => {
  afterEach(() => {
    delete conversationStateStore.byChat[CHAT_ID]
  })

  it.each([
    ['running', 'message', 'Working'],
    ['running', 'answer', 'Working'],
    ['waiting', 'message', 'Waiting'],
    ['waiting', 'answer', 'Waiting for an answer'],
    ['idle', 'message', 'Idle'],
    ['idle', 'answer', 'Waiting for an answer'],
    ['idle', 'continue', 'Stopped'],
    ['idle', 'closed', 'Closed'],
  ])('shows reply %s with input %s as "%s"', (reply, input, label) => {
    setState(reply, input)

    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)

    expect(screen.getByRole('status')).toHaveTextContent(label)
  })

  it('renders nothing before the chat has a state', () => {
    const { container } = render(<CodeMinionStatusBadge chatId={CHAT_ID} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows a live session in the setup phase as "Setting up"', () => {
    setState('running', 'message', { phase: 'setup' })

    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)

    expect(screen.getByRole('status')).toHaveTextContent('Setting up')
  })

  it('shows an ended session in the setup phase by its state', () => {
    setState('idle', 'continue', { phase: 'setup' })

    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)

    expect(screen.getByRole('status')).toHaveTextContent('Stopped')
  })

  it('shows Sleeping for status sleeping', () => {
    setState('idle', 'message', {}, 'sleeping')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Sleeping')
  })

  it('shows Waking for status waking', () => {
    setState('running', 'message', {}, 'waking')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Waking')
  })

  it('shows Recovering for status recovering', () => {
    setState('running', 'message', { recovery: { snapshot_time: SNAPSHOT } }, 'recovering')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Recovering')
  })

  it('shows Working and Recovered from the snapshot time when recovered_at is set', () => {
    setState('running', 'message', {
      recovery: { snapshot_time: SNAPSHOT, recovered_at: '2026-12-01T09:00:00.000Z' },
    })
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)

    const badges = screen.getAllByRole('status')
    expect(badges[0]).toHaveTextContent('Working')
    expect(badges[1]).toHaveTextContent(`Recovered from ${formatDateTime(SNAPSHOT)}`)
  })

  it('keeps the reply:input label when agent.turn disagrees', () => {
    setState('running', 'message', { agent: { state: 'sleeping', turn: 'user' } })
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Working')
  })

  it('renders the existing label for unknown status, null recovery and null agent', () => {
    setState('running', 'message', { recovery: null, agent: null }, 'mystery')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Working')
  })

  it('goes from Recovering to Recovered to the plain label as states replace each other', () => {
    setState('running', 'message', { recovery: { snapshot_time: SNAPSHOT } }, 'recovering')
    const { rerender } = render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Recovering')

    setState('running', 'message', {
      recovery: { snapshot_time: SNAPSHOT, recovered_at: '2026-12-01T09:00:00.000Z' },
    })
    rerender(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getAllByRole('status')[1]).toHaveTextContent('Recovered from')

    setState('running', 'message', { recovery: null })
    rerender(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Working')
  })

  it('shows Stopped instead of Sleeping when a sleeping session is stopped by quota limit', () => {
    setState('idle', 'continue', { stop_reason: 'limit', limit_scope: 'project' }, 'sleeping')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Stopped')
  })

  it('shows Running in background when foreground reply is idle and active_background_tasks > 0', () => {
    setState('idle', 'message', { active_background_tasks: 2 })
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Running in background')
  })

  it('keeps Idle when active_background_tasks is 0', () => {
    setState('idle', 'message', { active_background_tasks: 0 })
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Idle')
  })

  it('keeps Waiting for an answer when input is answer even if active_background_tasks > 0 (#3)', () => {
    setState('idle', 'answer', { active_background_tasks: 2 })
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for an answer')
  })

  it('shows Stopped instead of Idle when sleeping session is stopped by limit with input message (#4)', () => {
    setState('idle', 'message', { stop_reason: 'limit', limit_scope: 'member' }, 'sleeping')
    render(<CodeMinionStatusBadge chatId={CHAT_ID} />)
    expect(screen.getByRole('status')).toHaveTextContent('Stopped')
  })
})
