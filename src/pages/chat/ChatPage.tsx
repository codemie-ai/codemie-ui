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

import { FC, useCallback, useEffect, useMemo, useState } from 'react'
import { Group, Panel } from 'react-resizable-panels'
import { useSnapshot } from 'valtio'

import PageLayout from '@/components/Layouts/Layout'
import ResizableSeparator from '@/components/ResizableSeparator/ResizableSeparator'
import { AssistantType } from '@/constants'
import { MOBILE_OVERLAY_CLASS_NAME } from '@/constants/mobileLayout'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useNewIntegrationPopup } from '@/hooks/useNewIntegrationPopup'
import { useVueRouter } from '@/hooks/useVueRouter'
import NewIntegrationPopup from '@/pages/integrations/components/NewIntegrationPopup'
import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { conversationEventsStore } from '@/store/conversationEvents'
import { workspaceSupportStore } from '@/store/workspaceSupport'
import { minionAssistantSupportsFiles } from '@/utils/minionAssistantSupportsFiles'
import { cn } from '@/utils/utils'

import ChatConfigResizableSeparator from './components/ChatConfiguration/ChatConfigResizableSeparator'
import ChatConfiguration from './components/ChatConfiguration/ChatConfiguration'
import {
  CHAT_AREA_MIN_WIDTH,
  CHAT_CONFIG_MAX_WIDTH,
  CHAT_CONFIG_MIN_WIDTH,
} from './components/ChatConfiguration/chatConfigWidth'
import { useChatConfigResize } from './components/ChatConfiguration/useChatConfigResize'
import ChatDisclaimer from './components/ChatDisclaimer'
import ChatHeader from './components/ChatHeader/ChatHeader'
import ChatHistory from './components/ChatHistory/ChatHistory'
import ChatPremiumModelTipSlot from './components/ChatPrompt/ChatPremiumModelTipSlot'
import ChatPrompt from './components/ChatPrompt/ChatPrompt'
import ChatPromptStarters from './components/ChatPrompt/ChatPromptStarters'
import { chatHistoryPanelMinSize } from './components/ChatPrompt/premiumTipLayout'
import ChatResizableSeparator from './components/ChatResizableSeparator'
import ChatSidebar from './components/ChatSidebar/ChatSidebar'
import {
  CHAT_SIDEBAR_MAX_WIDTH,
  CHAT_SIDEBAR_MIN_WIDTH,
} from './components/ChatSidebar/chatSidebarWidth'
import { useChatSidebarResize } from './components/ChatSidebar/useChatSidebarResize'
import CodeMinionNotice from './components/CodeMinionNotice'
import { useAssistantFeatures } from './hooks/useAssistantFeatures'
import { useChatAuthCallbacks } from './hooks/useChatAuthCallbacks'
import { useChatConfiguration } from './hooks/useChatConfiguration'
import { ChatContext, ChatContextValue } from './hooks/useChatContext'
import { useChatInitialPrompt } from './hooks/useChatInitialPrompt'
import { useChatNavigation } from './hooks/useChatNavigation'
import { useChatPromptResize } from './hooks/useChatPromptResize'
import { usePremiumModelTip } from './hooks/usePremiumModelTip'
import { usePromptFilesHandoff } from './hooks/usePromptFilesHandoff'
import { useWorkflowExecutionPoll } from './hooks/useWorkflowExecutionPoll'

