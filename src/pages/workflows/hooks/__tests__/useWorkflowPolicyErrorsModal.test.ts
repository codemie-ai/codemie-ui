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

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'
import { WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import { useWorkflowPolicyErrorsModal } from '../useWorkflowPolicyErrorsModal'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
  tool: undefined,
})

const toolkit = (id: string, tools: string[]): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: false,
  tools: tools.map(tool),
})

const catalog = [toolkit('Git', ['clone'])]

describe('useWorkflowPolicyErrorsModal', () => {
  it('resolves immediately with the same config when disabled', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: false })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    const resolved = await result.current.resolveWorkflowPolicyErrors(config)

    expect(resolved).toBe(config)
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('resolves immediately when nothing in the workflow is blocked', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'clone', toolkit: 'Git' }] }],
      tools: [],
    }

    const resolved = await result.current.resolveWorkflowPolicyErrors(config)

    expect(resolved).toBe(config)
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('opens the modal with a fixable item and canAutoFix true for an assistant-embedded tool', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    let settled = false
    act(() => {
      result.current.resolveWorkflowPolicyErrors(config).then(() => {
        settled = true
      })
    })

    expect(result.current.policyErrorsState.isModalVisible).toBe(true)
    expect(result.current.policyErrorsState.canAutoFix).toBe(true)
    expect(result.current.policyErrorsState.blockedItems).toHaveLength(1)
    expect(settled).toBe(false)
  })

  it('opens the modal with canAutoFix false when a standalone tool node is blocked', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool', toolkit: 'Jira' }],
    }

    act(() => {
      result.current.resolveWorkflowPolicyErrors(config)
    })

    expect(result.current.policyErrorsState.canAutoFix).toBe(false)
    expect(result.current.policyErrorsState.blockedItems).toEqual([
      {
        toolkitId: 'Jira',
        toolkitLabel: 'Jira',
        reason: "Toolkit 'Jira' is not approved by platform policy.",
        fixable: false,
        toolId: 'tool-1',
      },
    ])
  })

  it('resolves with null and closes the modal on cancel', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    let pending!: Promise<WorkflowConfiguration | null>
    act(() => {
      pending = result.current.resolveWorkflowPolicyErrors(config)
    })
    act(() => {
      result.current.handleCancelPolicyErrors()
    })

    expect(await pending).toBeNull()
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('strips the blocked tool from its assistant and resolves with the sanitized config on remove-and-save', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    let pending!: Promise<WorkflowConfiguration | null>
    act(() => {
      pending = result.current.resolveWorkflowPolicyErrors(config)
    })
    act(() => {
      result.current.handleRemoveBlockedAndSave()
    })

    const resolved = await pending
    expect(resolved?.assistants).toEqual([{ id: 'assistant-1', tools: [] }])
    expect(result.current.policyErrorsState.isModalVisible).toBe(false)
  })

  it('ignores remove-and-save when an unfixable item is present', async () => {
    const { result } = renderHook(() =>
      useWorkflowPolicyErrorsModal({ catalog, settings: {}, enabled: true })
    )
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool', toolkit: 'Jira' }],
    }

    let settled = false
    act(() => {
      result.current.resolveWorkflowPolicyErrors(config).then(() => {
        settled = true
      })
    })
    act(() => {
      result.current.handleRemoveBlockedAndSave()
    })

    expect(settled).toBe(false)
    expect(result.current.policyErrorsState.isModalVisible).toBe(true)
  })
})
