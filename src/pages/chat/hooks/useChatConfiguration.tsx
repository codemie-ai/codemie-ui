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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { userStore } from '@/store/user'
import { DynamicToolsConfig } from '@/types/chatGeneration'
import { Assistant } from '@/types/entity/assistant'
import { resolveHideToolOutputs } from '@/utils/chatHelpers'
import {
  ContextOverrideItem,
  chatSkillsKey,
  chatToolsConfigKey,
  DEFAULT_TOOLS_CONFIG,
  loadChatContextOverride,
  loadChatHideToolOutputs,
  saveChatContextOverride,
  saveChatHideToolOutputs,
  saveChatSkills,
  saveChatTools,
} from '@/utils/chatStorageUtils'
import storage from '@/utils/storage'
import toaster from '@/utils/toaster'

import { SkillOption } from '../components/ChatConfiguration/ChatConfigSkillsSelector'
import { isMultiAssistantChat } from '../utils/resolveActiveAssistant'

export { saveChatSkills, saveChatTools }

/** Which assistant the prompt is addressed to: none tagged, a different one, or several. */
export type MentionSignal = 'none' | 'other' | 'multiple'

const loadChatTools = (userId: string, chatId: string): DynamicToolsConfig => {
  return storage.getObject<DynamicToolsConfig>(
    userId,
    chatToolsConfigKey(chatId),
    DEFAULT_TOOLS_CONFIG
  )
}

const isValidSkillOption = (value: unknown): value is SkillOption =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { value?: unknown }).value === 'string' &&
  (value as { value: string }).value.length > 0

const loadChatSkills = (userId: string, chatId: string): SkillOption[] => {
  return storage.get<SkillOption>(userId, chatSkillsKey(chatId)).filter(isValidSkillOption)
}

export type UseChatConfigReturn = {
  selectedAssistant: Assistant | null
  isLoading: boolean
  isConfigVisible: boolean
  isConfigFormVisible: boolean

  // Skills state (selected skills are shared across components)
  selectedSkills: SkillOption[]
  setSelectedSkills: (skills: SkillOption[]) => void

  // Datasource selection (null = the assistant's own datasources)
  contextOverride: ContextOverrideItem[] | null
  setContextOverride: (items: ContextOverrideItem[] | null) => void
  mentionSignal: MentionSignal
  setMentionSignal: (signal: MentionSignal) => void

  // Dynamic tools state (Web Search, Code Interpreter)
  dynamicToolsConfig: DynamicToolsConfig
  setDynamicToolsConfig: (config: DynamicToolsConfig) => void

  // Hide tool outputs toggle
  hideToolOutputs: boolean
  setHideToolOutputs: (value: boolean) => void

  closeConfig: () => void
  toggleConfigVisibility: () => void
  attemptToggleConfigVisibility: () => void

  openConfigForm: (assistantId: string) => void
  closeConfigForm: () => void
}