const ChatPage: FC = () => {
  const {
    showNewIntegration,
    selectedCredentialType,
    selectedProject,
    showNewIntegrationPopup,
    hideNewIntegrationPopup,
    onIntegrationSuccess,
  } = useNewIntegrationPopup()
  useChatNavigation()
  useChatInitialPrompt()
  const { panelRef, initialWidth, handleResize } = useChatSidebarResize()
  const isMobileLayout = useIsMobileLayout()

  const router = useVueRouter()
  const { currentChat } = useSnapshot(chatsStore) as typeof chatsStore
  const chatId = router.currentRoute.value.params.id as string
  const { byChat: supportRecord } = useSnapshot(
    workspaceSupportStore
  ) as typeof workspaceSupportStore
  // The assistant detail, read once for an assistant whose record lacks a value this page needs
  const [resolvedDetail, setResolvedDetail] = useState<
    Partial<Record<string, { fileAttachment: boolean | null; supportsFiles: boolean | null }>>
  >({})

  const pendingIdsKey = (currentChat?.assistantData ?? [])
    .filter(
      (a) =>
        !(a.id in resolvedDetail) &&
        (a.fileAttachmentEnabled === undefined ||
          (a.type === AssistantType.CODEMINION && a.supportsFiles === undefined))
    )
    .map((a) => a.id)
    .join(',')

  useEffect(() => {
    if (!pendingIdsKey) return () => {}
    if (currentChat?.isWorkflow) return () => {}

    const controller = new AbortController()
    pendingIdsKey
      .split(',')
      .filter(Boolean)
      .forEach(async (id) => {
        try {
          const detail = await assistantsStore.getAssistant(id, true, controller.signal)
          setResolvedDetail((prev) => ({
            ...prev,
            [id]: {
              fileAttachment: detail.file_attachment_enabled ?? null,
              supportsFiles: minionAssistantSupportsFiles(detail) ?? null,
            },
          }))
        } catch {
          if (!controller.signal.aborted) {
            setResolvedDetail((prev) => ({
              ...prev,
              [id]: { fileAttachment: null, supportsFiles: null },
            }))
          }
        }
      })
    return () => controller.abort()
  }, [pendingIdsKey, currentChat])

  const enrichedAssistantData = (currentChat?.assistantData ?? []).map((a) => {
    const detail = resolvedDetail[a.id]
    return {
      ...a,
      fileAttachmentEnabled:
        a.fileAttachmentEnabled === undefined ? detail?.fileAttachment : a.fileAttachmentEnabled,
      supportsFiles: a.supportsFiles ?? detail?.supportsFiles ?? undefined,
    }
  })
  // The CodeMinion's assistant data: `undefined` until a detail says whether it takes files
  const minionValues = enrichedAssistantData
    .filter((a) => a.type === AssistantType.CODEMINION)
    .map((a) => a.supportsFiles)
  const minionSupportsFiles = minionValues.includes(false)
    ? false
    : minionValues.find((value) => value === true)
  // Whether the chat's session takes files: the newer workspace lookup (the record) first, then the assistant data
  const recordSupportsFiles = chatId ? supportRecord[chatId] : undefined
  const supportsFiles = recordSupportsFiles ?? minionSupportsFiles ?? false
  const { fileAttachment: canAttachFiles } = useAssistantFeatures(
    enrichedAssistantData,
    supportsFiles
  )

  useEffect(() => {
    setResolvedDetail({})
    if (chatId) {
      chatsStore.getChat(chatId, { saveAsRecent: true })
      chatsStore.isNewChat = false
      chatsStore.newChatParams = null
    }
    // Returning to the tab re-reads the state of the shown chat; a no-op while its events are open
    const onVisibilityChange = () => {
      const shown = chatsStore.currentChat
      if (document.visibilityState === 'visible' && shown) {
        conversationEventsStore.refreshState(shown)
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    // Leaving the chat stops listening to its events
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (chatId) conversationEventsStore.detach(chatId)
    }
  }, [chatId])

  // Fetch filtered models when currentChat or its projectId changes
  useEffect(() => {
    if (currentChat?.projectId) {
      chatsStore.getModelsForCurrentChat()
    }
  }, [currentChat?.projectId])

  useWorkflowExecutionPoll(chatId)

  useChatAuthCallbacks(currentChat)

  const { defaultLayout, debouncedOnLayoutChanged, userId } = useChatPromptResize()
  const hasHistory = !!currentChat?.history.length
  // Only read for the panel floor: the tip row itself renders from the slot.
  const { tipIsVisible } = usePremiumModelTip()

  // Keeps unsent attachments when crossing the mobile breakpoint remounts the chat area.
  const promptFiles = usePromptFilesHandoff(currentChat?.id, isMobileLayout)

  const [starterPrompt, setStarterPrompt] = useState<string | null>(null)
  const handleStarterClick = useCallback((text: string) => setStarterPrompt(text), [])
  const clearStarterPrompt = useCallback(() => setStarterPrompt(null), [])

  const chatConfiguration = useChatConfiguration()
  const { panelRef: configPanelRef, handleResize: handleConfigResize } = useChatConfigResize({
    isConfigVisible: chatConfiguration.isConfigVisible,
    onClose: chatConfiguration.closeConfig,
    onOpen: chatConfiguration.toggleConfigVisibility,
  })

  // On mobile the configuration covers the chat: a chat picked from the chat list has to show up
  // instead of staying behind it.
  const { closeConfig } = chatConfiguration
  useEffect(() => {
    if (isMobileLayout) closeConfig()
  }, [currentChat?.id, isMobileLayout, closeConfig])

  const chatContextValue: ChatContextValue = useMemo(
    () => ({ ...chatConfiguration, isSharedPage: false, canAttachFiles, supportsFiles }),
    [chatConfiguration, canAttachFiles, supportsFiles]
  )

  const chatArea = currentChat && (
    <div className="flex flex-col h-full pb-7">
      <Group
        key={hasHistory ? userId : `empty-${userId}`}
        orientation="vertical"
        defaultLayout={defaultLayout}
        onLayoutChanged={debouncedOnLayoutChanged}
        className="flex-1 min-h-0"
      >
        <Panel id="chat-history" minSize={chatHistoryPanelMinSize(tipIsVisible)}>
          {/* The tip slot lives outside the history/starters branch so it
              is present in both page states, directly above the prompt. */}
          <div className="h-full flex flex-col">
            <div className="flex-1 min-h-0">
              {hasHistory ? (
                <ChatHistory />
              ) : (
                <div className="h-full flex flex-col">
                  <ChatPromptStarters onStarterClick={handleStarterClick} />
                </div>
              )}
            </div>
            {currentChat && <CodeMinionNotice chat={currentChat} />}
            <ChatPremiumModelTipSlot />
          </div>
        </Panel>
        <ChatResizableSeparator />
        <Panel id="chat-prompt" defaultSize={130} minSize={130}>
          <ChatPrompt
            resizable
            externalPrompt={starterPrompt}
            onExternalPromptConsumed={clearStarterPrompt}
            initialFiles={promptFiles.initialFiles}
            onFilesChange={promptFiles.onFilesChange}
          />
        </Panel>
      </Group>

      {/* Outside the resizable group so it never competes with the
          composer panel's minSize or the resize handlers. */}
      <ChatDisclaimer />
    </div>
  )

  const chatConfigurationPanel = (
    <ChatConfiguration showNewIntegrationPopup={showNewIntegrationPopup} />
  )

  // Phones and portrait tablets have no room for side-by-side resizable panels: the chat list
  // becomes the page sidebar overlay and the configuration a full-width overlay.
  const mobileLayout = (
    <div className="flex h-full">
      <ChatSidebar />
      <PageLayout key={currentChat?.id} childrenClassName="px-0" renderHeader={<ChatHeader />}>
        {chatArea}
      </PageLayout>
      {/* Below the chat list overlay, which the top bar can open on top of it. */}
      <div
        className={cn(MOBILE_OVERLAY_CLASS_NAME, 'z-40', {
          hidden: !chatConfiguration.isConfigVisible,
        })}
      >
        {chatConfigurationPanel}
      </div>
    </div>
  )

  const desktopLayout = (
    <Group orientation="horizontal" className="h-full">
      <Panel
        id="chat-sidebar-panel"
        panelRef={panelRef}
        defaultSize={initialWidth}
        minSize={CHAT_SIDEBAR_MIN_WIDTH}
        maxSize={CHAT_SIDEBAR_MAX_WIDTH}
        collapsible
        collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size"
        onResize={handleResize}
      >
        <ChatSidebar />
      </Panel>

      <ResizableSeparator orientation="horizontal" />

      <Panel id="chat-main-content" minSize={400}>
        <PageLayout key={currentChat?.id} childrenClassName="px-0" renderHeader={<ChatHeader />}>
          <Group orientation="horizontal" className="h-full">
            <Panel id="chat-area" minSize={CHAT_AREA_MIN_WIDTH}>
              {chatArea}
            </Panel>

            <ChatConfigResizableSeparator />

            <Panel
              id="chat-config"
              panelRef={configPanelRef}
              defaultSize={0}
              minSize={CHAT_CONFIG_MIN_WIDTH}
              maxSize={CHAT_CONFIG_MAX_WIDTH}
              collapsible
              collapsedSize={0}
              groupResizeBehavior="preserve-pixel-size"
              onResize={handleConfigResize}
            >
              {chatConfigurationPanel}
            </Panel>
          </Group>
        </PageLayout>
      </Panel>
    </Group>
  )

  return (
    <ChatContext.Provider value={chatContextValue}>
      {isMobileLayout ? mobileLayout : desktopLayout}

      <NewIntegrationPopup
        visible={showNewIntegration}
        onHide={hideNewIntegrationPopup}
        onSuccess={onIntegrationSuccess}
        project={selectedProject}
        credentialType={selectedCredentialType}
      />
    </ChatContext.Provider>
  )
}

export default ChatPage
