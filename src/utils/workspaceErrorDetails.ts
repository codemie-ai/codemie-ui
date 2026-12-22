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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const detailsOf = (value: unknown): Record<string, unknown> | undefined =>
  isRecord(value) && isRecord(value.details) ? value.details : undefined

/**
 * The `details` object of a failed request answered with `status`. The backend's body reaches us on
 * three paths (`error.details`, `error.error.details`, `error.parsedError.details`), so every reader of
 * a refusal goes through here instead of reading one of them.
 */
export const workspaceErrorDetails = (
  error: unknown,
  status: number
): Record<string, unknown> | undefined =>
  isRecord(error) && error.status === status
    ? detailsOf(error) ?? detailsOf(error.error) ?? detailsOf(error.parsedError)
    : undefined

/** The status each typed refusal code of a CodeMinion chat arrives with */
const TYPED_REFUSAL_STATUS: Record<string, number> = {
  model_not_allowed: 422,
  stale_after_reset: 409,
}

/** A tab that outlived a reset sent, decided or answered on the old session */
export const STALE_AFTER_RESET = 'stale_after_reset'

export interface TypedRefusal {
  code: string
  /** The backend's `message`, unchanged */
  text: string
}

/**
 * The one reader for typed refusals (`details.reason` plus the backend's `message`): the code must be listed
 * with the status the error carries. A new code adds a row to TYPED_REFUSAL_STATUS.
 */
export const typedRefusal = (error: unknown): TypedRefusal | null => {
  if (!isRecord(error)) return null
  const { status } = error
  if (typeof status !== 'number') return null
  const details = workspaceErrorDetails(error, status)
  // The backend names the code `details.reason` and sends the text as the error's own `message`
  const code = details?.reason
  const message =
    (isRecord(error.parsedError) ? error.parsedError.message : undefined) ??
    (isRecord(error.error) ? error.error.message : undefined)
  if (typeof code !== 'string' || !Object.hasOwn(TYPED_REFUSAL_STATUS, code)) return null
  if (TYPED_REFUSAL_STATUS[code] !== status || typeof message !== 'string' || !message) return null
  return { code, text: message }
}
