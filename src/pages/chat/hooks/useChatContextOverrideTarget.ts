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

import { useEffect, useState } from 'react'
import { useSnapshot } from 'valtio'

import { INDEX_STATUSES } from '@/constants/dataSources'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { dataSourceStore } from '@/store/dataSources'
import { Assistant } from '@/types/entity/assistant'
import toaster from '@/utils/toaster'
import { isMultiAssistantChat, resolveActiveAssistantId } from '../utils/resolveActiveAssistant'
import { useChatContext } from './useChatContext'

export type ChatContextOverrideTarget = {
  /**
   * False when a datasource selection cannot apply to the next message, or when the control
   * should not be shown: a workflow chat, the feature flags off, a second assistant, a tag in the
   * prompt, the assistant not yet loaded, the availability check still pending or failed, or the
   * assistant's project having no completed datasources (ticket AC12).
   */
  isAvailable: boolean
  activeAssistantId: string
  /** `null` until the active assistant has loaded. */
  assistant: Assistant | null
  project?: string
  defaultNames: string[]
}

export type ChatContextOverrideTargetOptions = {
  /**
   * Clear a stored selection when the project turns out to have no datasources, so that a hidden
   * control cannot leave an invisible selection in the requests. Only one caller should set this.
   */
  resetSelectionWhenEmpty?: boolean
}

/** Result of the unfiltered availability check for the assistant's project. */
type DatasourceAvailability = 'pending' | 'available' | 'empty' | 'failed'

/**
 * The assistant the chat's datasource selection applies to, its project and default datasource
 * names, and whether the selection control may be shown. Shared by the configuration panel and
 * the prompt toolbar so both follow the same rules.
 */
export const useChatContextOverrideTarget = (
  options: ChatContextOverrideTargetOptions = {}
): ChatContextOverrideTarget => {
  const { mentionSignal, contextOverride, setContextOverride } = useChatContext()
  const { currentChat } = useSnapshot(chatsStore)
  const { defaultAssistant } = useSnapshot(assistantsStore)
  const [assistant, setAssistant] = useState<Assistant | null>(null)
  const [availability, setAvailability] = useState<DatasourceAvailability>('pending')
  const [isKnowledgeBasesEnabled] = useFeatureFlag(FEATURE_FLAGS.KNOWLEDGE_BASES)
  const [isDatasourcesEnabled] = useFeatureFlag(FEATURE_FLAGS.DATASOURCES)
  const [isCodeIndexingEnabled] = useFeatureFlag(FEATURE_FLAGS.CODE_INDEXING)

  const activeAssistantId = resolveActiveAssistantId({
    mentions: [],
    assistantIds: currentChat?.assistantIds as string[] | undefined,
    defaultAssistantId: defaultAssistant?.id,
  })

  useEffect(() => {
    let cancelled = false
    setAssistant(null)
    if (activeAssistantId) {
      assistantsStore
        .getAssistant(activeAssistantId, true)
        .then((loaded) => !cancelled && setAssistant(loaded))
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [activeAssistantId])

  const isSurfaceEnabled = isKnowledgeBasesEnabled || isDatasourcesEnabled || isCodeIndexingEnabled
  const isWorkflow = !!currentChat?.isWorkflow
  // A second assistant in the chat, or a tag in the prompt, means the override is not sent.
  const isHidden = isMultiAssistantChat(currentChat?.assistantIds) || mentionSignal !== 'none'

  const project = assistant?.project
  const checkEnabled = isSurfaceEnabled && !isWorkflow && assistant !== null

  // Ticket AC12: the check is unfiltered (no query), so the modal's search cannot hide the controls.
  // It asks for one row, which is enough to know whether any completed datasource exists.
  useEffect(() => {
    let cancelled = false
    setAvailability('pending')
    if (checkEnabled) {
      dataSourceStore
        .getDataSourceOptions({ status: INDEX_STATUSES.COMPLETED }, 0, 1)
        .then((items) => {
          if (!cancelled) setAvailability(items.length > 0 ? 'available' : 'empty')
        })
        .catch(() => {
          if (!cancelled) setAvailability('failed')
        })
    }
    return () => {
      cancelled = true
    }
  }, [checkEnabled])

  const hasSelection = !!contextOverride?.length
  const { resetSelectionWhenEmpty = false } = options
  useEffect(() => {
    const shouldReset = resetSelectionWhenEmpty && availability === 'empty' && hasSelection
    if (shouldReset) {
      setContextOverride(null)
      toaster.info('Datasource selection was reset because no datasources are available')
    }
  }, [resetSelectionWhenEmpty, availability, hasSelection, setContextOverride])

  const defaultNames: string[] =
    assistant?.context?.map((item) => item.name) ??
    currentChat?.assistantData?.find((data) => data.id === activeAssistantId)?.context ??
    []

  return {
    // The assistant must be the active one: until its load replaces the previous chat's value,
    // a project from the earlier assistant must not show the control.
    isAvailable:
      isSurfaceEnabled &&
      !isWorkflow &&
      !isHidden &&
      assistant?.id === activeAssistantId &&
      availability === 'available',
    activeAssistantId,
    assistant,
    project,
    defaultNames,
  }
}
