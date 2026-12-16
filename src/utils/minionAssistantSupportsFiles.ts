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

/**
 * Whether a minion assistant takes workspace files, from its raw record: an entry of the conversation's
 * `assistant_data` or an assistant detail. The only code that names the `supports_files` field of a
 * minion assistant; `undefined` when the record does not carry a boolean.
 */
export const minionAssistantSupportsFiles = (assistant: unknown): boolean | undefined => {
  const record = typeof assistant === 'object' && assistant !== null ? assistant : {}
  const { supports_files: supportsFiles } = record as { supports_files?: unknown }
  return typeof supportsFiles === 'boolean' ? supportsFiles : undefined
}
