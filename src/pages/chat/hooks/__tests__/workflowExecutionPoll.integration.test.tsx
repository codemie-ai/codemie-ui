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

import { act, cleanup, render, screen } from '@testing-library/react'
import { useSnapshot } from 'valtio'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { chatsStore } from '@/store/chats'
import type { WorkflowExecutionStatus } from '@/types/entity'
import api from '@/utils/api'
import { transformChatBEtoFE } from '@/utils/chatHelpers'

import { useWorkflowExecutionPoll } from '../useWorkflowExecutionPoll'

const payload = (status: WorkflowExecutionStatus, response: string) => ({
  id: 'chat-1',
  conversation_name: 'WF',
  assistant_ids: [],
  initial_assistant_id: '',
  assistant_data: [],
  is_workflow: true,
  history: [
    { historyIndex: 0, message: 'hello', date: '2024-01-01', executionId: null },
    {
      historyIndex: 0,
      message: response,
      date: '2024-01-01',
      executionId: 'exec-1',
      workflowExecutionRef: true,
      executionStatus: status,
      thoughts: [{ id: 's1', message: response, in_progress: status !== 'Succeeded' }],
    },
  ],
})

function ChatDisplay() {
  useWorkflowExecutionPoll('chat-1')
  const { currentChat } = useSnapshot(chatsStore)
  const message = currentChat!.history[0][0]
  return (
    <div>
      {message.executionStatus}: {message.response} {message.inProgress ? 'active' : 'finished'}{' '}
      {message.thoughts?.[0]?.message}
    </div>
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  chatsStore.currentChat = null
  chatsStore.openedChatsHistory = []
})

describe('workflow polling with real chat store', () => {
  it.each(['RECOVERING'] as const)(
    'keeps partial text while %s polls empty progress and terminal responses',
    async (status) => {
      vi.useFakeTimers()
      const chat = transformChatBEtoFE(payload(status, ''))
      chat.history[0][0].response = 'partial'
      chatsStore.openedChatsHistory = [chat]
      ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
      const get = vi
        .spyOn(api, 'get')
        .mockResolvedValueOnce({ json: async () => payload(status, '') } as Response)
        .mockResolvedValueOnce({ json: async () => payload('Succeeded', '') } as Response)
      render(<ChatDisplay />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000)
      })
      expect(screen.getByText(`${status}: partial active`)).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000)
      })
      expect(screen.getByText('Succeeded: partial finished')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000)
      })
      expect(get).toHaveBeenCalledTimes(2)
    }
  )

  it.each(['RECOVERING'] as const)(
    'hydrates %s through completion and stops polling',
    async (status) => {
      vi.useFakeTimers()
      const chat = transformChatBEtoFE(payload(status, ''))
      chatsStore.openedChatsHistory = [chat]
      ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
      const get = vi
        .spyOn(api, 'get')
        .mockResolvedValueOnce({ json: async () => payload(status, 'progress') } as Response)
        .mockResolvedValueOnce({
          json: async () => payload('Succeeded', 'final answer'),
        } as Response)
      render(<ChatDisplay />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000)
      })
      expect(screen.getByText(`${status}: progress active progress`)).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000)
      })
      expect(screen.getByText('Succeeded: final answer finished final answer')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000)
      })
      expect(get).toHaveBeenCalledTimes(2)
    }
  )

  it('hydrates NEEDS_TRIAGE as finished and does not poll', async () => {
    vi.useFakeTimers()
    const chat = transformChatBEtoFE(payload('NEEDS_TRIAGE', 'partial'))
    chatsStore.openedChatsHistory = [chat]
    ;[chatsStore.currentChat] = chatsStore.openedChatsHistory
    const get = vi.spyOn(api, 'get')
    render(<ChatDisplay />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000)
    })
    expect(screen.getByText('NEEDS_TRIAGE: partial finished partial')).toBeInTheDocument()
    expect(get).not.toHaveBeenCalled()
  })
})
