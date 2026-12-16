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

import type { AgentWorkspace } from '@/types/entity/agentWorkspace'

/**
 * Whether the session of a workspace's conversation takes workspace files, from the workspace lookup
 * response. The only code that names the `supports_files` field of a workspace; `undefined` when the
 * response is absent or does not carry a boolean.
 */
export const workspaceSupportsFiles = (
  workspace: AgentWorkspace | null | undefined
): boolean | undefined => {
  const supportsFiles = workspace?.supports_files
  return typeof supportsFiles === 'boolean' ? supportsFiles : undefined
}
