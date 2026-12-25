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

import './ChatPrompt.scss'
import { FC, KeyboardEvent, MouseEvent, RefObject, useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import PlaySvg from '@/assets/icons/play.svg?react'
import StopSvg from '@/assets/icons/stop.svg?react'
import Button from '@/components/Button'
import Editor, { EditorRef } from '@/components/Editor/Editor'
import {
  getAnyMentions,
  getAssistantMentions,
  getMessageTextWithMentions,
} from '@/components/Editor/quillModules'
import { sanitizeMessage } from '@/components/markdown/Markdown.utils'
import { ButtonSize } from '@/constants'
import { isImportedConversation } from '@/constants/chatImportSources'
import { createFileMetadata, FileMetadata, useFileUpload } from '@/hooks/useFileUpload'
import { useTheme } from '@/hooks/useTheme'
import ChatControls from '@/pages/chat/components/ChatControls'
import { codeMinionKind, modelPresentation } from '@/pages/chat/hooks/chatKindPolicy'
import {
  useAssistantFeatures,
  useCodeMinionsEnabled,
} from '@/pages/chat/hooks/useAssistantFeatures'
import type { MentionSignal } from '@/pages/chat/hooks/useChatConfiguration'
import { useChatContext } from '@/pages/chat/hooks/useChatContext'
import { useChatPromptDraft } from '@/pages/chat/hooks/useChatPromptDraft'
import { useCodeMinionPrompt } from '@/pages/chat/hooks/useCodeMinionPrompt'
import { useFilePaste } from '@/pages/chat/hooks/useFilePaste'
import { useIsReplyRunning } from '@/pages/chat/hooks/useIsReplyRunning'
import { usePremiumModelTip } from '@/pages/chat/hooks/usePremiumModelTip'
import { useToolPermissions } from '@/pages/chat/hooks/useToolPermissions'
import {
  canSendContextOverride,
  resolveActiveAssistantId,
} from '@/pages/chat/utils/resolveActiveAssistant'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'
import { chatGenerationStore } from '@/store/chatGeneration'
import { chatsStore } from '@/store/chats'
import { responseReadyStore } from '@/store/responseReady'
import { sendRefusalStore } from '@/store/sendRefusal'
import { userStore } from '@/store/user'
import type { CodeMinionPromptMode } from '@/utils/codeminionChat'
import { collectDecidableSteps } from '@/utils/thoughtTree'
import toaster from '@/utils/toaster'
import { cn } from '@/utils/utils'
import { isContinueModeStop } from '@/utils/workflowStopPayload'

import ChatPromptDatasourcesButton from './ChatPromptDatasourcesButton'
import ChatPromptFileUpload from './ChatPromptFileUpload'
import ChatPromptLlmSelector from './ChatPromptLlmSelector'
import ChatPromptSkillsButton from './ChatPromptSkillsButton'
import ChatPromptToolCallPolicy from './ChatPromptToolCallPolicy'
import ChatPromptVoiceRecorder from './ChatPromptVoiceRecorder'
import DynamicToolsSettings from './DynamicToolsSettings'

const PROMPT_MODES = {
  DEFAULT: 'default',
  WORKFLOW: 'workflow',
  WORKFLOW_INTERRUPTED: 'workflow_interrupted',
} as const

type PromptMode = (typeof PROMPT_MODES)[keyof typeof PROMPT_MODES]

const PLACEHOLDERS: Record<PromptMode, string> = {
  [PROMPT_MODES.DEFAULT]: "Ask anything or add an assistant with '@'",
  [PROMPT_MODES.WORKFLOW]: 'Ask anything',
  [PROMPT_MODES.WORKFLOW_INTERRUPTED]: 'Leave empty or type a message for the next step',
}

const SUBMIT_LABELS: Record<PromptMode, React.ReactNode> = {
  [PROMPT_MODES.DEFAULT]: 'Send',
  [PROMPT_MODES.WORKFLOW]: 'Send',
  [PROMPT_MODES.WORKFLOW_INTERRUPTED]: (
    <>
      <PlaySvg /> Continue
    </>
  ),
}

interface ChatPromptProps {
  resizable?: boolean
  externalPrompt?: string | null
  onExternalPromptConsumed?: () => void
  /** Attachments to start with, when the prompt remounts after a layout switch. */
  initialFiles?: FileMetadata[]
  onFilesChange?: (files: FileMetadata[]) => void
}

const getBorderWrapperClassName = (
  resizable: boolean,
  isInterrupted: boolean,
  isEditorFocused: boolean,
  isInProgress: boolean
) =>
  cn(
    'box-content p-px rounded-xl w-full max-w-5xl mx-auto',
    // The 1px border padding must stay inside the width on small screens, or the chat scrolls
    // sideways by 2px.
    'max-lg:box-border',
    resizable ? 'h-full flex flex-col' : 'min-h-fit',
    !isInterrupted && 'border-gradient promp-shadow prompt-border-gradient',
    !isInterrupted && isEditorFocused && 'prompt-border-gradient-focused',
    !isInterrupted && isInProgress && 'prompt-border-gradient-in-progress',
    isInterrupted && 'bg-interrupted-primary',
    isInProgress && 'pointer-events-none'
  )

const noopAddFiles = (_files: File[]) => undefined

const resolveFileHandler = (
  canAttachFiles: boolean,
  addFiles: (files: File[]) => void
): ((files: File[]) => void) => (canAttachFiles ? addFiles : noopAddFiles)

type PromptValue = { message: string; messageRaw: string }

/** The refusal of the chat's last send, if any. It gives the typed text and the attachments back to
 *  the prompt, unless the user has started something else: the text only into an empty prompt, the
 *  attachments only into an empty list. The editor still has focus from the send, and a focused
 *  Quill editor ignores a value change: the text is written into the editor as well. */
const useSendRefusal = (
  chatId: string | undefined,
  prompt: PromptValue,
  setPrompt: (value: PromptValue) => void,
  editorRef: RefObject<EditorRef | null>,
  files: FileMetadata[],
  setFiles: (value: FileMetadata[]) => void
) => {
  const { byChat } = useSnapshot(sendRefusalStore)
  const refusal = chatId === undefined ? undefined : byChat[chatId]
  const promptRef = useRef(prompt)
  promptRef.current = prompt
  const filesRef = useRef(files)
  filesRef.current = files
  useEffect(() => {
    if (!refusal) return
    if (filesRef.current.length === 0 && refusal.fileNames.length > 0 && !refusal.filesRestored) {
      setFiles(refusal.fileNames.map((fileId) => createFileMetadata(fileId)))
      if (chatId !== undefined) sendRefusalStore.byChat[chatId].filesRestored = true
    }
    if (promptRef.current.message.length > 0) return
    setPrompt({ message: refusal.message, messageRaw: refusal.messageRaw })
    editorRef.current?.setContent(refusal.messageRaw)
  }, [refusal])
  return refusal
}

// A stopped CodeMinion session is continued by the next message
const CONTINUE_TEXTS = {
  placeholder: 'The session is stopped. Type a message to continue it',
  submitLabel: 'Continue',
}

const promptTexts = (promptMode: PromptMode, codeMinionMode: CodeMinionPromptMode) =>
  codeMinionMode === 'continue'
    ? CONTINUE_TEXTS
    : { placeholder: PLACEHOLDERS[promptMode], submitLabel: SUBMIT_LABELS[promptMode] }

/** An interrupted workflow resumes; any other workflow runs; an assistant chat keeps the default prompt */
const promptModeOf = (isInterrupted: boolean, isWorkflow: boolean): PromptMode => {
  if (isInterrupted) return PROMPT_MODES.WORKFLOW_INTERRUPTED
  return isWorkflow ? PROMPT_MODES.WORKFLOW : PROMPT_MODES.DEFAULT
}

interface SubmitState {
  isInterrupted: boolean
  isInProgress: boolean
  hasActiveUploads: boolean
  isCodeMinionLocked: boolean
  isReplyRunning: boolean
  hasPrompt: boolean
  hasFiles: boolean
}

/** Whether the composer may send: an interrupted workflow only needs no run and no upload; otherwise a prompt or files, with nothing running or locked */
const canSubmitPrompt = ({
  isInterrupted,
  isInProgress,
  hasActiveUploads,
  isCodeMinionLocked,
  isReplyRunning,
  hasPrompt,
  hasFiles,
}: SubmitState): boolean => {
  if (isInterrupted) return !isInProgress && !hasActiveUploads
  return (
    (hasPrompt || hasFiles) &&
    !hasActiveUploads &&
    !isInProgress &&
    !isCodeMinionLocked &&
    !isReplyRunning
  )
}

/** What the typed assistant tags say to the configuration panel: several tags, one other assistant, or none of note */
const mentionSignalOf = (
  messageRaw: string,
  chatAssistantId: string | undefined
): MentionSignal => {
  const tagged = [...new Set(getAssistantMentions(messageRaw))]
  if (tagged.length > 1) return 'multiple'
  return tagged.length === 1 && tagged[0] !== chatAssistantId ? 'other' : 'none'
}

const ChatPrompt: FC<ChatPromptProps> = ({
  resizable = false,
  externalPrompt,
  onExternalPromptConsumed,
  initialFiles,
  onFilesChange,
}) => {
  const editorRef = useRef<EditorRef>(null)
  const { isDark } = useTheme()
  const { currentChat } = useSnapshot(chatsStore)
  const { userData, user } = useSnapshot(userStore)
  const { defaultAssistant } = useSnapshot(assistantsStore)
  const { sttModels, selectedSttModel } = useSnapshot(appInfoStore)
  const {
    selectedSkills,
    isSharedPage,
    dynamicToolsConfig,
    canAttachFiles,
    supportsFiles,
    contextOverride,
    setMentionSignal,
  } = useChatContext()
  const { initial, saveDraft, clearDraft } = useChatPromptDraft(currentChat?.id, user?.userId)

  const [isEditorFocused, setIsEditorFocused] = useState(false)
  const [prompt, setPrompt] = useState<{ message: string; messageRaw: string }>(initial)

  const [files, setFiles] = useState<FileMetadata[]>(initialFiles ?? [])
  const fileUpload = useFileUpload({
    files,
    setFiles,
    handleErrors: (errors) => {
      errors.forEach(({ message }) => toaster.error(message))
    },
  })

  const assistantFeatures = useAssistantFeatures(currentChat?.assistantData ?? [], supportsFiles)
  const isCodeMinionChat = codeMinionKind(currentChat?.assistantData).any
  const presentation = modelPresentation(currentChat?.assistantData, useCodeMinionsEnabled())

  const { setupPasteHandler } = useFilePaste({
    onFilePaste: resolveFileHandler(canAttachFiles, fileUpload.addFiles),
  })

  const { retryingChats } = useSnapshot(chatGenerationStore)
  const isRetrying = !!currentChat && !!retryingChats?.[currentChat.id]
  const isInProgress = currentChat?.history.flat().some((m) => m.inProgress) || isRetrying
  // Interrupted mode (Continue, ChatControls, workflow resume) exists for workflow chats only;
  // an assistant chat with interrupted thoughts keeps the normal prompt
  const lastMessage = currentChat?.history.at(-1)?.at(-1)
  // A run stopped for the user's own sign-in resumes through the same Continue action. An MCP
  // stop keeps the normal prompt; its Resume button lives in the chat message.
  const isInterrupted =
    !!currentChat?.isWorkflow &&
    (!!currentChat?.isInterrupted ||
      isContinueModeStop(lastMessage?.executionStatus, lastMessage?.stopKind))
  const onAddFiles = resolveFileHandler(canAttachFiles, fileUpload.addFiles)
  // Blocked while any waiting step the user decides exists in the last entry (spec rule 8)
  const isToolCallPending =
    !currentChat?.isWorkflow &&
    collectDecidableSteps(currentChat?.history.at(-1)?.at(-1)?.thoughts).length > 0
  // A closed conversation (a failed or revoked session) takes no message
  const codeMinion = useCodeMinionPrompt(currentChat)
  const isCodeMinionLocked = codeMinion.mode === 'blocked'
  const isPromptDisabled = !!isInProgress || isToolCallPending || isCodeMinionLocked
  const isReplyRunning = useIsReplyRunning(currentChat?.id)

  // Files restored after a refused send stay and go with the retry: the refusal, not the capability, decides
  const hasRestoredFiles =
    !!currentChat?.id && !!sendRefusalStore.byChat[currentChat.id]?.filesRestored
  const sendsFiles = canAttachFiles || hasRestoredFiles
  // Restored files stay visible and removable even when attaching new ones is locked
  const showFileUpload = (assistantFeatures.fileAttachment && canAttachFiles) || files.length > 0

  useEffect(() => {
    if (!sendsFiles && files.length > 0) {
      setFiles([])
    }
  }, [sendsFiles, files.length])

  const toolPermissions = useToolPermissions(
    Boolean(currentChat?.isWorkflow) || isImportedConversation(currentChat)
  )
  const { isPremiumActive } = usePremiumModelTip()

  const promptMode = promptModeOf(isInterrupted, !!currentChat?.isWorkflow)

  const { placeholder, submitLabel } = promptTexts(promptMode, codeMinion.mode)

  const canSubmit = canSubmitPrompt({
    isInterrupted,
    isInProgress: !!isInProgress,
    hasActiveUploads: fileUpload.hasActiveUploads,
    isCodeMinionLocked,
    isReplyRunning,
    hasPrompt: prompt.message.length > 0,
    hasFiles: sendsFiles && !!files.length,
  })

  const chatAssistantId = resolveActiveAssistantId({
    mentions: [],
    assistantIds: currentChat?.assistantIds as string[] | undefined,
    defaultAssistantId: defaultAssistant?.id,
  })

  // Tell the configuration panel which assistant the typed tags address, so it can reset the
  // datasource selection. Only the three-value result is published, never the prompt text.
  useEffect(() => {
    setMentionSignal(mentionSignalOf(prompt.messageRaw, chatAssistantId))
  }, [prompt.messageRaw, chatAssistantId, currentChat?.id, setMentionSignal])

  const handleSubmit = () => {
    if (!canSubmit) return

    // Runs inside the user's click/keydown, the only place browsers accept a permission prompt.
    responseReadyStore.requestNotificationPermission()

    if (isInterrupted) {
      const userInput = prompt.message.trim() || undefined
      const fileNames = sendsFiles ? files.flatMap((f) => (f.fileId ? [f.fileId] : [])) : []
      clearDraft()
      setPrompt({ message: '', messageRaw: '' })
      setFiles([])
      chatGenerationStore.resumeWorkflowExecution(userInput, fileNames)
      return
    }

    let { message } = prompt
    const { messageRaw } = prompt

    const assistantMentions = getAssistantMentions(messageRaw)
    if (assistantMentions.length > 1) {
      toaster.error('Only one assistant can be mentioned')
      return
    }

    const assistantId = resolveActiveAssistantId({
      mentions: assistantMentions,
      assistantIds: currentChat?.assistantIds as string[] | undefined,
      defaultAssistantId: defaultAssistant?.id,
    })

    if (!assistantId) {
      toaster.error(
        'You should address an assistant. Type @ to see available options or visit the marketplace to browse globally available assistants.'
      )
      return
    }

    if (getAnyMentions(message).length > 0) {
      message = getMessageTextWithMentions(editorRef.current?.getContent() ?? { ops: [] }, message)
    }

    clearDraft()
    setPrompt({ message: '', messageRaw: '' })
    const fileIds = sendsFiles ? files.map((f) => f.fileId!) : []
    setFiles([])

    chatGenerationStore.createChatGeneration({
      message,
      messageRaw: messageRaw ?? '',
      files: fileIds,
      assistantId,
      isWorkFlow: currentChat?.isWorkflow,
      skillIds: selectedSkills.map((s) => s.value),
      ...(canSendContextOverride(
        assistantMentions,
        chatAssistantId,
        currentChat?.assistantIds as string[] | undefined
      )
        ? { contextOverride }
        : {}),
      dynamicToolsConfig,
    })
  }

  const handleStopGeneration = () => {
    if (!currentChat) return
    if (isCodeMinionChat) {
      chatGenerationStore.stopChatGeneration(currentChat.id, 'turn')
    } else {
      chatGenerationStore.stopChatGeneration(currentChat.id)
    }
  }

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) e.preventDefault()
  }

  const focusEditor = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) editorRef.current?.focus()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' '))
      editorRef.current?.focus()
  }

  const hasSttSupport = !!userData?.stt_support || sttModels.length > 0
  const isVoiceRecorderVisible = hasSttSupport && !isPromptDisabled && !isInterrupted

  useEffect(() => {
    appInfoStore.getAudioModels()
  }, [])

  useEffect(() => {
    editorRef.current?.focus()
  }, [currentChat?.id])

  const sendRefusal = useSendRefusal(currentChat?.id, prompt, setPrompt, editorRef, files, setFiles)

  useEffect(() => {
    if (externalPrompt) {
      setPrompt({ message: externalPrompt, messageRaw: sanitizeMessage(externalPrompt) })
      onExternalPromptConsumed?.()
    }
  }, [externalPrompt])

  useEffect(() => {
    saveDraft(prompt)
  }, [prompt, saveDraft])

  useEffect(() => {
    onFilesChange?.(files)
  }, [files, onFilesChange])

  return (
    <div className={cn('relative w-full z-20', resizable && 'h-full flex flex-col')}>
      {isInterrupted && (
        <ChatControls chatId={currentChat!.id} canEditOutput={!!currentChat?.isInterrupted} />
      )}
      <div
        className={cn(
          'w-full flex flex-col px-6 overflow-y-auto z-10',
          resizable ? 'flex-1 min-h-0' : 'min-h-32 h-fit -translate-y-3 shrink-0'
        )}
      >
        <div
          className={getBorderWrapperClassName(
            resizable,
            !!isInterrupted || isToolCallPending,
            isEditorFocused,
            !!isInProgress
          )}
        >
          <div
            role="none"
            onClick={focusEditor}
            onMouseDown={handleMouseDown}
            onKeyDown={handleKeyDown}
            data-onboarding="chat-input"
            className={cn(
              'flex flex-col gap-2 p-2 rounded-xl bg-surface-elevated cursor-text',
              resizable ? 'h-full min-h-0' : 'min-h-32 max-h-64',
              isPremiumActive && 'ring-1 ring-aborted-primary/60'
            )}
          >
            <div className={cn('flex flex-col grow min-h-0', isInProgress && 'opacity-60')}>
              <Editor
                ref={editorRef}
                value={prompt}
                withMentions={!currentChat?.isWorkflow}
                onChange={setPrompt}
                onAddFiles={onAddFiles}
                disabled={isPromptDisabled}
                onSubmit={handleSubmit}
                onFocusChange={setIsEditorFocused}
                onEditorLoad={setupPasteHandler}
                placeholder={placeholder}
              />
            </div>

            <div
              role="none"
              onClick={focusEditor}
              onMouseDown={handleMouseDown}
              onKeyDown={handleKeyDown}
              className="flex justify-between items-center pl-2"
            >
              <div
                className={cn(
                  'flex items-center gap-2',
                  // On narrow screens the tools are icon-first and the model name truncates, so
                  // the send button always fits.
                  'max-lg:min-w-0 max-lg:gap-1',
                  isPromptDisabled && 'opacity-60'
                )}
              >
                {showFileUpload && (
                  <ChatPromptFileUpload {...fileUpload} files={files} canPick={canAttachFiles} />
                )}
                {!currentChat?.isWorkflow && !isSharedPage && (
                  <>
                    {assistantFeatures.tools && (
                      <DynamicToolsSettings disabled={isPromptDisabled} />
                    )}
                    {assistantFeatures.modelSelector && (
                      <ChatPromptLlmSelector
                        disabled={isPromptDisabled}
                        presentation={presentation}
                      />
                    )}
                    {assistantFeatures.skills && (
                      <ChatPromptSkillsButton disabled={isPromptDisabled} />
                    )}
                    <ChatPromptDatasourcesButton disabled={isPromptDisabled} />
                    {assistantFeatures.tools &&
                      toolPermissions.loaded &&
                      toolPermissions.allowOverride && (
                        <ChatPromptToolCallPolicy
                          policy={toolPermissions.policy}
                          disabled={isPromptDisabled}
                          onChange={toolPermissions.setPolicy}
                        />
                      )}
                  </>
                )}
              </div>

              <div
                className={cn(
                  'flex items-center ml-auto max-lg:shrink-0 max-lg:pl-2',
                  isInProgress && 'pointer-events-auto'
                )}
              >
                {isVoiceRecorderVisible && (
                  <ChatPromptVoiceRecorder
                    onTextReady={(text) => setPrompt({ message: text, messageRaw: text })}
                    conversationId={currentChat?.id}
                    sttModels={sttModels}
                    selectedModel={selectedSttModel}
                    onModelChange={appInfoStore.setSelectedSttModel}
                  />
                )}

                {isVoiceRecorderVisible && <div className="bg-border-primary h-4 w-px mr-4 ml-2" />}

                {isInProgress && (
                  <Button
                    aria-label="Stop generation"
                    size={ButtonSize.LARGE}
                    onClick={handleStopGeneration}
                  >
                    <StopSvg className={cn(isDark && 'text-white')} />
                  </Button>
                )}
                {!isInProgress && !isToolCallPending && (
                  <Button
                    disabled={!canSubmit}
                    onClick={handleSubmit}
                    size={ButtonSize.LARGE}
                    className="select-none"
                  >
                    {submitLabel}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
        {sendRefusal && (
          <p role="alert" className="max-w-5xl w-full mx-auto mt-2 text-sm text-failed-secondary">
            {sendRefusal.text}
          </p>
        )}
      </div>
    </div>
  )
}

export default ChatPrompt
