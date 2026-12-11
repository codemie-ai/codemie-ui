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
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { chatGenerationStore } from '@/store/chatGeneration'
import { conversationStateStore } from '@/store/conversationState'

import CodeMinionStopButton from '../CodeMinionStopButton'

vi.mock('@/utils/api', () => ({
  ABORT_ERROR: 'AbortError',
  DEFAULT_ERROR_MESSAGE: 'Oops! Something went wrong',
  default: { stream: vi.fn(), post: vi.fn(), put: vi.fn(), get: vi.fn(), delete: vi.fn() },
}))

vi.mock('@/store/assistants', () => ({
  assistantsStore: { getAssistant: vi.fn(), updateRecentAssistants: vi.fn() },
}))

vi.mock('@/store/chats', () => ({ chatsStore: { currentChat: null, openedChatsHistory: [] } }))

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: {
    getExecutionStates: vi.fn(),
    updateWorkflowExecutionStateOutput: vi.fn(),
  },
}))

vi.mock('@/utils/helpers', () => ({ fileToBase64: vi.fn() }))

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))

const CHAT_ID = 'chat-1'

const setState = (reply: string, canStop: boolean) =>
  conversationStateStore.apply(CHAT_ID, { reply, can_stop: canStop, input: 'message', sources: {} })

/** A state in a stop phase: the sources' own status/detail, `can_stop` as merged by the backend */
const setPhase = (
  canStop: boolean,
  stopPhase: 'after_step' | 'stopping' | null,
  sources: Record<string, object>
) =>
  conversationStateStore.apply(CHAT_ID, {
    reply: 'idle',
    can_stop: canStop,
    input: 'continue',
    stop_phase: stopPhase,
    sources: Object.fromEntries(
      Object.entries(sources).map(([name, own]) => [
        name,
        { reply: 'idle', can_stop: false, input: null, status: null, ...own },
      ])
    ),
  })

describe('CodeMinionStopButton', () => {
  afterEach(() => {
    delete conversationStateStore.byChat[CHAT_ID]
    delete chatGenerationStore.chatAbortControllers[CHAT_ID]
    vi.restoreAllMocks()
  })

  it('renders nothing before the chat has a state', () => {
    const { container } = render(<CodeMinionStopButton chatId={CHAT_ID} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows while the state can stop', () => {
    setState('idle', true)

    render(<CodeMinionStopButton chatId={CHAT_ID} />)

    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  })

  it('hides while the state cannot stop and nothing is in flight here', () => {
    setState('idle', false)

    render(<CodeMinionStopButton chatId={CHAT_ID} />)

    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('shows while this tab has a request in flight, even if the state cannot stop yet', () => {
    setState('idle', false)
    chatGenerationStore.chatAbortControllers[CHAT_ID] = new AbortController()

    render(<CodeMinionStopButton chatId={CHAT_ID} />)

    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  })

  it('stops the conversation through its one stop on click', async () => {
    setState('running', true)
    const stop = vi.spyOn(chatGenerationStore, 'stopChatGeneration').mockReturnValue(undefined)
    render(<CodeMinionStopButton chatId={CHAT_ID} />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Stop' }))

    expect(stop).toHaveBeenCalledWith(CHAT_ID)
  })

  describe('during a stop phase', () => {
    it('is disabled with "Stopping…" while the merged stop phase is stopping and the session cannot stop', async () => {
      setPhase(false, 'stopping', { assistant: { status: 'stopping', stop_phase: 'stopping' } })
      const stop = vi.spyOn(chatGenerationStore, 'stopChatGeneration').mockReturnValue(undefined)

      render(<CodeMinionStopButton chatId={CHAT_ID} />)
      const button = screen.getByRole('button', { name: 'Stopping…' })
      await userEvent.setup().click(button)

      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('data-tooltip-content', 'Stopping…')
      expect(stop).not.toHaveBeenCalled()
    })

    it('is disabled with "Stopping after the current step" while the stop waits for the step', () => {
      setPhase(false, 'after_step', { codeminion: { stop_phase: 'after_step' } })

      render(<CodeMinionStopButton chatId={CHAT_ID} />)
      const button = screen.getByRole('button', { name: 'Stopping after the current step' })

      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('data-tooltip-content', 'Stopping after the current step')
      expect(button).toHaveTextContent('Stopping after the current step')
    })

    it('stays enabled in a mixed chat while another source stops and the session can still stop', async () => {
      setPhase(true, 'stopping', {
        assistant: { status: 'stopping', stop_phase: 'stopping' },
        codeminion: { can_stop: true },
      })
      const stop = vi.spyOn(chatGenerationStore, 'stopChatGeneration').mockReturnValue(undefined)

      render(<CodeMinionStopButton chatId={CHAT_ID} />)
      const button = screen.getByRole('button', { name: 'Stop' })
      await userEvent.setup().click(button)

      expect(button).toBeEnabled()
      expect(stop).toHaveBeenCalledWith(CHAT_ID)
    })

    it('ignores the private detail key and a source status without a merged stop phase', () => {
      setPhase(false, null, {
        codeminion: { status: 'stopping', detail: { stop_requested: true } },
      })

      render(<CodeMinionStopButton chatId={CHAT_ID} />)

      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
  })
})
