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

/**
 * Rejections arrive as an Error or as the API's Response carrying the parsed backend error, whose
 * `message` is a fixed title and whose text `details` give the reason.
 */
export const cohortErrorMessage = (error: unknown, fallback: string): string => {
  const { message, details } =
    (error as { parsedError?: { message?: string; details?: unknown } } | null)?.parsedError ?? {}
  if (message) {
    const hasReason = typeof details === 'string' && details !== '' && details !== message
    return hasReason ? `${message}: ${details}` : message
  }
  return error instanceof Error && error.message ? error.message : fallback
}
