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

import { FC } from 'react'
import { useSnapshot } from 'valtio'

import ChatNewSvg from '@/assets/icons/chat-new.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import Plus from '@/assets/icons/plus.svg?react'
import SidebarSvg from '@/assets/icons/sidebar.svg?react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button'
import DataOverlayButton from '@/components/DataOverlayButton/DataOverlayButton'
import { AvatarType } from '@/constants/avatar'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useVueRouter } from '@/hooks/useVueRouter'
import { clearPolicy } from '@/pages/chat/hooks/chatKindPolicy'
import {
  useAssistantFeatures,
  useCodeMinionsEnabled,
} from '@/pages/chat/hooks/useAssistantFeatures'
import { appInfoStore } from '@/store/appInfo'
import { chatsStore } from '@/store/chats'
import { ChatMetrics } from '@/types/entity/conversation'
import { formatMoneySpent } from '@/utils/currency'
import { cn } from '@/utils/utils'
import { useChatContext } from '../../hooks/useChatContext'
import ChatHeaderBrowseFilesButton from './ChatHeaderBrowseFilesButton'
import ChatHeaderClearButton from './ChatHeaderClearButton'
import ChatHeaderDownloadConversationButton from './ChatHeaderDownloadConversationButton/ChatHeaderDownloadConversationButton'
import ChatHeaderShareButton from './ChatHeaderShareButton/ChatHeaderShareButton'
import CodeMinionStatusBadge from './CodeMinionStatusBadge'
import CodeMinionStopButton from './CodeMinionStopButton'

