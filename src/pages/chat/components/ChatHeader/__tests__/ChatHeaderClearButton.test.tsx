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

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent, { UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AssistantType } from '@/constants/assistants'
import { clearPolicy } from '@/pages/chat/hooks/chatKindPolicy'
import { chatsStore } from '@/store/chats'
import { Conversation } from '@/types/entity/conversation'
import api from '@/utils/api'

import ChatHeaderClearButton from '../ChatHeaderClearButton'

vi.hoisted(() => vi.resetModules())

const CODEMINION = clearPolicy([{ id: 'a1', type: AssistantType.CODEMINION }], 'a1', true)
const REGULAR = clearPolicy([], null, true)

vi.unmock('valtio')

const ok = { json: async () => ({}) } as any
const spyDelete = () => vi.spyOn(api, 'delete')
const spyClear = () => vi.spyOn(chatsStore, 'clearChatHistory')

const mockChat = {
  id: 'chat-123',
  name: 'Test Chat',
  isGroup: false,
  assistantData: [],
} as unknown as Conversation

describe('ChatHeaderClearButton', () => {
  let user: UserEvent
  let del: ReturnType<typeof spyDelete>
  let clear: ReturnType<typeof spyClear>

  beforeEach(() => {
    user = userEvent.setup()
    vi.restoreAllMocks()
    chatsStore.currentChat = { ...mockChat }
    del = spyDelete().mockResolvedValue(ok)
    clear = spyClear()
    vi.spyOn(chatsStore, 'getChat').mockResolvedValue(undefined)
  })

  it('renders clear button', () => {
    render(<ChatHeaderClearButton />)
    const button = screen.getByRole('button')
    expect(button).toBeInTheDocument()
    expect(button).toHaveAttribute('data-tooltip-content', 'Clear Chat')
  })

  it('opens confirmation modal when clicked', async () => {
    render(<ChatHeaderClearButton />)

    const clearButton = screen.getByRole('button')
    await user.click(clearButton)

    expect(screen.getByText('Clear conversation')).toBeInTheDocument()
  })

  it('displays correct modal message', async () => {
    render(<ChatHeaderClearButton />)

    await user.click(screen.getByRole('button'))

    expect(
      screen.getByText(
        'Are you sure you want to clear this conversation? This action cannot be undone.'
      )
    ).toBeInTheDocument()
  })

  it('displays Clear confirm button', async () => {
    render(<ChatHeaderClearButton />)

    await user.click(screen.getByRole('button'))

    expect(screen.getByRole('button', { name: /^clear$/i })).toBeInTheDocument()
  })

  it('modal is not visible initially', () => {
    render(<ChatHeaderClearButton />)
    expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
  })

  it('closes modal when cancel is clicked', async () => {
    render(<ChatHeaderClearButton />)

    await user.click(screen.getByRole('button'))
    expect(screen.getByText('Clear conversation')).toBeInTheDocument()

    const cancelButton = screen.getByRole('button', { name: /cancel/i })
    await user.click(cancelButton)

    await waitFor(() => {
      expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
    })
  })

  it('calls clearChatHistory when confirm is clicked', async () => {
    render(<ChatHeaderClearButton />)

    await user.click(screen.getByRole('button'))
    const confirmButton = screen.getByRole('button', { name: /^clear$/i })
    await user.click(confirmButton)

    expect(clear).toHaveBeenCalledWith('chat-123')
  })

  it('closes modal after confirming', async () => {
    render(<ChatHeaderClearButton />)

    await user.click(screen.getByRole('button'))
    const confirmButton = screen.getByRole('button', { name: /^clear$/i })
    await user.click(confirmButton)

    await waitFor(() => {
      expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
    })
  })

  it('closes when another chat is shown', async () => {
    render(<ChatHeaderClearButton policy={CODEMINION} />)
    await user.click(screen.getByRole('button', { name: 'Clear Chat' }))
    expect(screen.getByText('Clear conversation')).toBeInTheDocument()

    act(() => {
      chatsStore.currentChat = { ...mockChat, id: 'chat-456' }
    })

    await waitFor(() => {
      expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
    })
  })

  describe.each([
    ['a CodeMinion', CODEMINION],
    ['a regular', REGULAR],
  ])('for %s chat', (_, policy) => {
    it('confirms and closes at once while the DELETE is still pending, with no progress or error', async () => {
      del.mockReturnValue(new Promise<any>(() => {}))
      render(<ChatHeaderClearButton policy={policy} />)
      await user.click(screen.getByRole('button', { name: 'Clear Chat' }))
      expect(screen.queryByRole('status')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^clear$/i }))

      await waitFor(() => {
        expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
      })
      expect(clear).toHaveBeenCalledWith('chat-123')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('shows no Retry or progress when the DELETE fails, and reopens clean', async () => {
      del.mockRejectedValueOnce({ status: 500 })
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      render(<ChatHeaderClearButton policy={policy} />)
      await user.click(screen.getByRole('button', { name: 'Clear Chat' }))
      await user.click(screen.getByRole('button', { name: /^clear$/i }))
      await waitFor(() => {
        expect(screen.queryByText('Clear conversation')).not.toBeInTheDocument()
      })
      await waitFor(() => {
        expect(logged).toHaveBeenCalledWith('Chat history not cleared:', { status: 500 })
      })

      await user.click(screen.getByRole('button', { name: 'Clear Chat' }))

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^clear$/i })).toBeEnabled()
      expect(screen.getByRole('button', { name: /cancel/i })).toBeEnabled()
    })
  })

  describe('for a CodeMinion', () => {
    it('says what Clear does to a CodeMinion chat', async () => {
      render(<ChatHeaderClearButton policy={CODEMINION} />)
      await user.click(screen.getByRole('button'))

      expect(screen.getByText(/history is emptied/i)).toBeInTheDocument()
      expect(screen.getByText(/new agent session/i)).toBeInTheDocument()
      expect(screen.getByText(/sandbox files stay/i)).toBeInTheDocument()
      expect(screen.getByText(/share link stays/i)).toBeInTheDocument()
    })
  })
})
