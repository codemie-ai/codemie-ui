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

import { describe, it, expect, vi, beforeEach } from 'vitest'

import storage from '@/utils/storage'

import {
  chatHideToolOutputsKey,
  chatContextOverrideKey,
  chatSkillsKey,
  loadChatContextOverride,
  loadChatHideToolOutputs,
  removeChatStorage,
  saveChatContextOverride,
  saveChatHideToolOutputs,
  saveChatSkills,
  sweepOrphanedChatKeys,
} from '../chatStorageUtils'

const USER = 'user-1'
const OTHER = 'user-2'

beforeEach(() => localStorage.clear())

describe('sweepOrphanedChatKeys', () => {
  describe('empty-value sweep (no validChatIds)', () => {
    it('removes chat-skills key whose value is []', () => {
      localStorage.setItem(`${USER}_chat-skills-chat-1`, '[]')
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_chat-skills-chat-1`)).toBeNull()
    })

    it('keeps chat-skills key whose value is non-empty', () => {
      localStorage.setItem(`${USER}_chat-skills-chat-1`, '[{"value":"skill-a"}]')
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_chat-skills-chat-1`)).not.toBeNull()
    })

    it('removes chat-tools-config key whose both properties are null', () => {
      localStorage.setItem(
        `${USER}_chat-tools-config-chat-1`,
        '{"enableWebSearch":null,"enableCodeInterpreter":null}'
      )
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_chat-tools-config-chat-1`)).toBeNull()
    })

    it('keeps chat-tools-config key when enableWebSearch is non-null', () => {
      localStorage.setItem(
        `${USER}_chat-tools-config-chat-1`,
        '{"enableWebSearch":true,"enableCodeInterpreter":null}'
      )
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_chat-tools-config-chat-1`)).not.toBeNull()
    })

    it('keeps chat-tools-config key when enableCodeInterpreter is non-null', () => {
      localStorage.setItem(
        `${USER}_chat-tools-config-chat-1`,
        '{"enableWebSearch":null,"enableCodeInterpreter":true}'
      )
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_chat-tools-config-chat-1`)).not.toBeNull()
    })

    it('removes empty chat keys belonging to a different user', () => {
      localStorage.setItem(`${OTHER}_chat-skills-chat-1`, '[]')
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${OTHER}_chat-skills-chat-1`)).toBeNull()
    })

    it('removes default tools config belonging to a different user', () => {
      localStorage.setItem(
        `${OTHER}_chat-tools-config-chat-1`,
        '{"enableWebSearch":null,"enableCodeInterpreter":null}'
      )
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${OTHER}_chat-tools-config-chat-1`)).toBeNull()
    })

    it('does not touch unrelated keys for the same user', () => {
      localStorage.setItem(`${USER}_recent_chats`, '["chat-1"]')
      sweepOrphanedChatKeys(USER)
      expect(localStorage.getItem(`${USER}_recent_chats`)).not.toBeNull()
    })
  })

  describe('existence sweep (with validChatIds)', () => {
    it('removes chat-skills key whose chatId is not in validChatIds', () => {
      localStorage.setItem(`${USER}_chat-skills-old-chat`, '[{"value":"skill-a"}]')
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-skills-old-chat`)).toBeNull()
    })

    it('keeps chat-skills key whose chatId is in validChatIds', () => {
      localStorage.setItem(`${USER}_chat-skills-current-chat`, '[{"value":"skill-a"}]')
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-skills-current-chat`)).not.toBeNull()
    })

    it('removes empty-value key even when chatId is in validChatIds', () => {
      localStorage.setItem(`${USER}_chat-skills-current-chat`, '[]')
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-skills-current-chat`)).toBeNull()
    })

    it('removes chat-tools-config key for unknown chatId', () => {
      localStorage.setItem(
        `${USER}_chat-tools-config-old-chat`,
        '{"enableWebSearch":true,"enableCodeInterpreter":null}'
      )
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-tools-config-old-chat`)).toBeNull()
    })

    it('keeps the "" sentinel chat-skills key even when validChatIds is populated and excludes it', () => {
      localStorage.setItem(`${USER}_chat-skills-`, '[{"value":"skill-a"}]')
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-skills-`)).not.toBeNull()
    })

    it('still removes the "" sentinel chat-skills key when its content is empty (empty-value sweep)', () => {
      localStorage.setItem(`${USER}_chat-skills-`, '[]')
      sweepOrphanedChatKeys(USER, ['current-chat'])
      expect(localStorage.getItem(`${USER}_chat-skills-`)).toBeNull()
    })
  })
})

describe('saveChatSkills', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('removes the stored entry when skills is cleared to []', () => {
    saveChatSkills(USER, 'chat-1', [])
    expect(storage.remove).toHaveBeenCalledWith(USER, chatSkillsKey('chat-1'))
    expect(storage.put).not.toHaveBeenCalled()
  })

  it('stores skills when non-empty', () => {
    saveChatSkills(USER, 'chat-1', [{ value: 'skill-a' }])
    expect(storage.put).toHaveBeenCalledWith(USER, chatSkillsKey('chat-1'), [{ value: 'skill-a' }])
  })
})

describe('chatHideToolOutputsKey', () => {
  it('returns the expected key for a chat id', () => {
    expect(chatHideToolOutputsKey('chat-abc')).toBe('chat-hide-tool-outputs-chat-abc')
  })
})

