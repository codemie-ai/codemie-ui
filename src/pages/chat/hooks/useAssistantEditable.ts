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

import { useCallback } from 'react'
import { useSnapshot } from 'valtio'

import { assistantsStore } from '@/store/assistants'

import {
  getAssistantFeatures,
  useCodeMinionsEnabled,
  withCodeMinionsFlag,
} from './useAssistantFeatures'

/** Whether the assistant's edit form is available: a CodeMinion loses it with its flag off */
export function useIsAssistantEditable(type: string | undefined): boolean {
  return withCodeMinionsFlag(getAssistantFeatures(type), type, { enabled: useCodeMinionsEnabled() })
    .edit
}

/** Whether a new chat can start with the assistant: a CodeMinion loses it with its flag off */
export function useCanStartAssistantChat(type: string | undefined): boolean {
  return withCodeMinionsFlag(getAssistantFeatures(type), type, { enabled: useCodeMinionsEnabled() })
    .startChat
}

/** Same answer as useCanStartAssistantChat, as a function for rows that know their type per item */
export function useAssistantTypeStartChatLookup(): (type: string | undefined) => boolean {
  const codeMinionsEnabled = useCodeMinionsEnabled()
  return useCallback(
    (type: string | undefined) =>
      withCodeMinionsFlag(getAssistantFeatures(type), type, { enabled: codeMinionsEnabled })
        .startChat,
    [codeMinionsEnabled]
  )
}

/** Same answer as useIsAssistantEditable, as a function for rows that know their type per item */
export function useAssistantTypeEditLookup(): (type: string | undefined) => boolean {
  const codeMinionsEnabled = useCodeMinionsEnabled()
  return useCallback(
    (type: string | undefined) =>
      withCodeMinionsFlag(getAssistantFeatures(type), type, { enabled: codeMinionsEnabled }).edit,
    [codeMinionsEnabled]
  )
}

/**
 * Same answer for an assistant known only by id (sidebar rows). The type comes from the loaded
 * assistant lists; an assistant that is not loaded yet keeps its edit entry.
 */
export function useAssistantEditLookup(): (assistantId: string | null | undefined) => boolean {
  const { assistants, recentAssistants, pinnedAssistants, chatAssistants } =
    useSnapshot(assistantsStore)
  const codeMinionsEnabled = useCodeMinionsEnabled()

  return useCallback(
    (assistantId: string | null | undefined) => {
      if (!assistantId) return true
      const known: readonly { id: string; type?: string }[] = [
        ...assistants,
        ...recentAssistants,
        ...pinnedAssistants,
        ...chatAssistants,
      ]
      // a typeless entry (e.g. a pinned favorite) must not hide the typed one
      const type = known.find((a) => a.id === assistantId && a.type)?.type
      return withCodeMinionsFlag(getAssistantFeatures(type), type, { enabled: codeMinionsEnabled })
        .edit
    },
    [assistants, recentAssistants, pinnedAssistants, chatAssistants, codeMinionsEnabled]
  )
}
