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
import { useSnapshot } from 'valtio'

import { conversationStateStore } from '@/store/conversationState'
import type { Conversation } from '@/types/entity/conversation'
import { stateInfo, type CodeMinionPromptMode } from '@/utils/codeminionChat'

import { useIsReplyRunning } from './useIsReplyRunning'

export interface CodeMinionPrompt {
  /** `continue`: the next message continues the stopped session; `blocked`: it takes none */
  mode: CodeMinionPromptMode
  /** A reply runs and the events stream is open: Send waits. Disconnected, a 409 takes the error path */
  isReplyRunning: boolean
}

/** How the chat's conversation state shapes the prompt; `send` while the chat has no state */
export const useCodeMinionPrompt = (chat: Conversation | null | undefined): CodeMinionPrompt => {
  const { byChat } = useSnapshot(conversationStateStore)
  const isReplyRunning = useIsReplyRunning(chat?.id)
  const state = chat ? byChat[chat.id] : undefined
  return {
    mode: state ? stateInfo(state).promptMode : 'send',
    isReplyRunning,
  }
}
