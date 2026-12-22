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

import { FC, useMemo } from 'react'
import { useSnapshot } from 'valtio'

import LLMSelector from '@/pages/assistants/components/AssistantForm/components/LLMSelector'
import {
  ModelPresentation,
  REGULAR_PRESENTATION,
  resolveShownModel,
} from '@/pages/chat/hooks/chatKindPolicy'
import { useChatModelList } from '@/pages/chat/hooks/useChatModelList'
import { appInfoStore } from '@/store/appInfo'
import { chatsStore } from '@/store/chats'
import { routerToModelOption } from '@/utils/routerToModelOption'

interface ChatConfigLlmSelectorProps {
  /** How the chat presents its default model */
  presentation?: ModelPresentation
}

const ChatConfigLlmSelector: FC<ChatConfigLlmSelectorProps> = ({
  presentation = REGULAR_PRESENTATION,
}) => {
  const { currentChat } = useSnapshot(chatsStore)
  const { llmModels, llmRouters } = useSnapshot(appInfoStore)
  const { models, routers, ready } = useChatModelList()

  const onLlmModelChange = (llmModel: string | null) => {
    chatsStore.updateChat(currentChat!.id, { llmModel: llmModel || null })
  }

  const projectId = useMemo(() => {
    return currentChat?.projectId
  }, [currentChat?.projectId])

  // undefined is reserved for "no project": LLMSelector then uses its own unscoped list.
  // Otherwise this list is authoritative, and [] means "nothing yet": LLMSelector
  // must not fall back to its own useProjectLLMModels fetch.
  // A failed getModelsForCurrentChat leaves the list not ready, so it stays [] (the store toasts
  // the error) until the chat or project changes. There is no retry by design.
  const hasOwnList = !!projectId
  const mergedFilteredModels = useMemo(() => {
    let result
    if (hasOwnList) result = ready ? [...models, ...routers.map(routerToModelOption)] : []
    return result
  }, [hasOwnList, ready, models, routers])

  const shownModel = resolveShownModel(currentChat, presentation)

  // With no pick the Default row names the model the chat shows: the project's list, else the
  // global models and routers, else the raw id
  const defaultRowModel = currentChat?.llmModel ? null : shownModel
  const placeholder = useMemo(() => {
    if (!defaultRowModel) return 'Default'
    const label = [
      ...(mergedFilteredModels ?? []),
      ...llmModels,
      ...llmRouters.map(routerToModelOption),
    ].find((model) => model.value === defaultRowModel)?.label
    return `Default (${label ?? defaultRowModel})`
  }, [defaultRowModel, mergedFilteredModels, llmModels, llmRouters])

  return (
    currentChat && (
      <LLMSelector
        label="LLM Model"
        placeholder={placeholder}
        defaultOptionLabelPrefix={presentation.offersRecommended ? 'Recommended' : undefined}
        project={currentChat.project}
        value={currentChat.llmModel ?? ''}
        allowEmpty
        preserveUnavailableSelection={!presentation.fallsBackFromUnavailablePick}
        projectId={projectId}
        filteredModels={mergedFilteredModels}
        hint="Selecting LLM model in this field will force each assistant to use it while answering in this chat. 'Default' means using the model defined in the configuration of each assistant."
        onChange={onLlmModelChange}
      />
    )
  )
}

export default ChatConfigLlmSelector
