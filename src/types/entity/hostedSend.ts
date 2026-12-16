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

// Contract of `POST /hosted-applications/workspace-sends` (EPMCDME-17250).
import { hostedErrorMessage } from '@/store/hostedApplications'

export interface HostedSendRequest {
  conversation_id: string
  /** `file` sends one .html/.htm file; `folder` packs `paths` into a ZIP. */
  mode: 'file' | 'folder'
  /** The folder the paths are relative to; empty for the workspace root. */
  folder: string
  paths: string[]
  /** Exactly one of `app_id` (new version) and `new_app` is set. */
  app_id?: string
  new_app?: { name: string; description: string; project: string }
}

export interface HostedSendResult {
  app_id: string
  /** Selected paths the server left out of the package. */
  excluded?: string[]
}

export interface HostedSendFailure {
  message: string
  /** Set when the server could not remove the application this send created. */
  createdAppId?: string
}

// The backend names a leftover application only in the message, in one of three wordings:
// "...the new application {id} could not be removed..." and "...the application {id} was created..."
// (SEND_CLEANUP_FAILED), and "The application {id} that an earlier attempt of this send created is
// still in your catalog." (appended to the error of a retry, whatever its code).
const LEFTOVER_APP =
  /application ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) (?:could not be removed|was created|that an earlier attempt of this send created is still in your catalog)/i

export function toHostedSendFailure(error: unknown): HostedSendFailure {
  const message = hostedErrorMessage(error)
  return { message, createdAppId: LEFTOVER_APP.exec(message)?.[1] }
}

// Refusals after which the server's record of the send still matters, so a retry must replay its key.
const KEPT_KEY_CODES = new Set(['SEND_IN_PROGRESS', 'SEND_CLEANUP_FAILED'])

/**
 * Whether a failed send keeps its idempotency key: true when the outcome is unknown (no answer came
 * back, or a server error without a code such as a gateway timeout) and for the codes above. Any other
 * coded refusal is definitive: the backend has cancelled the version and removed the new application,
 * so retrying the same payload needs a new key.
 */
export function keepsSendKey(error: unknown): boolean {
  const code = (error as { parsedError?: { details?: { code?: unknown } } } | null)?.parsedError
    ?.details?.code
  if (typeof code === 'string') return KEPT_KEY_CODES.has(code)
  return !(error instanceof Response) || error.status >= 500
}
