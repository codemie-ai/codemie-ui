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

import { useMemo } from 'react'
import { useSnapshot } from 'valtio'

import { appInfoStore } from '@/store/appInfo'
import { chatsStore } from '@/store/chats'
import type { LLMRouterOption, ModelOption } from '@/types/entity/configuration'

/** What a chat's model picker lists. While not `ready`, both lists are empty */
export interface ChatModelList {
  models: readonly ModelOption[]
  routers: readonly LLMRouterOption[]
  ready: boolean
}

const EMPTY: readonly never[] = []

/**
 * The picker list of the shown chat. A project chat lists its project's models and routers only,
 * never the global ones, and nothing until the store holds that project's.
 */
export function useChatModelList(): ChatModelList {
  const { currentChat, filteredModels, filteredRouters, filteredModelsProjectId } =
    useSnapshot(chatsStore)
  const { llmModels, llmRouters } = useSnapshot(appInfoStore)
  const projectId = currentChat?.projectId
  // The store may still hold the previous project's lists
  const ready = !projectId || filteredModelsProjectId === projectId

  return useMemo<ChatModelList>(() => {
    if (!projectId) return { models: llmModels, routers: llmRouters, ready }
    if (!ready) return { models: EMPTY, routers: EMPTY, ready }
    return { models: filteredModels, routers: filteredRouters, ready }
  }, [projectId, ready, filteredModels, filteredRouters, llmModels, llmRouters])
}
