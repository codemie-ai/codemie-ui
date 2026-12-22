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
import { describe, expect, it } from 'vitest'

import Thought from '@/components/Thought/Thought'
import { createThoughtView } from '@/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView'
import { applyCodeMinionView } from '@/pages/chat/components/ChatHistory/ChatAiMessage/thoughtView.codeminion'
import { transformChatBEtoFE } from '@/utils/chatHelpers'

describe('a setup top with no children from a stored history read', () => {
  it('stays in the turn and renders its header', () => {
    const chat = transformChatBEtoFE({
      id: 'c',
      conversation_name: 'n',
      history: [
        { historyIndex: 0, message: 'hi', date: '2026-01-01', role: 'User' },
        {
          historyIndex: 0,
          message: 'ok',
          date: '2026-01-01',
          role: 'Assistant',
          assistantId: 'a',
          thoughts: [
            {
              id: 'setup',
              author_name: 'Setup',
              author_type: 'System',
              message: '',
              in_progress: false,
              error: false,
              children: [],
            },
          ],
        },
      ],
    } as never)
    expect(chat.history[0][0].thoughts?.map((t) => t.id)).toEqual(['setup'])
    const thought = chat.history[0][0].thoughts![0]
    const view = createThoughtView({
      message: chat.history[0][0],
      hideToolOutputs: false,
      canShowDecision: false,
      choices: {},
      stepView: applyCodeMinionView,
    } as never)
    render(<Thought thought={thought} getView={view} />)
    expect(screen.getByText('Setup')).toBeInTheDocument()
  })
})
