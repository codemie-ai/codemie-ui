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
