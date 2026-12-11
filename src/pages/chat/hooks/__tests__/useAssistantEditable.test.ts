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
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { assistantsStore } from '@/store/assistants'

import { useAssistantEditLookup } from '../useAssistantEditable'

const { flag } = vi.hoisted(() => ({ flag: { on: false } }))

vi.mock('../useAssistantFeatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../useAssistantFeatures')>()),
  useCodeMinionsEnabled: () => flag.on,
}))

describe('useAssistantEditLookup', () => {
  beforeEach(() => {
    flag.on = false
    assistantsStore.assistants = []
    assistantsStore.recentAssistants = []
    assistantsStore.pinnedAssistants = []
    assistantsStore.chatAssistants = []
  })

  it('uses the typed entry when an earlier match is typeless (pinned favorite)', () => {
    assistantsStore.pinnedAssistants = [{ id: 'cm-1' }] as any
    assistantsStore.chatAssistants = [{ id: 'cm-1', type: 'codeminion' }] as any

    const { result } = renderHook(() => useAssistantEditLookup())

    expect(result.current('cm-1')).toBe(false)
  })

  it('allows editing the CodeMinion when the flag is on', () => {
    flag.on = true
    assistantsStore.chatAssistants = [{ id: 'cm-1', type: 'codeminion' }] as any

    const { result } = renderHook(() => useAssistantEditLookup())

    expect(result.current('cm-1')).toBe(true)
  })
})
