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

import { proxy } from 'valtio'

import type { Conversation } from '@/types/entity/conversation'
import {
  STALE_AFTER_RESET,
  typedRefusal,
  workspaceErrorDetails,
} from '@/utils/workspaceErrorDetails'

/** A refused send: the inline message under the prompt, and the text and file ids to put back into it */
export interface SendRefusal {
  text: string
  message: string
  messageRaw: string
  fileNames: string[]
  /** Set once the files are put back into the prompt, so a later mount does not restore them again */
  filesRestored?: boolean
}

/** The request parts a `422 unsupported` names (`details.parts`), as the prompt says them */
const PART_LABELS: Record<string, string> = {
  text: 'text',
  attachments: 'attached files',
  model: 'a model choice',
  skill_ids: 'skills',
  enable_web_search: 'web search',
  enable_code_interpreter: 'the code interpreter',
  a2ui_action: 'an interactive answer',
}

const partLabel = (part: string): string => PART_LABELS[part] ?? part.replace(/_/g, ' ')

const joinParts = (labels: string[]): string =>
  labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels[0]

type RefusalText = (details: Record<string, unknown>) => string

/** Limit reasons of a 422 (`details.reason`) the back end sends */
const LIMIT_REFUSALS: Record<string, RefusalText> = {
  project_concurrency_limit: () =>
    'This project already runs the maximum number of CodeMinion sessions at once. Wait for one to finish or stop one, then send again.',
  member_concurrency_limit: () =>
    'You already run the maximum number of CodeMinion sessions at once in this project. Wait for one to finish or stop one, then send again.',
  project_monthly_quota: () =>
    "This project's monthly CodeMinion compute quota is used up. Sessions can start again when the quota resets.",
  member_monthly_quota: () =>
    'Your monthly CodeMinion compute quota in this project is used up. Sessions can start again when the quota resets.',
  user_session_ceiling: () =>
    'The installation-wide ceiling on CodeMinion sessions per user has been reached. Close one of your sessions, then send again.',
}

/**
 * What the back end refuses a send for (`details.reason` of a 422), and what the prompt says about
 * it. Seam: a source with its own refusal reason adds a row here.
 */
export const SEND_REFUSALS: Record<string, RefusalText> = {
  unsupported: (details) => {
    const parts = Array.isArray(details.parts)
      ? details.parts.filter((part): part is string => typeof part === 'string' && !!part)
      : []
    return parts.length
      ? `This assistant cannot take ${joinParts(
          parts.map(partLabel)
        )} in a message. Change the message and send it again.`
      : 'This assistant cannot take this message. Change it and send it again.'
  },
  other_codeminion: () =>
    'This chat already has a CodeMinion. A chat can hold only one CodeMinion; start a new chat to talk to another one.',
  ...LIMIT_REFUSALS,
}

const UNPROCESSABLE_STATUS = 422

/** The listed refusal text of a rejected send, or null when the error is not a listed refusal */
export const sendRefusalText = (error: any): string | null => {
  const typed = typedRefusal(error)
  // A stale tab reloads the chat instead of keeping its turn, so it is no inline refusal
  if (typed && typed.code !== STALE_AFTER_RESET) return typed.text
  const details = workspaceErrorDetails(error, UNPROCESSABLE_STATUS)
  if (!details) return null
  const { reason } = details
  return typeof reason === 'string' && Object.hasOwn(SEND_REFUSALS, reason)
    ? SEND_REFUSALS[reason](details)
    : null
}

export const sendRefusalStore = proxy<{ byChat: Record<string, SendRefusal> }>({ byChat: {} })

export const clearSendRefusal = (chat: Pick<Conversation, 'id'>) => {
  delete sendRefusalStore.byChat[chat.id]
}
