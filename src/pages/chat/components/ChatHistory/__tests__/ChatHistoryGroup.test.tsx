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
import { describe, expect, it, vi } from 'vitest'

import type { ChatMessage } from '@/types/entity/conversation'

import ChatHistoryGroup from '../ChatHistoryGroup'

vi.mock('../ChatUserMessage/ChatUserMessage', () => ({
  default: ({ message }: { message: ChatMessage }) => (
    <div data-testid="chat-user-message">{message.request}</div>
  ),
}))

vi.mock('../ChatAiMessage/ChatAiMessage', () => ({
  default: ({ message }: { message: ChatMessage }) => (
    <div data-testid="chat-ai-message">{message.response}</div>
  ),
}))

const makeMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage =>
  ({
    role: 'Assistant',
    request: 'Hello',
    response: 'World',
    createdAt: '2026-01-01T10:00:00Z',
    assistant: { id: 'a1', name: 'Assistant' },
    executionId: null,
    ...overrides,
  } as ChatMessage)

describe('ChatHistoryGroup', () => {
  it('renders both user and assistant messages for a regular turn', () => {
    render(<ChatHistoryGroup group={[makeMessage()]} historyIndex={0} />)

    expect(screen.getByTestId('chat-user-message')).toBeInTheDocument()
    expect(screen.getByTestId('chat-ai-message')).toBeInTheDocument()
  })

  it('skips ChatUserMessage when entryKind is assistant_only', () => {
    render(
      <ChatHistoryGroup
        group={[
          makeMessage({ entryKind: 'assistant_only', request: '', response: 'Background done' }),
        ]}
        historyIndex={1}
      />
    )

    expect(screen.queryByTestId('chat-user-message')).not.toBeInTheDocument()
    expect(screen.getByTestId('chat-ai-message')).toHaveTextContent('Background done')
  })
})
