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

/**
 * The last `supports_files` known for each chat: whether its session takes workspace files. Written by
 * the workspace lookups and by the old-runtime lock; never cleared by the workspace store's `reset()`.
 * Imports no chat store, so the workspace store and the lock can use it.
 */
export const workspaceSupportStore = proxy<{ byChat: Record<string, boolean> }>({ byChat: {} })

export const setChatSupportsFiles = (chatId: string, value: boolean) => {
  workspaceSupportStore.byChat[chatId] = value
}

export const clearChatSupportsFiles = (chatId: string) => {
  delete workspaceSupportStore.byChat[chatId]
}

/** Tests only; never called by reset() */
export const resetWorkspaceSupport = () => {
  workspaceSupportStore.byChat = {}
}
