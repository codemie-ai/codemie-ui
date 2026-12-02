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

export type ResolveActiveAssistantParams = {
  mentions: string[]
  assistantIds?: string[]
  defaultAssistantId?: string
}

/** The assistant a message goes to: a mention wins, then the chat's assistant, then the default. */
export const resolveActiveAssistantId = ({
  mentions,
  assistantIds,
  defaultAssistantId,
}: ResolveActiveAssistantParams): string =>
  mentions[0] ?? assistantIds?.[0] ?? defaultAssistantId ?? ''

/** A chat that already has a second assistant: every assistant answers from its own datasources. */
export const isMultiAssistantChat = (assistantIds?: readonly string[]): boolean =>
  (assistantIds?.length ?? 0) > 1

/**
 * A datasource selection applies only when the message is addressed to the chat's own assistant
 * (no tag, or a tag of that assistant) and the chat has a single assistant. Judged from the
 * message's own tags and the chat state, so a selection kept while another assistant is tagged,
 * or left over after one was added, is never sent.
 */
export const canSendContextOverride = (
  tags: string[],
  chatAssistantId: string | undefined,
  assistantIds?: readonly string[]
): boolean =>
  !!chatAssistantId &&
  !isMultiAssistantChat(assistantIds) &&
  tags.every((tag) => tag === chatAssistantId)
