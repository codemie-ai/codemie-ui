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

import {
  FC,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useSnapshot } from 'valtio'

import ProcessingCompleteSvg from '@/assets/icons/processing-status.svg?react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button'
import { getAssistantMentions } from '@/components/Editor/quillModules'
import Markdown from '@/components/markdown/Markdown'
import Thought from '@/components/Thought/Thought'
import TruncationBadge from '@/components/TruncationBadge'
import { ButtonSize, ButtonType } from '@/constants'
import { AvatarType } from '@/constants/avatar'
import { RETRY_BUTTON_LABEL, WORKFLOW_PROGRESS_RESTORE_FAILED_MESSAGE } from '@/constants/chats'
import {
  isChatActiveWorkflowStatus,
  isRunningLikeWorkflowStatus,
  WORKFLOW_FINAL_STATUSES,
} from '@/constants/workflows'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useVueRouter } from '@/hooks/useVueRouter'
import { canSendContextOverride } from '@/pages/chat/utils/resolveActiveAssistant'
import { chatGenerationStore } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { conversationStateStore } from '@/store/conversationState'
import { ChatMessage } from '@/types/entity/conversation'
import { DEFAULT_ERROR_MESSAGE } from '@/utils/api'
import { emptyAnswerOptions, isEmptyAnswerTurn } from '@/utils/chatEmptyAnswer'
import { hidesToolOutputs, isAssistantOnlyEntry } from '@/utils/chatHelpers'
import { openQuestionTarget } from '@/utils/codeminionChat'
import { formatDateTime } from '@/utils/helpers'
import { awaitsUser } from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'
import { cn } from '@/utils/utils'
import { isResumableStop, parseStopPayload } from '@/utils/workflowStopPayload'

import './ChatAiMessage.scss'

import { messageFeatures } from '../../../hooks/useAssistantFeatures'
import { useChatContext } from '../../../hooks/useChatContext'
import { ChatIndexes } from '../ChatHistory'
import ChatHistoryControls from '../ChatHistoryControls'
import EditMessageModal from '../ChatUserMessage/EditMessageModal'
import ChatA2uiBlock from './ChatA2uiBlock'
import ChatAiAuthPrompt, { ChatAuthPrompt } from './ChatAiAuthPrompt'
import ChatAiGeneratedFiles from './ChatAiGeneratedFiles'
import ChatAiMessageActions from './ChatAiMessageActions'
import ThinkingLoader from './ThinkingLoader'
import { createThoughtView } from './thoughtView'

interface ChatAiMessageProps {
  indexes: ChatIndexes
  message: ChatMessage
  totalMessages: number
  onChangeMessageIndex: (newIndex: number) => void
}

const MAX_INLINE_EDIT_HEIGHT_PX = 250

// The last single-variant turn keeps its EPMCDME-17345 gate: it needs a text request. An in-place
// Retry also takes attachments only, and waits for the chat to be idle.
const acceptsRetry = (
  chat: typeof chatsStore.currentChat,
  message: ChatMessage,
  historyIndex: number,
  isChatRetrying: boolean
): boolean => {
  if (!chat || chat.isWorkflow || isAssistantOnlyEntry(message)) return false
  const replacesLastTurn =
    historyIndex === chat.history.length - 1 && chat.history[historyIndex]?.length === 1
  if (replacesLastTurn) return !!message.request

  const hasInput = !!message.request || !!message.fileNames?.length
  return hasInput && !isChatRetrying && !chat.history.flat().some((item) => item.inProgress)
}

// A shared page is read-only: it never asks its viewer to sign in
const holdsAuthPrompt = (prompt: ChatAuthPrompt, isSharedPage: boolean): boolean =>
  !isSharedPage &&
  Boolean(prompt.mcpRows?.length || prompt.gitlab || prompt.jira || prompt.confluence)

