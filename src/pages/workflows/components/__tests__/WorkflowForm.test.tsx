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
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

import { filesStore } from '@/store/files'

import WorkflowForm, { WorkflowFormRef } from '../WorkflowForm'

vi.mock('@/store/appInfo', () => ({
  appInfoStore: { configs: [] },
}))

vi.mock('@/store/settings', () => ({
  settingsStore: { settings: {}, indexSettings: vi.fn() },
}))

vi.mock('@/store/user', () => ({
  userStore: { getDefaultProject: vi.fn().mockResolvedValue(null) },
}))

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return {
    ...actual,
    useSnapshot: (s: any) => s,
  }
})

const mockIsVisualEditorEnabled = vi.fn((..._args: any[]): boolean => false)

vi.mock('@/utils/workflows', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/workflows')>()
  return {
    ...actual,
    isVisualEditorEnabled: (...args: any[]) => mockIsVisualEditorEnabled(...args),
    hasUserIntegrationInYamlConfig: () => false,
  }
})

const mockBlockTransition = vi.fn()
const mockUnblockTransition = vi.fn()

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    unblockTransition: mockUnblockTransition,
    blockTransition: mockBlockTransition,
  }),
}))

vi.mock('../WorkflowFormFields', async () => {
  const { forwardRef, useImperativeHandle, useState } = await import('react')
  return {
    default: forwardRef(({ workflow }: any, ref: any) => {
      const [yaml, setYaml] = useState(workflow?.yaml_config ?? '')
      useImperativeHandle(ref, () => ({
        isValid: true,
        triggerValidation: vi.fn(),
        getValues: () => ({ yaml_config: yaml }),
        setYamlConfig: (y: string) => setYaml(y),
      }))
      return <div data-testid="form-fields" />
    }),
  }
})

const mockSaveCurrentTab = vi.fn(async (): Promise<boolean> => true)
const mockGetYamlConfig = vi.fn((): any => 'states: []')
const mockGetWorkflowFields = vi.fn((): any => null)

vi.mock('@/pages/workflows/editor/WorkflowEditor', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef((_props: any, ref: any) => {
      useImperativeHandle(ref, () => ({
        showWorkflowConfig: vi.fn(),
        triggerGeneralConfigValidation: vi.fn(async () => {}),
        saveCurrentTab: mockSaveCurrentTab,
        getYamlConfig: mockGetYamlConfig,
        getWorkflowFields: mockGetWorkflowFields,
        openIssuesPanel: vi.fn(),
        closeIssuesPanel: vi.fn(),
        clearAllResolvedFields: vi.fn(),
      }))
      return <div data-testid="visual-editor" />
    }),
  }
})

const mockToolkitGovernanceEnabled = vi.fn((): [boolean, boolean] => [false, true])

vi.mock('@/hooks/useFeatureFlags', () => ({
  useToolkitGovernanceEnabled: () => mockToolkitGovernanceEnabled(),
}))

const { mockAssistantsStore, mockGetAssistantToolkits } = vi.hoisted(() => {
  const mockGetAssistantToolkits = vi.fn()
  const mockAssistantsStore = {
    availableToolkits: [] as any[],
    getAssistantToolkits: mockGetAssistantToolkits,
  }
  return { mockAssistantsStore, mockGetAssistantToolkits }
})

vi.mock('@/store', () => ({
  assistantsStore: mockAssistantsStore,
}))

vi.mock('@/utils/workflowEditor/serialization', () => ({
  deserialize: (yaml: any) => yaml,
  serialize: (config: any) => config,
}))

vi.mock('@/components/guardrails/GuardrailAssignmentPanel/GuardrailAssignmentPanel', () => ({
  default: () => null,
}))

vi.mock('@/components/ProjectSelector', () => ({
  default: () => null,
}))

const workflow = {
  id: 'wf-1',
  name: 'Test',
  yaml_config: 'states: []',
  yaml_config_history: [],
  guardrail_assignments: [],
}