export const useChatConfiguration = (): UseChatConfigReturn => {
  const { currentChat } = useSnapshot(chatsStore)

  const [isConfigVisible, setIsConfigVisible] = useState(false)
  const [isConfigFormVisible, setIsConfigFormVisible] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [selectedAssistant, setSelectedAssistant] = useState<Assistant | null>(null)

  const [selectedSkills, setSelectedSkills] = useState<SkillOption[]>([])

  const [contextOverride, setContextOverride] = useState<ContextOverrideItem[] | null>(null)
  const [mentionSignal, setMentionSignal] = useState<MentionSignal>('none')
  const mentionSignalRef = useRef<MentionSignal>('none')
  const contextOverrideRef = useRef<ContextOverrideItem[] | null>(null)
  useEffect(() => {
    contextOverrideRef.current = contextOverride
  }, [contextOverride])

  // Dynamic tools state - Web Search and Code Interpreter
  const [dynamicToolsConfig, setDynamicToolsConfig] =
    useState<DynamicToolsConfig>(DEFAULT_TOOLS_CONFIG)

  const [hideToolOutputs, setHideToolOutputs] = useState<boolean>(false)

  const handleSetDynamicToolsConfig = useCallback(
    (config: DynamicToolsConfig) => {
      setDynamicToolsConfig(config)
      const chatId = currentChat?.id
      const userId = userStore.user?.userId
      if (chatId && userId) {
        saveChatTools(userId, chatId, config)
      }
    },
    [currentChat?.id]
  )

  const handleSetHideToolOutputs = useCallback(
    (value: boolean) => {
      setHideToolOutputs(value)
      const chatId = currentChat?.id
      const userId = userStore.user?.userId
      if (chatId && userId) {
        saveChatHideToolOutputs(userId, chatId, value)
      }
    },
    [currentChat?.id]
  )

  const handleSetSelectedSkills = useCallback(
    (skills: SkillOption[]) => {
      setSelectedSkills(skills)
      const chatId = currentChat?.id
      const userId = userStore.user?.userId
      if (chatId !== undefined && userId) {
        saveChatSkills(userId, chatId, skills)
      }
    },
    [currentChat?.id]
  )

  const handleSetContextOverride = useCallback(
    (items: ContextOverrideItem[] | null) => {
      const next = items?.length ? items : null
      setContextOverride(next)
      const chatId = currentChat?.id
      const userId = userStore.user?.userId
      if (chatId !== undefined && userId) {
        saveChatContextOverride(chatId, userId, next)
      }
    },
    [currentChat?.id]
  )

  // Tagging another assistant (one or several) resets the datasource selection, so the next message
  // uses that assistant's own datasources. The user is told when a selection was cleared.
  const handleSetMentionSignal = useCallback(
    (signal: MentionSignal) => {
      if (signal === mentionSignalRef.current) return
      mentionSignalRef.current = signal
      setMentionSignal(signal)
      if (signal !== 'none' && contextOverrideRef.current) {
        handleSetContextOverride(null)
        toaster.info('Datasource selection was reset because another assistant is tagged')
      }
    },
    [handleSetContextOverride]
  )

  // A chat with a second assistant answers from each assistant's own datasources, so any selection
  // (including one restored from storage) is dropped.
  const isMultiAssistant = isMultiAssistantChat(currentChat?.assistantIds)
  useEffect(() => {
    if (isMultiAssistant && contextOverride) handleSetContextOverride(null)
  }, [isMultiAssistant, contextOverride, handleSetContextOverride])

  const fetchAssistant = async (assistantId: string) => {
    setIsLoading(true)
    try {
      setSelectedAssistant(await assistantsStore.getAssistant(assistantId))
    } catch (error) {
      console.error('Error fetching assistant: ', error)
    } finally {
      setIsLoading(false)
    }
  }

  const closeConfigForm = useCallback(() => {
    setIsConfigFormVisible(false)
    setSelectedAssistant(null)
  }, [])

  const openConfigForm = useCallback((assistantId: string) => {
    setIsConfigVisible(true)
    setIsConfigFormVisible(true)
    setIsLoading(true)
    fetchAssistant(assistantId)
  }, [])

  const closeConfig = useCallback(() => {
    setIsConfigVisible(false)
    closeConfigForm()
  }, [closeConfigForm])

  const toggleConfigVisibility = useCallback(() => {
    setIsConfigVisible((prev) => {
      if (prev) {
        setIsConfigFormVisible(false)
        setSelectedAssistant(null)
      }
      return !prev
    })
  }, [])

  const attemptToggleConfigVisibility = useCallback(() => {
    toggleConfigVisibility()
  }, [toggleConfigVisibility])

  useEffect(() => {
    // Close config sidebar immediately when switching to a workflow chat
    if (currentChat?.isWorkflow) {
      if (isConfigVisible || isConfigFormVisible) {
        setIsConfigVisible(false)
        setIsConfigFormVisible(false)
        setSelectedAssistant(null)
        setIsLoading(false)
      }
    } else if (isConfigFormVisible) {
      closeConfigForm()
    }

    const chatId = currentChat?.id
    const userId = userStore.user?.userId

    mentionSignalRef.current = 'none'
    setMentionSignal('none')

    if (chatId && userId) {
      const pendingSkills = loadChatSkills(userId, '')
      if (pendingSkills.length) {
        saveChatSkills(userId, chatId, pendingSkills)
        storage.remove(userId, chatSkillsKey(''))
      }
      if (currentChat?.history.length) {
        setDynamicToolsConfig(loadChatTools(userId, chatId))
        setSelectedSkills(loadChatSkills(userId, chatId))
      }
      setContextOverride(loadChatContextOverride(chatId, userId))
      setHideToolOutputs(loadChatHideToolOutputs(userId, chatId))
    } else {
      setDynamicToolsConfig(DEFAULT_TOOLS_CONFIG)
      setSelectedSkills([])
      setContextOverride(null)
      setHideToolOutputs(false)
    }
  }, [currentChat?.id, currentChat?.isWorkflow, closeConfigForm])

  // The stored client value is ignored while the active assistant hides tool outputs.
  const effectiveHideToolOutputs = resolveHideToolOutputs(hideToolOutputs, currentChat)

  return useMemo(
    () => ({
      selectedAssistant,
      isLoading,
      isConfigVisible,
      isConfigFormVisible,
      // Skills state
      selectedSkills,
      setSelectedSkills: handleSetSelectedSkills,
      contextOverride,
      setContextOverride: handleSetContextOverride,
      mentionSignal,
      setMentionSignal: handleSetMentionSignal,
      // Dynamic tools state
      dynamicToolsConfig,
      setDynamicToolsConfig: handleSetDynamicToolsConfig,
      // Hide tool outputs toggle
      hideToolOutputs: effectiveHideToolOutputs,
      setHideToolOutputs: handleSetHideToolOutputs,
      closeConfig,
      toggleConfigVisibility,
      attemptToggleConfigVisibility,
      openConfigForm,
      closeConfigForm,
    }),
    [
      isLoading,
      isConfigVisible,
      isConfigFormVisible,
      selectedAssistant?.id,
      selectedSkills,
      contextOverride,
      mentionSignal,
      handleSetContextOverride,
      handleSetMentionSignal,
      dynamicToolsConfig,
      handleSetSelectedSkills,
      handleSetDynamicToolsConfig,
      effectiveHideToolOutputs,
      handleSetHideToolOutputs,
      closeConfig,
      toggleConfigVisibility,
      attemptToggleConfigVisibility,
      openConfigForm,
      closeConfigForm,
    ]
  )
}
