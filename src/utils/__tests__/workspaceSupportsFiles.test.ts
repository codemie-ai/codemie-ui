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

import { describe, expect, it } from 'vitest'

import type { AgentWorkspace } from '@/types/entity/agentWorkspace'

import { workspaceSupportsFiles } from '../workspaceSupportsFiles'

const workspace: AgentWorkspace = {
  id: 'workspace-1',
  conversation_id: 'chat-1',
  user_id: 'user-1',
  status: 'active',
  date: '2026-04-23T10:00:00',
  update_date: '2026-04-23T10:00:00',
}

describe('workspaceSupportsFiles', () => {
  it('returns the boolean the workspace carries, either way', () => {
    expect(workspaceSupportsFiles({ ...workspace, supports_files: true })).toBe(true)
    expect(workspaceSupportsFiles({ ...workspace, supports_files: false })).toBe(false)
  })

  it('returns undefined for a missing input, a missing key or a non-boolean value', () => {
    expect(workspaceSupportsFiles(null)).toBeUndefined()
    expect(workspaceSupportsFiles(undefined)).toBeUndefined()
    expect(workspaceSupportsFiles(workspace)).toBeUndefined()
    expect(
      workspaceSupportsFiles({ ...workspace, supports_files: 1 as unknown as boolean })
    ).toBeUndefined()
  })
})
