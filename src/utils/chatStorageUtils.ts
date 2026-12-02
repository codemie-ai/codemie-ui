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

import { DynamicToolsConfig } from '@/types/chatGeneration'
import storage from '@/utils/storage'
import toaster from '@/utils/toaster'

const CHAT_SKILLS_KEY = 'chat-skills'
const CHAT_TOOLS_CONFIG_KEY = 'chat-tools-config'
const CHAT_HIDE_TOOL_OUTPUTS_KEY = 'chat-hide-tool-outputs'
const CHAT_CONTEXT_OVERRIDE_KEY = 'chat-context-override'

export const chatSkillsKey = (chatId: string): string => `${CHAT_SKILLS_KEY}-${chatId}`
export const chatToolsConfigKey = (chatId: string): string => `${CHAT_TOOLS_CONFIG_KEY}-${chatId}`
export const chatHideToolOutputsKey = (chatId: string): string =>
  `${CHAT_HIDE_TOOL_OUTPUTS_KEY}-${chatId}`

export const chatContextOverrideKey = (chatId: string): string =>
  `${CHAT_CONTEXT_OVERRIDE_KEY}-${chatId}`

// Every per-chat localStorage key; removal and orphan sweeps iterate this list.
const CHAT_KEY_BUILDERS: Array<(chatId: string) => string> = [
  chatSkillsKey,
  chatToolsConfigKey,
  chatHideToolOutputsKey,
  chatContextOverrideKey,
]

export type ContextOverrideItem = { id: string; name: string; context_type: string }

const isContextOverrideItem = (value: unknown): value is ContextOverrideItem => {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' && typeof v.name === 'string' && typeof v.context_type === 'string'
  )
}

export const saveChatContextOverride = (
  chatId: string,
  userId: string,
  items: ContextOverrideItem[] | null
): void => {
  if (!items || items.length === 0) {
    storage.remove(userId, chatContextOverrideKey(chatId))
    return
  }
  try {
    storage.put(userId, chatContextOverrideKey(chatId), items)
  } catch {
    toaster.error('Failed to save chat datasource selection')
  }
}

export const loadChatContextOverride = (
  chatId: string,
  userId: string
): ContextOverrideItem[] | null => {
  try {
    const parsed: unknown = storage.getObject<unknown>(userId, chatContextOverrideKey(chatId), null)
    if (!Array.isArray(parsed)) return null
    const valid = parsed.filter(isContextOverrideItem)
    return valid.length > 0 ? valid : null
  } catch {
    return null
  }
}

export const DEFAULT_TOOLS_CONFIG: DynamicToolsConfig = {
  enableWebSearch: null,
  enableCodeInterpreter: null,
}

const isDefaultToolsConfig = (value: unknown): boolean => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const cfg = value as Record<string, unknown>
  return cfg.enableWebSearch === null && cfg.enableCodeInterpreter === null
}

export const saveChatTools = (userId: string, chatId: string, config: DynamicToolsConfig): void => {
  if (isDefaultToolsConfig(config)) return
  try {
    storage.put(userId, chatToolsConfigKey(chatId), config)
  } catch {
    toaster.error('Failed to save chat tools configuration')
  }
}

export const saveChatSkills = (userId: string, chatId: string, skills: unknown[]): void => {
  if (skills.length === 0) {
    storage.remove(userId, chatSkillsKey(chatId))
    return
  }
  try {
    storage.put(userId, chatSkillsKey(chatId), skills)
  } catch {
    toaster.error('Failed to save chat skills')
  }
}

export const saveChatHideToolOutputs = (userId: string, chatId: string, value: boolean): void => {
  if (!value) {
    localStorage.removeItem(`${userId}_${chatHideToolOutputsKey(chatId)}`)
    return
  }
  try {
    localStorage.setItem(`${userId}_${chatHideToolOutputsKey(chatId)}`, JSON.stringify(value))
  } catch {
    toaster.error('Failed to save chat tool outputs setting')
  }
}

export const loadChatHideToolOutputs = (userId: string, chatId: string): boolean => {
  const raw = localStorage.getItem(`${userId}_${chatHideToolOutputsKey(chatId)}`)
  if (!raw) return false
  try {
    return JSON.parse(raw) as boolean
  } catch {
    return false
  }
}

export const removeChatStorage = (userId: string | undefined, chatId: string): void => {
  if (!userId) return
  CHAT_KEY_BUILDERS.forEach((build) => storage.remove(userId, build(chatId)))
}

const isEmptyChatValue = (key: string): boolean => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return true
    const parsed: unknown = JSON.parse(raw)
    return (Array.isArray(parsed) && parsed.length === 0) || isDefaultToolsConfig(parsed)
  } catch (e) {
    console.warn('chatStorageUtils: could not parse localStorage entry', key, e)
    return false
  }
}

export const sweepOrphanedChatKeys = (userId: string, validChatIds?: string[]): void => {
  const userPrefixes = CHAT_KEY_BUILDERS.map((build) => `${userId}_${build('')}`)
  const anyUserPrefixes = CHAT_KEY_BUILDERS.map((build) => `_${build('')}`)

  const allKeys: string[] = []
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i)
    if (k) allKeys.push(k)
  }

  allKeys.forEach((key) => {
    // Existence sweep: current user's keys only, when validChatIds is provided
    if (validChatIds !== undefined) {
      const prefix = userPrefixes.find((p) => key.startsWith(p))
      if (prefix !== undefined) {
        const chatId = key.slice(prefix.length)
        if (chatId !== '' && !validChatIds.includes(chatId)) {
          localStorage.removeItem(key)
          return
        }
      }
    }

    // Empty-value sweep: all users' chat keys (including other users)
    const isChatKey = anyUserPrefixes.some((p) => key.includes(p))
    if (isChatKey && isEmptyChatValue(key)) localStorage.removeItem(key)
  })
}
