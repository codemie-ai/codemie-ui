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

import { proxy } from 'valtio'

import { clearChatSupportsFiles, setChatSupportsFiles } from './workspaceSupport'

/**
 * Chats whose session runs an old runtime: no workspace upload or delete until the session is
 * restarted. Set by a refusal; cleared by a successful upload, an accepted send with files, or a
 * `recovered` session. Imports no chat store, so the workspace store can use it.
 */
export const oldRuntimeLockStore = proxy<{ byChat: Record<string, boolean> }>({ byChat: {} })

/** The session refuses files: its chat's support record says so too, so the prompt and the popup agree */
export const setOldRuntimeLock = (chatId: string) => {
  oldRuntimeLockStore.byChat[chatId] = true
  setChatSupportsFiles(chatId, false)
}

export const clearOldRuntimeLock = (chatId: string) => {
  // No lock, no record of its own to drop: a lookup's answer stays
  if (!oldRuntimeLockStore.byChat[chatId]) return
  delete oldRuntimeLockStore.byChat[chatId]
  // The record the lock wrote is stale now: the next lookup decides again
  clearChatSupportsFiles(chatId)
}

export const isOldRuntimeLocked = (chatId: string | null | undefined): boolean =>
  !!chatId && !!oldRuntimeLockStore.byChat[chatId]