const ChatHeader: FC = () => {
  const router = useVueRouter()
  const { isConfigVisible, attemptToggleConfigVisibility } = useChatContext()
  const { sidebarExpanded } = useSnapshot(appInfoStore)
  // On mobile new chats start from the chat sidebar or the logo, and actions are icon-only.
  const isMobileLayout = useIsMobileLayout()
  const { currentChat, getMetrics, startNewChat, isNewChat } = useSnapshot(
    chatsStore
  ) as typeof chatsStore
  const assistantFeatures = useAssistantFeatures(currentChat?.assistantData ?? [])
  const codeMinionsEnabled = useCodeMinionsEnabled()

  const handleCreateChat = async () => {
    await startNewChat('', '', false)
    router.push({ name: 'new-chat' })
  }

  const handleCreateChatWithSameAssistant = async () => {
    const lastAssistantMessage = currentChat?.history
      ?.slice()
      .reverse()
      .flat()
      .find((msg) => msg.role === 'Assistant')
    const assistantId =
      lastAssistantMessage?.assistantId ??
      currentChat?.initialAssistantId ??
      currentChat?.assistantIds?.[0] ??
      ''
    const isWorkflow = currentChat?.isWorkflow ?? false
    const folder = currentChat?.folder ?? ''
    await startNewChat(assistantId, folder, isWorkflow)
    router.push({ name: 'new-chat' })
  }

  const hasAssistant = !!currentChat?.initialAssistantId || !!currentChat?.assistantIds?.length

  const handleViewWorkflowDetails = () => {
    // Matches ChatAiMessage's handleAvatarClick: for a workflow chat, the route's
    // `workflowId` param is the chat's assistant id, not a separate workflow id.
    const assistantId = currentChat?.initialAssistantId ?? currentChat?.assistantIds?.[0]
    if (assistantId) router.push({ name: 'view-workflow', params: { workflowId: assistantId } })
  }

  const handleAvatarClick = () => {
    if (currentChat?.isWorkflow) {
      handleViewWorkflowDetails()
    } else {
      attemptToggleConfigVisibility()
    }
  }

  const assistantDisplayName = currentChat?.isGroup
    ? currentChat.assistantData.map((a) => a.name).join(', ')
    : currentChat?.assistantData[0]?.name

  return (
    <div className="flex justify-between items-center grow max-lg:min-w-0">
      <div className="flex items-center min-w-0 flex-1">
        {!sidebarExpanded && !isMobileLayout && (
          <Button onClick={handleCreateChat} className="mr-4 shrink-0">
            <Plus />
            New Chat
          </Button>
        )}

        {currentChat?.isGroup && !!currentChat?.assistantData.length && (
          <div className="flex items-center gap-2 shrink-0">
            {currentChat.assistantData.slice(0, 3).map((assistant) => (
              <Avatar
                key={assistant.id}
                iconUrl={assistant.iconUrl}
                name={assistant.name}
                type={AvatarType.SMALL}
                onClick={handleAvatarClick}
                withTooltip
              />
            ))}
            {currentChat.assistantData.length > 3 ? <div className="mr-2">...</div> : null}
          </div>
        )}

        {assistantDisplayName &&
          !currentChat?.isGroup &&
          (currentChat?.assistantData?.length ?? 0) <= 1 && (
            <>
              <Avatar
                iconUrl={currentChat?.assistantData?.[0]?.iconUrl}
                name={assistantDisplayName}
                type={AvatarType.SMALL}
                onClick={handleAvatarClick}
                withTooltip
              />
              <span
                className="ml-2 line-clamp-1 font-semibold text-text-primary max-sm:hidden"
                data-tooltip-id="react-tooltip"
                data-tooltip-content={assistantDisplayName}
              >
                {assistantDisplayName}
              </span>
            </>
          )}
      </div>

      {currentChat && (
        <div
          className="flex gap-2 ml-auto shrink-0 max-lg:shrink max-lg:min-w-0 max-lg:overflow-x-auto"
          data-onboarding="chat-header-actions"
        >
          {/* The conversation state of the chat's events stream, for CodeMinion chats only */}
          {assistantFeatures.sessionStatus && (
            <>
              <CodeMinionStatusBadge chatId={currentChat.id} />
              <CodeMinionStopButton chatId={currentChat.id} />
            </>
          )}

          {hasAssistant && !isNewChat && (
            <Button
              type="secondary"
              data-tooltip-id="react-tooltip"
              data-tooltip-content="New Chat with Same Assistant"
              aria-label="New Chat with Same Assistant"
              onClick={handleCreateChatWithSameAssistant}
            >
              <ChatNewSvg aria-hidden="true" />
            </Button>
          )}

          {!isNewChat && (
            <>
              {assistantFeatures.usageDetails && (
                <DataOverlayButton<ChatMetrics>
                  title="Usage details"
                  subtitle="Chat totals, auto-updated"
                  data={() => getMetrics(currentChat.id)}
                  render={(data) => {
                    const rows: Record<string, string | number> = {
                      'Input tokens used': data.total_input_tokens ?? 0,
                      'Output tokens used': data.total_output_tokens ?? 0,
                      // Dropped the "(approx)" hedge: this figure is now LiteLLM's own recorded
                      // cost, not a locally re-priced estimate.
                      // An absent or unavailable total renders as absent, never as `$0`; a
                      // pending one shows what is already recorded, marked awaiting final cost.
                      'Money spent': formatMoneySpent(
                        data.total_money_spent,
                        {
                          pending: data.money_spent_pending,
                          unavailable: data.money_spent_unavailable,
                        },
                        { showPendingAmount: assistantFeatures.sessionStatus }
                      ),
                    }
                    const classifierCost = data.total_classifier_cost_usd
                    if (classifierCost) {
                      rows['Classifier cost'] = `$${classifierCost.toFixed(4)}`
                    }
                    const { headroom_tokens_saved: saved, headroom_tokens_original: original } =
                      data
                    if (saved && saved > 0) {
                      const share = original ? ` (${Math.round((saved * 100) / original)}%)` : ''
                      rows['Tokens saved (Headroom)'] = `${saved.toLocaleString()}${share}`
                    }
                    return rows
                  }}
                />
              )}

              <ChatHeaderShareButton />

              <ChatHeaderDownloadConversationButton />

              {assistantFeatures.workspace && <ChatHeaderBrowseFilesButton />}

              <ChatHeaderClearButton
                policy={clearPolicy(
                  currentChat.assistantData,
                  currentChat.initialAssistantId,
                  codeMinionsEnabled
                )}
              />
            </>
          )}

          <div className="mx-2 my-auto text-border-primary max-lg:hidden">|</div>

          {currentChat.isWorkflow ? (
            <Button
              variant="secondary"
              aria-label="View workflow details"
              onClick={handleViewWorkflowDetails}
            >
              <InfoSvg className="text-text-accent" />
              {!isMobileLayout && 'Workflow Details'}
            </Button>
          ) : (
            <Button
              variant="secondary"
              aria-label="Chat configuration"
              aria-expanded={isConfigVisible}
              aria-controls="chat-configuration-panel"
              onClick={attemptToggleConfigVisibility}
            >
              <SidebarSvg
                className={cn('text-text-accent transition', {
                  'rotate-180': isConfigVisible,
                })}
              />
              {!isMobileLayout && 'Configuration'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export default ChatHeader