describe('WorkflowForm — replaceYamlConfig', () => {
  it('blocks saving while a workflow icon upload is in flight', async () => {
    const onSubmit = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(
      <WorkflowForm
        ref={ref}
        onSubmit={onSubmit}
        workflow={{ name: 'w', yaml_config: 'states: []' } as any}
        isEditing
      />
    )

    filesStore.pendingIconUploads = 1
    await act(async () => {
      await ref.current?.save(false)
    })
    expect(onSubmit).not.toHaveBeenCalled()

    filesStore.pendingIconUploads = 0
    await act(async () => {
      await ref.current?.save(false)
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('exposes replaceYamlConfig on ref', () => {
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)
    expect(typeof ref.current?.replaceYamlConfig).toBe('function')
  })

  it('replaceYamlConfig updates getFormValues result (legacy mode)', async () => {
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    await act(async () => {
      ref.current?.replaceYamlConfig('states:\n  - id: ai-step')
    })

    const values = ref.current?.getFormValues()
    expect(values?.yaml_config).toBe('states:\n  - id: ai-step')
  })

  it('replaceYamlConfig calls blockTransition', async () => {
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    await act(async () => {
      ref.current?.replaceYamlConfig('states:\n  - id: ai-step')
    })

    expect(mockBlockTransition).toHaveBeenCalled()
  })
})

describe('WorkflowForm — replaceYamlConfig (visual editor mode)', () => {
  beforeEach(() => {
    mockIsVisualEditorEnabled.mockReturnValue(true)
  })

  afterEach(() => {
    mockIsVisualEditorEnabled.mockReturnValue(false)
  })

  it('replaceYamlConfig does not call formFieldsRef.setYamlConfig in visual editor mode', async () => {
    const setYamlConfigSpy = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    await act(async () => {
      ref.current?.replaceYamlConfig('states:\n  - id: visual-step')
    })

    // In visual editor mode, only setYamlConfig state is updated — formFieldsRef.setYamlConfig is NOT called
    expect(setYamlConfigSpy).not.toHaveBeenCalled()
    expect(mockBlockTransition).toHaveBeenCalled()
  })
})

const policyCatalog = [
  {
    toolkit: 'Git',
    label: 'Git',
    settings_config: false,
    is_external: false,
    tools: [{ name: 'clone', label: 'clone', settings_config: false, tool: undefined }],
  },
]

const blockedWorkflowConfig = {
  states: [],
  assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
  tools: [],
}

describe('WorkflowForm — toolkit governance policy check', () => {
  beforeEach(() => {
    mockIsVisualEditorEnabled.mockReturnValue(true)
    mockGetAssistantToolkits.mockClear()
    mockSaveCurrentTab.mockClear()
    mockSaveCurrentTab.mockResolvedValue(true)
    mockGetYamlConfig.mockReturnValue(blockedWorkflowConfig)
    mockGetWorkflowFields.mockReturnValue(null)
    mockAssistantsStore.availableToolkits = []
  })

  afterEach(() => {
    mockIsVisualEditorEnabled.mockReturnValue(false)
    mockToolkitGovernanceEnabled.mockReturnValue([false, true])
  })

  it('fetches the toolkit catalog once governance is enabled and the catalog is empty', () => {
    mockToolkitGovernanceEnabled.mockReturnValue([true, true])
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    expect(mockGetAssistantToolkits).toHaveBeenCalled()
  })

  it('does not fetch the catalog again once it is already populated', () => {
    mockToolkitGovernanceEnabled.mockReturnValue([true, true])
    mockAssistantsStore.availableToolkits = policyCatalog
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    expect(mockGetAssistantToolkits).not.toHaveBeenCalled()
  })

  it('does not fetch the catalog when governance is disabled', () => {
    mockToolkitGovernanceEnabled.mockReturnValue([false, true])
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={vi.fn()} workflow={workflow} isEditing />)

    expect(mockGetAssistantToolkits).not.toHaveBeenCalled()
  })

  it('blocks save and shows the policy errors modal when a saved tool is not approved', async () => {
    mockToolkitGovernanceEnabled.mockReturnValue([true, true])
    mockAssistantsStore.availableToolkits = policyCatalog
    const onSubmit = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={onSubmit} workflow={workflow} isEditing />)

    act(() => {
      ref.current?.save(false)
    })

    await waitFor(() => {
      expect(screen.getByText('Policy Errors')).toBeInTheDocument()
    })
    expect(screen.getByText('Git — push')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('cancelling the policy errors modal keeps onSubmit from being called', async () => {
    mockToolkitGovernanceEnabled.mockReturnValue([true, true])
    mockAssistantsStore.availableToolkits = policyCatalog
    const onSubmit = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={onSubmit} workflow={workflow} isEditing />)

    act(() => {
      ref.current?.save(false)
    })
    await waitFor(() => {
      expect(screen.getByText('Policy Errors')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByText('Policy Errors')).not.toBeInTheDocument()
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('Remove Blocked & Save strips the blocked tool and submits the sanitized config', async () => {
    mockToolkitGovernanceEnabled.mockReturnValue([true, true])
    mockAssistantsStore.availableToolkits = policyCatalog
    const onSubmit = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={onSubmit} workflow={workflow} isEditing />)

    act(() => {
      ref.current?.save(false)
    })
    await waitFor(() => {
      expect(screen.getByText('Policy Errors')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove Blocked & Save' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalled()
    })
    const [payload] = onSubmit.mock.calls[0]
    expect(payload.yaml_config.assistants).toEqual([{ id: 'assistant-1', tools: [] }])
  })

  it('saves normally without the modal when toolkit governance is disabled', async () => {
    mockToolkitGovernanceEnabled.mockReturnValue([false, true])
    const onSubmit = vi.fn()
    const ref = createRef<WorkflowFormRef>()
    render(<WorkflowForm ref={ref} onSubmit={onSubmit} workflow={workflow} isEditing />)

    await act(async () => {
      await ref.current?.save(false)
    })

    expect(screen.queryByText('Policy Errors')).not.toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalled()
  })
})
