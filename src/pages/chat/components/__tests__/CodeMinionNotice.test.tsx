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
import { MONTHLY_QUOTA_COPY } from '@/store/sendRefusal'
import type { Conversation } from '@/types/entity/conversation'
import { STOP_REASON_TEXT } from '@/utils/codeminionChat'
import { formatDateTime } from '@/utils/helpers'

import CodeMinionNotice from '../CodeMinionNotice'

const CHAT_ID = 'chat-1'
const CHAT = { id: CHAT_ID, history: [], assistantData: [], assistantIds: [] } as Conversation
const UNTIL = '2026-12-01T08:30:00.000Z'

const setState = (input: string, detail: Record<string, unknown> = {}, status = 'stopped') =>
  conversationStateStore.apply(CHAT_ID, {
    reply: 'idle',
    can_stop: false,
    input,
    sources: { codeminion: { reply: 'idle', can_stop: false, input, status, detail } },
  })

describe('CodeMinionNotice', () => {
  afterEach(() => {
    delete conversationStateStore.byChat[CHAT_ID]
  })

  it('renders nothing for a chat with no state', () => {
    const { container } = render(<CodeMinionNotice chat={CHAT} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing while the chat takes a message', () => {
    setState('message', {}, 'working')

    const { container } = render(<CodeMinionNotice chat={CHAT} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('tells a stopped session: the next message continues it, the local continue deadline, the unpushed work', () => {
    setState('continue', { continue_until: UNTIL })
    render(<CodeMinionNotice chat={CHAT} />)

    const notice = screen.getByTestId('codeminion-notice')
    expect(notice).toHaveTextContent('Send a message to continue it')
    expect(notice).toHaveTextContent('Unpushed work lives only in snapshots')
    expect(notice).toHaveTextContent(`kept until ${formatDateTime(UNTIL)}`)
    // Continuing is the next message: the conversation's one send continues a stopped session
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says an administrator stopped a revoked session', () => {
    setState('closed', { stop_reason: 'revoked' })

    render(<CodeMinionNotice chat={CHAT} />)

    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(
      'An administrator stopped this session. It can no longer be continued.'
    )
  })

  it('shows the failure message and reason', () => {
    setState(
      'closed',
      { failure: { reason: 'agent_failed', message: 'The agent crashed' } },
      'failed'
    )

    render(<CodeMinionNotice chat={CHAT} />)

    const notice = screen.getByTestId('codeminion-notice')
    expect(notice).toHaveTextContent('The session failed.')
    expect(notice).toHaveTextContent('The agent crashed')
    expect(notice).toHaveTextContent('Reason: agent_failed')
  })

  const lifecycle = (
    status: string,
    recovery: unknown = null,
    reply = 'running',
    input = 'message'
  ) =>
    conversationStateStore.apply(CHAT_ID, {
      reply,
      can_stop: false,
      input,
      sources: {
        codeminion: { reply, can_stop: false, input, status, detail: { recovery, agent: null } },
      },
    })
  const SNAP = '2026-12-01T08:30:00.000Z'

  it('explains a sleeping session', () => {
    lifecycle('sleeping', null, 'idle')
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent('The session is asleep.')
  })

  it('explains a waking session', () => {
    lifecycle('waking')
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent('The session is waking up.')
  })

  it('explains a recovery in progress with the snapshot time', () => {
    lifecycle('recovering', { snapshot_time: SNAP, recovered_at: null })
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(
      `The session's host was lost. It is being restored from the snapshot of ${formatDateTime(
        SNAP
      )}.`
    )
  })

  it('explains a recovered live session with the snapshot time', () => {
    lifecycle('working', { snapshot_time: SNAP, recovered_at: '2026-12-01T09:00:00.000Z' })
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(
      `The session was recovered from the snapshot of ${formatDateTime(SNAP)}.`
    )
  })

  it('omits the time when snapshot_time is null', () => {
    lifecycle('recovering', { snapshot_time: null })
    render(<CodeMinionNotice chat={CHAT} />)
    const notice = screen.getByTestId('codeminion-notice')
    expect(notice).toHaveTextContent('It is being restored from the snapshot.')
    expect(notice).not.toHaveTextContent('snapshot of')
  })

  it('renders nothing for a working session with null recovery and agent', () => {
    lifecycle('working')
    const { container } = render(<CodeMinionNotice chat={CHAT} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing for an unknown status', () => {
    lifecycle('mystery')
    const { container } = render(<CodeMinionNotice chat={CHAT} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the stopped, revoked and failed messages when recovery is set alongside continue or closed', () => {
    const recovery = { snapshot_time: SNAP, recovered_at: '2026-12-01T09:00:00.000Z' }
    lifecycle('stopped', recovery, 'idle', 'continue')
    const { unmount } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent('The session is stopped.')
    unmount()

    lifecycle('failed', recovery, 'idle', 'closed')
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent('The session failed.')
  })

  it('renders limitStopMessage with limit_scope and falls back to STOP_REASON_TEXT.limit', () => {
    setState('continue', { stop_reason: 'limit', limit_scope: 'project' })
    const { unmount } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(MONTHLY_QUOTA_COPY.project)
    unmount()

    setState('continue', { stop_reason: 'limit', limit_scope: 'member' })
    const { unmount: unmountMember } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(MONTHLY_QUOTA_COPY.member)
    unmountMember()

    setState('continue', { stop_reason: 'limit', limit_scope: null })
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(STOP_REASON_TEXT.limit)
  })

  it('lets stop_reason limit beat sleeping, while waking, recovering and recovered still win over limit', () => {
    setState('message', { stop_reason: 'limit', limit_scope: 'project' }, 'sleeping')
    const { unmount } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(MONTHLY_QUOTA_COPY.project)
    unmount()

    conversationStateStore.apply(CHAT_ID, {
      reply: 'running',
      can_stop: false,
      input: 'message',
      sources: {
        codeminion: {
          reply: 'running',
          can_stop: false,
          input: 'message',
          status: 'waking',
          detail: { stop_reason: 'limit', limit_scope: 'project' },
        },
      },
    })
    const { unmount: unmountWaking } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent('The session is waking up.')
    unmountWaking()

    conversationStateStore.apply(CHAT_ID, {
      reply: 'running',
      can_stop: false,
      input: 'message',
      sources: {
        codeminion: {
          reply: 'running',
          can_stop: false,
          input: 'message',
          status: 'recovering',
          detail: {
            stop_reason: 'limit',
            limit_scope: 'project',
            recovery: { snapshot_time: SNAP, recovered_at: null },
          },
        },
      },
    })
    const { unmount: unmountRecovering } = render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(
      'It is being restored from the snapshot'
    )
    unmountRecovering()

    conversationStateStore.apply(CHAT_ID, {
      reply: 'running',
      can_stop: false,
      input: 'message',
      sources: {
        codeminion: {
          reply: 'running',
          can_stop: false,
          input: 'message',
          status: 'working',
          detail: {
            stop_reason: 'limit',
            limit_scope: 'project',
            recovery: { snapshot_time: SNAP, recovered_at: '2026-12-01T09:00:00.000Z' },
          },
        },
      },
    })
    render(<CodeMinionNotice chat={CHAT} />)
    expect(screen.getByTestId('codeminion-notice')).toHaveTextContent(
      'The session was recovered from the snapshot'
    )
  })
})
