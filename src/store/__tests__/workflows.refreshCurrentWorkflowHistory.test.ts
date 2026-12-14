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

import { afterEach, describe, expect, it, vi } from 'vitest'

import { workflowsStore } from '../workflows'

describe('workflowsStore.refreshCurrentWorkflowHistory', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    workflowsStore.currentWorkflow = null as any
  })

  it('copies the saved conversation starters with the history and start hint', async () => {
    workflowsStore.currentWorkflow = {
      id: 'wf-1',
      name: 'wf',
      start_hint: 'old hint',
      conversation_starters: ['Old starter'],
      yaml_config_history: [],
    } as any
    vi.spyOn(workflowsStore, 'getWorkflow').mockResolvedValue({
      id: 'wf-1',
      start_hint: 'new hint',
      conversation_starters: ['New starter'],
      yaml_config_history: [{ id: 'h1' }],
    } as any)

    await workflowsStore.refreshCurrentWorkflowHistory('wf-1')

    expect(workflowsStore.currentWorkflow).toMatchObject({
      name: 'wf',
      start_hint: 'new hint',
      conversation_starters: ['New starter'],
      yaml_config_history: [{ id: 'h1' }],
    })
  })

  it('leaves a different current workflow untouched', async () => {
    workflowsStore.currentWorkflow = { id: 'wf-2', conversation_starters: ['Keep'] } as any
    vi.spyOn(workflowsStore, 'getWorkflow').mockResolvedValue({
      id: 'wf-1',
      conversation_starters: ['Other'],
    } as any)

    await workflowsStore.refreshCurrentWorkflowHistory('wf-1')

    expect(workflowsStore.currentWorkflow?.conversation_starters).toEqual(['Keep'])
  })
})
