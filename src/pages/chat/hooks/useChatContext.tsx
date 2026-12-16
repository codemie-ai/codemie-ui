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

import { createContext, useContext } from 'react'

import { UseChatConfigReturn } from './useChatConfiguration'

export type ChatContextValue =
  | (UseChatConfigReturn & {
      isSharedPage: boolean
      canAttachFiles: boolean
      /** Whether the chat's conversation takes workspace files; the same value decides the attach button and its features */
      supportsFiles?: boolean
    })
  | null

export const ChatContext = createContext<ChatContextValue>(null)

export const useChatContext = () => {
  const context = useContext(ChatContext)
  if (!context) {
    throw new Error('ChatContext must be used within a ChatContext')
  }
  return context
}
