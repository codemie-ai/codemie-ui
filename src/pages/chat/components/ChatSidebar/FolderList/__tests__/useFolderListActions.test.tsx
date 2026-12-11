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

import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'

import { useFolderListActions } from '../useFolderListActions'

vi.mock('@/store/chats', () => ({
  chatsStore: { startNewChat: vi.fn(), chats: [] },
}))

const menuTitles = () => {
  const { result } = renderHook(() => useFolderListActions({}))
  return result.current.getMenuItems('assistant:codeminion-1', 'assistant').map((i) => i.title)
}

describe('useFolderListActions — CodeMinion assistant folder menu', () => {
  beforeEach(() => {
    assistantsStore.chatAssistants = [
      { id: 'codeminion-1', name: 'Minion', type: 'codeminion' },
    ] as typeof assistantsStore.chatAssistants
  })

  afterEach(() => {
    assistantsStore.chatAssistants = []
    appInfoStore.configs = []
  })

  it('has no Edit assistant when the CodeMinions flag is off', () => {
    appInfoStore.configs = []

    expect(menuTitles()).not.toContain('Edit assistant')
  })

  it('has Edit assistant when the CodeMinions flag is on', () => {
    appInfoStore.configs = [
      { id: FEATURE_FLAGS.CODEMINIONS, settings: { enabled: true } },
    ] as typeof appInfoStore.configs

    expect(menuTitles()).toContain('Edit assistant')
  })
})