const ChatAiMessage: FC<ChatAiMessageProps> = ({
  indexes,
  message,
  totalMessages,
  onChangeMessageIndex,
}) => {
  const router = useVueRouter()
  const isMobileLayout = useIsMobileLayout()
  const { currentChat } = useSnapshot(chatsStore) as typeof chatsStore
  const {
    selectedAssistant,
    openConfigForm,
    closeConfig,
    isSharedPage,
    hideToolOutputs,
    selectedSkills,
    dynamicToolsConfig,
    contextOverride,
  } = useChatContext()
  const { toolCallChoices, retryingChats } = useSnapshot(chatGenerationStore)
  const [isRetrying, setIsRetrying] = useState(false)
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const [isEditing, setIsEditing] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [newResponse, setNewResponse] = useState('')
  // For an interactive-widget message, "edit" means unlocking the (otherwise
  // read-only, already-answered) form so the user can re-answer it.
  const [isFormEditing, setIsFormEditing] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const messageElementRef = useRef<HTMLDivElement>(null)

  const handleCancelEditing = () => {
    setIsEditing(false)
    setNewResponse('')
  }

  const handleConfirmEditing = async () => {
    if (!newResponse.trim()) {
      toaster.error('Message cannot be empty')
      return
    }

    if (!currentChat) {
      toaster.error('No active chat found')
      return
    }

    try {
      await chatGenerationStore.editChatGeneration(
        currentChat.id,
        indexes.historyIndex,
        indexes.messageIndex,
        newResponse
      )
      setIsEditing(false)
      onChangeMessageIndex(indexes.messageIndex + 1)
    } catch (error) {
      console.error('Failed to edit message:', error)
    }
  }

  const handleStartEditing = () => {
    // Editing a widget message re-answers its form (unlock it) rather than opening
    // the plain-text editor.
    if (message.a2uiEnvelopes?.length) {
      setIsFormEditing(true)
      return
    }

    const messageText = message.response ?? ''

    if (!messageElementRef.current) {
      setShowEditModal(true)
      return
    }

    const elementHeight = messageElementRef.current.offsetHeight

    if (elementHeight <= MAX_INLINE_EDIT_HEIGHT_PX) {
      setNewResponse(messageText)
      setIsEditing(true)
    } else {
      setShowEditModal(true)
    }
  }

  const handleModalSave = async (newMessage: string) => {
    if (!newMessage.trim()) {
      toaster.error('Message cannot be empty')
      return
    }

    if (!currentChat) {
      toaster.error('No active chat found')
      return
    }

    try {
      await chatGenerationStore.editChatGeneration(
        currentChat.id,
        indexes.historyIndex,
        indexes.messageIndex,
        newMessage
      )
      setShowEditModal(false)
      onChangeMessageIndex(indexes.messageIndex + 1)
      toaster.info('Message updated successfully')
    } catch (error) {
      console.error('Failed to edit message:', error)
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      handleCancelEditing()
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleConfirmEditing()
    }
  }

  const isInProgress = Boolean(message.inProgress)
  const hasMcpAuthPrompt = Boolean(message.mcpAuthPromptRows?.length)
  const isEmptyAnswer = isEmptyAnswerTurn(message, emptyAnswerOptions(currentChat, message))
  const markdownContent = isEmptyAnswer
    ? message.response || message.stream?.getStream() || DEFAULT_ERROR_MESSAGE
    : message.stream?.getStream() ?? message.response
  // Another retry in this chat holds the store's lock: the last turn's button stays but is disabled
  const isChatRetrying = !!currentChat && !!retryingChats?.[currentChat.id]
  const canRetry =
    isEmptyAnswer &&
    !isSharedPage &&
    acceptsRetry(currentChat, message, indexes.historyIndex, isChatRetrying)
  const handleRetry = () => {
    if (!currentChat || isRetrying) return
    setIsRetrying(true)
    // The chat's data source selection goes with the retry as Resend scopes it, and only when the
    // retry goes to the assistant the selection was made for
    const chatAssistantId = currentChat.assistantIds?.[0]
    const sendsContextOverride =
      (message.assistantId ?? chatAssistantId) === chatAssistantId &&
      canSendContextOverride(
        getAssistantMentions(message.requestRaw ?? ''),
        chatAssistantId,
        currentChat.assistantIds
      )
    chatGenerationStore
      .retryChatTurn(currentChat.id, indexes.historyIndex, {
        messageIndex: indexes.messageIndex,
        skillIds: selectedSkills?.map((s) => s.value),
        dynamicToolsConfig,
        ...(sendsContextOverride ? { contextOverride } : {}),
      })
      .catch(console.error)
      .finally(() => {
        if (isMountedRef.current) setIsRetrying(false)
      })
  }
  const isTerminalExecution =
    !!message.executionStatus && WORKFLOW_FINAL_STATUSES.includes(message.executionStatus)
  const showRestoreFailed =
    !!currentChat?.isWorkflow &&
    !isInProgress &&
    !isEditing &&
    !hasMcpAuthPrompt &&
    !message.thoughts?.length &&
    !markdownContent &&
    !isRunningLikeWorkflowStatus(message.executionStatus) &&
    !isTerminalExecution

  // Every token the back end listed for this conversation. An inline link to a turn artifact
  // outside it is one the model wrote itself. Workflow turns have no file_names (EPMCDME-16432),
  // so they get no check. Keyed on the snapshot, whose identity changes when refreshTurnFiles writes.
  const conversationHistory = currentChat?.history
  const isWorkflowChat = !!currentChat?.isWorkflow
  const listedArtifactIds = useMemo(
    () =>
      isWorkflowChat
        ? undefined
        : new Set<string>(
            (conversationHistory ?? []).flatMap((item) =>
              item.flatMap((entry) => entry.generatedFileNames ?? [])
            )
          ),
    [conversationHistory, isWorkflowChat]
  )

  const processingTime = useMemo(() => {
    return !isInProgress && message.processingTime != null
      ? message.processingTime.toFixed(2)
      : null
  }, [isInProgress, message.processingTime])

  const handleAvatarClick = () => {
    if (currentChat?.isWorkflow && message.assistant?.id) {
      // For workflow chats, navigate to workflow details page
      router.push({ name: 'view-workflow', params: { workflowId: message.assistant.id } })
    } else if (message.assistant?.id) {
      // For regular chats, open config sidebar
      if (selectedAssistant?.id === message.assistantId) closeConfig()
      else openConfigForm(message.assistant.id)
    }
  }

  useLayoutEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
  }, [isEditing, newResponse])

  // Map every possible auth gate for this turn under one object; ChatAiAuthPrompt decides what to
  // render (MCP takes precedence, otherwise the set per-user OAuth prompts are stacked).
  const authPrompt: ChatAuthPrompt = {
    mcpRows: message.mcpAuthPromptRows ?? undefined,
    gitlab: message.gitlabAuthPrompt ?? undefined,
    jira: message.jiraAuthPrompt ?? undefined,
    confluence: message.confluenceAuthPrompt ?? undefined,
  }
  const hasAuthPrompt = holdsAuthPrompt(authPrompt, !!isSharedPage)
  const stopNote = (() => {
    if (message.supersededExecutionTurn) return null
    if (!isResumableStop(message.executionStatus, message.stopKind)) return null
    return message.stopKind === 'user_token'
      ? 'This run is waiting for you to sign in.'
      : 'This run is waiting for MCP sign-in.'
  })()
  // The response of a sign-in stop is the raw stop payload: hide it only when it parses as one
  const hidesStopPayload = !!stopNote && parseStopPayload(message.response) !== null
  // After Resume or Continue the stop state is gone and the run is active, but the content can
  // still be the old payload until the stream writes: hide it while the run is active.
  const isStaleStopPayload =
    isChatActiveWorkflowStatus(message.executionStatus) &&
    Object.keys(parseStopPayload(markdownContent) ?? {}).length > 0
  // Resume on an older stopped message must not start a second stream beside a running one.
  const isChatStreaming = Boolean(currentChat?.history.flat().some((item) => item.inProgress))
  const stoppedStepName = stopNote ? message.stopNodeName ?? null : null
  const authPromptElement: ReactNode = hasAuthPrompt ? (
    <ChatAiAuthPrompt
      authPrompt={authPrompt}
      chatId={currentChat?.id ?? ''}
      historyIndex={indexes.historyIndex}
      messageIndex={indexes.messageIndex}
    />
  ) : null

  const history = currentChat?.history ?? []
  const isLastHistoryItem =
    indexes.historyIndex === history.length - 1 &&
    indexes.messageIndex === (history[indexes.historyIndex]?.length ?? 0) - 1
  // Decisions go on the latest entry, or on a running entry paused on the user elsewhere in the
  // chat (an in-place Retry of an earlier turn); a stale pause on an idle older entry gets none.
  const ownsActivePause = !!message.inProgress && awaitsUser(message)
  const canShowDecision =
    !currentChat?.isWorkflow && !isSharedPage && (isLastHistoryItem || ownsActivePause)
  // The chat's latest entry waits on the user while it holds the open CodeMinion question's card
  const { byChat: stateByChat } = useSnapshot(conversationStateStore)
  const openQuestion =
    !isSharedPage &&
    isLastHistoryItem &&
    !!currentChat &&
    !!openQuestionTarget(currentChat, stateByChat[currentChat.id])
  // Rebuilt every render on purpose: the message may be mutated in place (stream, on-send states)
  const stepView = createThoughtView({
    message,
    hideToolOutputs: hidesToolOutputs(currentChat, message, hideToolOutputs),
    canShowDecision,
    choices: toolCallChoices,
    stoppedStepName,
    stepView: messageFeatures(currentChat, message).stepView,
    openQuestion,
  })
  // An agent's text between its steps is checked against the published files like the reply is
  const getThoughtView: typeof stepView = (thought) => {
    const view = stepView(thought)
    return view?.asText ? { ...view, listedArtifactIds } : view
  }

  const avatar = (
    <Avatar
      type={isMobileLayout ? AvatarType.SMALL : AvatarType.CHAT}
      iconUrl={message.assistant?.iconUrl}
      name={message.assistant?.name}
      onClick={handleAvatarClick}
      withTooltip
    />
  )

  return (
    <div className="flex gap-4 min-w-0" data-onboarding="chat-ai-message">
      {/* On phones the reply takes the full width: the avatar moves into the header row. */}
      {!isMobileLayout && avatar}

      <div className="flex flex-col grow min-w-0">
        <div className="flex items-center h-10 max-lg:gap-2">
          {isMobileLayout && avatar}
          {!isInProgress && (
            <div className="flex gap-2 text-xs items-center text-text-quaternary max-lg:whitespace-nowrap">
              <ProcessingCompleteSvg />
              {processingTime !== null && (
                <>
                  {!isMobileLayout && 'Processed in: '}
                  {processingTime}s /{' '}
                </>
              )}
              <span>{formatDateTime(message.createdAt)} </span>
            </div>
          )}

          {isInProgress && !openQuestion && <ThinkingLoader />}
        </div>

        <div className="flex flex-col gap-2 mt-2">
          {message?.thoughts?.map((thought) => (
            <Thought
              key={thought.id}
              thought={thought}
              getView={getThoughtView}
              headerBadge={<TruncationBadge truncated={thought.truncated} />}
            />
          ))}
        </div>

        {isEditing && (
          <textarea
            ref={textareaRef}
            value={newResponse}
            onKeyDown={handleKeyDown}
            onChange={(e) => setNewResponse(e.target.value)}
            className={cn(
              'ai-message-edit-textarea p-3 text-sm leading-6 overflow-hidden break-words rounded-lg border-border-primary transition hover:border-border-secondary focus:border-border-secondary',
              'resize-none outline-none',
              'bg-surface-base-primary border border-border-structural',
              'mt-4 mb-2'
            )}
          />
        )}

        {!isEditing && (
          <div ref={messageElementRef}>
            {authPromptElement ?? (
              <>
                {!hidesStopPayload && !isStaleStopPayload && (
                  <Markdown
                    className="mt-4"
                    listedArtifactIds={listedArtifactIds}
                    content={
                      showRestoreFailed ? WORKFLOW_PROGRESS_RESTORE_FAILED_MESSAGE : markdownContent
                    }
                  />
                )}
                <ChatAiGeneratedFiles
                  fileNames={message.generatedFileNames}
                  content={markdownContent}
                />
                {message.loginUrl && (
                  <Button
                    type={ButtonType.SECONDARY}
                    size={ButtonSize.SMALL}
                    className="mt-3"
                    onClick={() => window.open(message.loginUrl!, '_blank', 'noopener,noreferrer')}
                  >
                    Login to MCP Server
                  </Button>
                )}
                {canRetry && (
                  <Button
                    type={ButtonType.SECONDARY}
                    size={ButtonSize.SMALL}
                    className="mt-3"
                    disabled={isRetrying || isChatRetrying}
                    onClick={handleRetry}
                  >
                    {RETRY_BUTTON_LABEL}
                  </Button>
                )}
                <ChatA2uiBlock
                  message={message}
                  indexes={indexes}
                  isFormEditing={isFormEditing}
                  onSubmitted={() => setIsFormEditing(false)}
                />
              </>
            )}
          </div>
        )}

        {stopNote && (
          <div
            className="mt-2 flex items-center gap-3 text-sm text-text-quaternary"
            data-testid="chat-stop-note"
          >
            {stopNote}
            {message.stopKind === 'mcp' && !isSharedPage && (
              <Button
                type={ButtonType.SECONDARY}
                size={ButtonSize.SMALL}
                disabled={isChatStreaming}
                onClick={() =>
                  chatGenerationStore.resumeWorkflowExecution(
                    undefined,
                    undefined,
                    message.executionId ?? undefined
                  )
                }
              >
                Resume
              </Button>
            )}
          </div>
        )}

        {/* An auth-prompt turn (MCP / per-user OAuth "Sign in with …") is not a normal AI answer: it
            carries no editable/copyable/rateable content, and editing it would call
            update_conversation_ai_message on a turn that has no user+AI pair (500). Hide the toolbar. */}
        {!isInProgress && !isSharedPage && !hasAuthPrompt && !isEmptyAnswer && (
          <ChatAiMessageActions
            isEditing={isEditing}
            indexes={indexes}
            message={message}
            totalMessages={totalMessages}
            onChangeMessageIndex={onChangeMessageIndex}
            onCancelEditing={handleCancelEditing}
            onConfirmEditing={handleConfirmEditing}
            onStartEditing={handleStartEditing}
          />
        )}

        {/* A failed answer gets no toolbar, but its variants stay reachable: only the switcher. */}
        {!isInProgress && !isSharedPage && !hasAuthPrompt && isEmptyAnswer && totalMessages > 1 && (
          <div className="flex gap-4 items-center mt-1">
            <ChatHistoryControls
              totalMessages={totalMessages}
              messageIndex={indexes.messageIndex}
              onChangeMessageIndex={onChangeMessageIndex}
            />
          </div>
        )}

        <EditMessageModal
          visible={showEditModal}
          message={message.response ?? ''}
          onClose={() => setShowEditModal(false)}
          onSave={handleModalSave}
        />
      </div>
    </div>
  )
}

export default ChatAiMessage
