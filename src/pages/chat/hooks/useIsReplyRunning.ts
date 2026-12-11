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
import { conversationConnectionStore } from '@/store/conversationStream'

/**
 * A reply runs in the conversation (another tab's, or one this tab reloaded into) while its events
 * stream is open: Send waits (§11.3). Disconnected, a send that meets a running turn gets the
 * backend's 409 on the error path.
 */
export const useIsReplyRunning = (chatId: string | undefined): boolean => {
  const { byChat } = useSnapshot(conversationStateStore)
  const { connected } = useSnapshot(conversationConnectionStore)
  return !!chatId && byChat[chatId]?.reply === 'running' && !!connected[chatId]
}