describe('saveChatHideToolOutputs', () => {
  it('stores true in localStorage under the user-scoped key', () => {
    saveChatHideToolOutputs(USER, 'chat-1', true)
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-chat-1`)).toBe('true')
  })

  it('does not write a key when value is false and no prior entry exists', () => {
    saveChatHideToolOutputs(USER, 'chat-1', false)
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-chat-1`)).toBeNull()
  })

  it('removes the key when value is false and a prior true entry exists (round-trip)', () => {
    saveChatHideToolOutputs(USER, 'chat-1', true)
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-chat-1`)).toBe('true')
    saveChatHideToolOutputs(USER, 'chat-1', false)
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-chat-1`)).toBeNull()
  })
})

describe('loadChatHideToolOutputs', () => {
  it('returns false when no value is stored', () => {
    expect(loadChatHideToolOutputs(USER, 'chat-1')).toBe(false)
  })

  it('returns true when true is stored', () => {
    localStorage.setItem(`${USER}_chat-hide-tool-outputs-chat-1`, 'true')
    expect(loadChatHideToolOutputs(USER, 'chat-1')).toBe(true)
  })

  it('returns false when false is stored', () => {
    localStorage.setItem(`${USER}_chat-hide-tool-outputs-chat-1`, 'false')
    expect(loadChatHideToolOutputs(USER, 'chat-1')).toBe(false)
  })
})

describe('sweepOrphanedChatKeys — hide-tool-outputs existence sweep', () => {
  it('removes hide-tool-outputs key for unknown chatId', () => {
    localStorage.setItem(`${USER}_chat-hide-tool-outputs-stale`, 'true')
    sweepOrphanedChatKeys(USER, ['chat-known'])
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-stale`)).toBeNull()
  })

  it('keeps hide-tool-outputs key for a valid chatId', () => {
    localStorage.setItem(`${USER}_chat-hide-tool-outputs-chat-1`, 'true')
    sweepOrphanedChatKeys(USER, ['chat-1'])
    expect(localStorage.getItem(`${USER}_chat-hide-tool-outputs-chat-1`)).not.toBeNull()
  })
})

describe('chat context override storage', () => {
  const item = { id: 'ds-1', name: 'DS 1', context_type: 'knowledge_base' }

  it('builds the expected key', () => {
    expect(chatContextOverrideKey('c1')).toBe('chat-context-override-c1')
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(storage.getObject).mockImplementation(((
      userId: string,
      key: string,
      fallback: unknown
    ) => {
      const raw = localStorage.getItem(`${userId}_${key}`)
      return raw ? JSON.parse(raw) : fallback
    }) as typeof storage.getObject)
  })

  it('stores a selection under the user-scoped key and loads it back', () => {
    saveChatContextOverride('c1', USER, [item])
    expect(storage.put).toHaveBeenCalledWith(USER, chatContextOverrideKey('c1'), [item])
    localStorage.setItem(`${USER}_chat-context-override-c1`, JSON.stringify([item]))
    expect(loadChatContextOverride('c1', USER)).toEqual([item])
  })

  it('removes the key when saving null or []', () => {
    saveChatContextOverride('c1', USER, [])
    saveChatContextOverride('c1', USER, null)
    expect(storage.remove).toHaveBeenCalledTimes(2)
    expect(storage.remove).toHaveBeenCalledWith(USER, chatContextOverrideKey('c1'))
    expect(storage.put).not.toHaveBeenCalled()
  })

  it('returns null for missing, malformed JSON or wrong shape', () => {
    expect(loadChatContextOverride('c1', USER)).toBeNull()
    localStorage.setItem(`${USER}_chat-context-override-c1`, '{not json')
    expect(loadChatContextOverride('c1', USER)).toBeNull()
    localStorage.setItem(`${USER}_chat-context-override-c1`, '{"id":"x"}')
    expect(loadChatContextOverride('c1', USER)).toBeNull()
  })

  it('drops malformed entries and returns null when none are valid', () => {
    localStorage.setItem(
      `${USER}_chat-context-override-c1`,
      JSON.stringify([item, { id: 1 }, null, 'x'])
    )
    expect(loadChatContextOverride('c1', USER)).toEqual([item])
    localStorage.setItem(`${USER}_chat-context-override-c1`, JSON.stringify([{ id: 1 }]))
    expect(loadChatContextOverride('c1', USER)).toBeNull()
  })

  it('is removed by removeChatStorage', () => {
    removeChatStorage(USER, 'c1')
    expect(storage.remove).toHaveBeenCalledWith(USER, chatContextOverrideKey('c1'))
  })

  it('is removed by the orphan sweep for unknown chats and kept for valid ones', () => {
    localStorage.setItem(`${USER}_chat-context-override-gone`, JSON.stringify([item]))
    localStorage.setItem(`${USER}_chat-context-override-kept`, JSON.stringify([item]))
    sweepOrphanedChatKeys(USER, ['kept'])
    expect(localStorage.getItem(`${USER}_chat-context-override-gone`)).toBeNull()
    expect(localStorage.getItem(`${USER}_chat-context-override-kept`)).not.toBeNull()
  })

  it('keeps the "" sentinel key through the existence sweep', () => {
    localStorage.setItem(`${USER}_chat-context-override-`, JSON.stringify([item]))
    sweepOrphanedChatKeys(USER, ['kept'])
    expect(localStorage.getItem(`${USER}_chat-context-override-`)).not.toBeNull()
  })

  it('removes an empty-array value in the empty-value sweep', () => {
    localStorage.setItem(`${USER}_chat-context-override-c1`, '[]')
    sweepOrphanedChatKeys(USER)
    expect(localStorage.getItem(`${USER}_chat-context-override-c1`)).toBeNull()
  })

  it('removeChatStorage also removes the hide-tool-outputs key', () => {
    removeChatStorage(USER, 'c1')
    expect(storage.remove).toHaveBeenCalledWith(USER, chatHideToolOutputsKey('c1'))
  })
})
