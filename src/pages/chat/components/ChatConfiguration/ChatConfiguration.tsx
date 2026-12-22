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

import { FC, useEffect, useRef } from 'react'
import { useSnapshot } from 'valtio'

import CrossSvg from '@/assets/icons/cross.svg?react'
import { useFocusOnVisible } from '@/hooks/useFocusOnVisible'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { codeMinionKind, modelPresentation } from '@/pages/chat/hooks/chatKindPolicy'
import {
  useAssistantFeatures,
  useCodeMinionsEnabled,
} from '@/pages/chat/hooks/useAssistantFeatures'
import { useChatContext } from '@/pages/chat/hooks/useChatContext'
import { chatsStore } from '@/store/chats'

import ChatConfigAssistantForm from './ChatConfigAssistants/ChatConfigAssistantForm'
import ChatConfigAssistants from './ChatConfigAssistants/ChatConfigAssistants'
import ChatConfigContextSelector from './ChatConfigContextSelector'
import ChatConfigHideToolOutputs from './ChatConfigHideToolOutputs'
import ChatConfigImageGeneration from './ChatConfigImageGeneration'
import ChatConfigLlmSelector from './ChatConfigLlmSelector'
import ChatConfigSkillsSelector from './ChatConfigSkillsSelector'

interface ChatConfigurationProps {
  showNewIntegrationPopup: (project: string, credentialType: string) => void
}

const ChatConfiguration: FC<ChatConfigurationProps> = ({ showNewIntegrationPopup }) => {
  const { isConfigVisible, isConfigFormVisible, closeConfig } = useChatContext()
  const { currentChat } = useSnapshot(chatsStore)
  const isMobileLayout = useIsMobileLayout()
  const assistantFeatures = useAssistantFeatures(currentChat?.assistantData ?? [])
  const presentation = modelPresentation(currentChat?.assistantData, useCodeMinionsEnabled())
  // The switch governs the tools assistants only: CodeMinions never take part in its AND rule
  const chatAssistants = currentChat?.assistantData ?? []
  const toolsAssistants = chatAssistants.filter((assistant) => !codeMinionKind([assistant]).any)
  const toolsFeatures = useAssistantFeatures(toolsAssistants)
  const hasCodeMinion = toolsAssistants.length < chatAssistants.length
  const showHideToolOutputs = toolsFeatures.tools && (!hasCodeMinion || toolsAssistants.length > 0)
  // Only the active assistant (first in assistantIds) decides whether tool outputs are hidden.
  const activeAssistantId = currentChat?.assistantIds?.[0]
  const isToolOutputHidden = !!(currentChat?.assistantData ?? []).find(
    (assistant) => assistant.id === activeAssistantId
  )?.hideToolOutputs

  const sidebarRef = useRef<HTMLElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  useFocusOnVisible(sidebarRef, isConfigVisible)

  useEffect(() => {
    if (isConfigVisible) {
      prevFocusRef.current = document.activeElement as HTMLElement
    } else {
      prevFocusRef.current?.focus()
    }
  }, [isConfigVisible])

  return (
    <aside
      ref={sidebarRef}
      tabIndex={-1}
      id="chat-configuration-panel"
      data-testid="chat-configuration-panel"
      className="flex flex-col h-full overflow-x-hidden bg-surface-base-sidebar shadow-surface-base-sidebar border-l border-border-specific-panel-outline"
    >
      {isConfigVisible && (
        <div className="flex flex-col w-full pl-2 pr-2 h-full">
          {/* On mobile the panel covers the chat header that toggles it on desktop. */}
          {isMobileLayout && (
            <button
              type="button"
              aria-label="Close configuration"
              className="self-end flex items-center justify-center h-8 w-8 mt-2 mr-2 rounded-lg text-text-primary hover:bg-surface-specific-secondary-button-hover"
              onClick={closeConfig}
            >
              <CrossSvg aria-hidden="true" />
            </button>
          )}
          {isConfigFormVisible ? (
            <ChatConfigAssistantForm showNewIntegrationPopup={showNewIntegrationPopup} />
          ) : (
            <div className="py-7 px-4 overflow-y-auto">
              {(assistantFeatures.modelSelector ||
                assistantFeatures.skills ||
                assistantFeatures.imageGeneration ||
                showHideToolOutputs) && (
                <>
                  <h3 className="font-semibold mb-3">General</h3>
                  {assistantFeatures.modelSelector && (
                    <ChatConfigLlmSelector presentation={presentation} />
                  )}
                  {assistantFeatures.skills && <ChatConfigSkillsSelector />}
                  <ChatConfigContextSelector />
                  {assistantFeatures.imageGeneration && <ChatConfigImageGeneration />}
                  {showHideToolOutputs && !isToolOutputHidden && <ChatConfigHideToolOutputs />}
                </>
              )}
              <ChatConfigAssistants />
            </div>
          )}
        </div>
      )}
    </aside>
  )
}

export default ChatConfiguration
