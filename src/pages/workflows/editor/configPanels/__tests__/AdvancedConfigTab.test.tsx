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
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { selectDropdownOption } from '@/test-utils/component-interactions'
import type { WorkflowConfiguration } from '@/types/workflowEditor/configuration'
import { updateAdvancedConfig } from '@/utils/workflowEditor/actions/config/updateAdvancedConfig'

import AdvancedConfigTab, { AdvancedConfigTabRef } from '../AdvancedConfigTab'

// --- Mocks ---

const {
  mockUseSubWorkflowEnabled,
  mockUseWorkflowContractsEnabled,
  mockUseWorkflowContractRuntimeChecksEnabled,
  mockWorkflowContextValue,
  headroomFlag,
} = vi.hoisted(() => ({
  headroomFlag: { enabled: false },
  mockUseSubWorkflowEnabled: vi.fn(),
  mockUseWorkflowContractsEnabled: vi.fn(() => [true, true]),
  mockUseWorkflowContractRuntimeChecksEnabled: vi.fn(() => [false, true]),
  mockWorkflowContextValue: {
    activeIssue: null as { path: string } | null,
    getIssueField: vi.fn().mockReturnValue(null),
    getMcpIssue: vi.fn().mockReturnValue(null),
    markIssueDirty: vi.fn(),
  },
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useSubWorkflowEnabled: mockUseSubWorkflowEnabled,
  useWorkflowContractsEnabled: mockUseWorkflowContractsEnabled,
  useWorkflowContractRuntimeChecksEnabled: mockUseWorkflowContractRuntimeChecksEnabled,
  useHeadroomEnabled: () => headroomFlag.enabled,
}))

vi.mock('../../hooks/useWorkflowContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useWorkflowContext')>()
  return {
    ...actual,
    useWorkflowContext: vi.fn().mockReturnValue(mockWorkflowContextValue),
  }
})

vi.mock('../components/ConfigAccordion', () => ({
  default: ({
    children,
    title,
    expanded,
  }: {
    children: React.ReactNode
    title: string
    expanded?: boolean
  }) => (
    <div data-testid={`accordion-${title}`} data-expanded={String(expanded ?? false)}>
      {children}
    </div>
  ),
}))

// --- Fixtures ---

const emptyConfig: WorkflowConfiguration = { states: [] }

const defaultProps = {
  config: emptyConfig,
  workflow: undefined,
  onConfigChange: vi.fn(),
  onClose: vi.fn(),
}

// --- Tests ---

describe('AdvancedConfigTab — Sub-workflow section', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
  })

  it('does not render sub-workflow section when flag is off', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.queryByTestId('accordion-Sub-workflow')).toBeNull()
  })

  it('does not render sub-workflow section while flag is still loading', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, false])
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.queryByTestId('accordion-Sub-workflow')).toBeNull()
  })

  it('renders sub-workflow section when flag is on and loaded', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, true])
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.getByTestId('accordion-Sub-workflow')).toBeDefined()
  })

  it('renders max_nesting_level input when flag is on', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, true])
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.getByRole('spinbutton', { name: /^max nesting level/i })).toBeDefined()
  })

  it('does not render pool sizing fields', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, true])
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.queryByRole('switch', { name: /enable pool/i })).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: /^min size/i })).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: /^max size/i })).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: /^refill interval/i })).toBeNull()
  })

  it('form is not dirty on initial render', () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, true])
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} ref={ref} />)
    expect(ref.current?.isDirty()).toBe(false)
  })

  it('auto-expands sub-workflow accordion when activeIssue path is max_nesting_level', async () => {
    mockUseSubWorkflowEnabled.mockReturnValue([true, true])
    mockWorkflowContextValue.activeIssue = { path: 'max_nesting_level' }
    render(<AdvancedConfigTab {...defaultProps} />)
    await waitFor(() => {
      expect(screen.getByTestId('accordion-Sub-workflow').getAttribute('data-expanded')).toBe(
        'true'
      )
    })
  })
})

const WORKFLOW_MAX_ATTEMPTS_HINT =
  'Total number of attempts, including the first execution (not the number of retries). 1 means run once with no retries. Leave empty to use the server default (10). Must be a positive integer. Maximum: 100.'

describe('AdvancedConfigTab — Retry Policy Max Attempts default', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
  })

  it('shows the backend default as the Max Attempts placeholder when unset', () => {
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.getByRole('spinbutton', { name: /^max attempts/i })).toHaveAttribute(
      'placeholder',
      '10'
    )
  })

  it('explains total attempts and the server default in the Max Attempts hint', () => {
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(screen.getByText(WORKFLOW_MAX_ATTEMPTS_HINT)).toBeDefined()
  })
})

describe('AdvancedConfigTab — contract defaults', () => {
  const lastSaved = () => {
    const { calls } = defaultProps.onConfigChange.mock
    return calls[calls.length - 1][0] as Partial<WorkflowConfiguration>
  }
  const modeLabel = () => document.querySelector<HTMLElement>('.p-dropdown-label')

  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
    mockUseWorkflowContractsEnabled.mockReturnValue([true, true])
    mockUseWorkflowContractRuntimeChecksEnabled.mockReturnValue([false, true])
  })

  it('hides the Contracts accordion while workflow contracts are disabled', () => {
    mockUseWorkflowContractsEnabled.mockReturnValue([false, true])

    render(<AdvancedConfigTab {...defaultProps} />)

    expect(screen.queryByTestId('accordion-Contracts')).not.toBeInTheDocument()
    expect(screen.queryByText('Save validation')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('switch', { name: /require input contracts/i })
    ).not.toBeInTheDocument()
  })

  it('renders the workflow-level mode select under its own id', () => {
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(document.querySelector('#workflow_validation_mode_select')).not.toBeNull()
  })

  it('shows the unset mode as "Default (warn)" and the switch off', () => {
    render(<AdvancedConfigTab {...defaultProps} />)
    expect(modeLabel()?.textContent).toBe('Default (warn)')
    expect(screen.getByRole('switch', { name: /require input contracts/i })).not.toBeChecked()
  })

  it('writes validation and require_input_contracts through the save', async () => {
    const user = userEvent.setup()
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} ref={ref} />)

    await selectDropdownOption('Save validation', 'strict', { user })
    fireEvent.click(screen.getByRole('switch', { name: /require input contracts/i }))

    expect(ref.current?.isDirty()).toBe(true)
    await act(async () => {
      await ref.current?.save()
    })

    const merged = updateAdvancedConfig(emptyConfig, lastSaved()).config
    expect(merged.save_validation).toBe('strict')
    expect(merged.require_input_contracts).toBe(true)
  })

  it('persists: a saved config reloads into the dropdown and the switch', () => {
    const ref = createRef<AdvancedConfigTabRef>()
    render(
      <AdvancedConfigTab
        {...defaultProps}
        ref={ref}
        config={{ states: [], save_validation: 'strict', require_input_contracts: true }}
      />
    )
    expect(modeLabel()?.textContent).toBe('strict')
    expect(screen.getByRole('switch', { name: /require input contracts/i })).toBeChecked()
    expect(ref.current?.isDirty()).toBe(false)
  })

  it('removes both keys from the merged config when they are reset to unset', async () => {
    const user = userEvent.setup()
    const ref = createRef<AdvancedConfigTabRef>()
    const config: WorkflowConfiguration = {
      states: [],
      save_validation: 'strict',
      require_input_contracts: true,
    }
    render(<AdvancedConfigTab {...defaultProps} ref={ref} config={config} />)

    await selectDropdownOption('Save validation', 'Default (warn)', { user })
    fireEvent.click(screen.getByRole('switch', { name: /require input contracts/i }))
    await act(async () => {
      await ref.current?.save()
    })

    const merged = updateAdvancedConfig(config, lastSaved()).config
    expect(merged).not.toHaveProperty('save_validation')
    expect(merged).not.toHaveProperty('require_input_contracts')
  })

  it('leaves both keys out of an untouched save', async () => {
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} ref={ref} />)
    await act(async () => {
      await ref.current?.save()
    })
    const merged = updateAdvancedConfig(emptyConfig, lastSaved()).config
    expect(merged).not.toHaveProperty('save_validation')
    expect(merged).not.toHaveProperty('require_input_contracts')
  })

  it.each(['save_validation', 'runtime_validation', 'require_input_contracts'])(
    'auto-expands the contracts accordion when activeIssue path is %s',
    async (path) => {
      mockWorkflowContextValue.activeIssue = { path }
      render(<AdvancedConfigTab {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByTestId('accordion-Contracts').getAttribute('data-expanded')).toBe('true')
      })
    }
  )
})

describe('AdvancedConfigTab — Headroom save and dirty paths', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
    mockUseWorkflowContractsEnabled.mockReturnValue([true, true])
  })

  it('carries headroom in onConfigChange and tracks dirty state when the flag is on', async () => {
    headroomFlag.enabled = true
    const onConfigChange = vi.fn()
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} onConfigChange={onConfigChange} ref={ref} />)
    expect(ref.current?.isDirty()).toBe(false)

    fireEvent.click(screen.getByLabelText('Enable context compression'))

    await waitFor(() => expect(ref.current?.isDirty()).toBe(true))
    await ref.current?.save()
    expect(onConfigChange).toHaveBeenCalledWith(
      expect.objectContaining({ headroom: expect.objectContaining({ enabled: true }) })
    )
  })

  it('preserves an existing headroom block when the flag is off', async () => {
    headroomFlag.enabled = false
    const onConfigChange = vi.fn()
    const ref = createRef<AdvancedConfigTabRef>()
    const config = { states: [], headroom: { enabled: true } } as WorkflowConfiguration
    render(
      <AdvancedConfigTab
        {...defaultProps}
        config={config}
        onConfigChange={onConfigChange}
        ref={ref}
      />
    )

    expect(ref.current?.isDirty()).toBe(false)
    await ref.current?.save()
    expect(onConfigChange).toHaveBeenCalledWith(
      expect.objectContaining({ headroom: { enabled: true } })
    )
  })
})

describe('AdvancedConfigTab — runtime validation', () => {
  const lastSaved = () => {
    const { calls } = defaultProps.onConfigChange.mock
    return calls[calls.length - 1][0] as Partial<WorkflowConfiguration>
  }
  const runtimeLabel = () =>
    document.querySelector<HTMLElement>('#workflow_runtime_validation_select .p-dropdown-label')
  const save = async (ref: React.RefObject<AdvancedConfigTabRef | null>) => {
    await act(async () => {
      await ref.current?.save()
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
    mockUseWorkflowContractsEnabled.mockReturnValue([true, true])
    mockUseWorkflowContractRuntimeChecksEnabled.mockReturnValue([true, true])
  })

  it('is hidden while runtime checks are disabled on the platform', () => {
    mockUseWorkflowContractRuntimeChecksEnabled.mockReturnValue([false, true])
    render(<AdvancedConfigTab {...defaultProps} />)

    expect(screen.getByText('Save validation')).toBeInTheDocument()
    expect(screen.queryByText('Runtime validation')).not.toBeInTheDocument()
  })

  it('shows the unset mode as "Default (warn)" next to save validation', () => {
    render(<AdvancedConfigTab {...defaultProps} />)

    expect(screen.getByText('Save validation')).toBeInTheDocument()
    expect(runtimeLabel()?.textContent).toBe('Default (warn)')
  })

  it('linking off: the Contracts section holds only runtime validation', () => {
    mockUseWorkflowContractsEnabled.mockReturnValue([false, true])
    render(<AdvancedConfigTab {...defaultProps} />)

    expect(screen.getByTestId('accordion-Contracts')).toBeInTheDocument()
    expect(screen.getByText('Runtime validation')).toBeInTheDocument()
    expect(screen.queryByText('Save validation')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('switch', { name: /require input contracts/i })
    ).not.toBeInTheDocument()
  })

  it('explains runtime validation for a run only', () => {
    render(<AdvancedConfigTab {...defaultProps} />)
    const hints = screen
      .getAllByRole('button', { name: 'More information' })
      .map((b) => b.getAttribute('data-tooltip-content') ?? '')
    const runtimeHint = hints.find((h) => h.startsWith('Workflow-level runtime validation'))
    const saveHint = hints.find((h) => h.startsWith('Workflow-level save validation'))

    expect(runtimeHint).toContain(
      '- warn: a failed check is recorded as a finding and the node continues.'
    )
    expect(runtimeHint).toContain('- strict: the node fails and is not retried.')
    expect(runtimeHint).not.toMatch(/save|platform/i)
    expect(saveHint).not.toMatch(/run/i)
  })

  it('writes runtime_validation through the save and omits it again when reset to the default', async () => {
    const user = userEvent.setup()
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} ref={ref} />)

    await selectDropdownOption('Runtime validation', 'strict', { user })
    await save(ref)
    const merged = updateAdvancedConfig(emptyConfig, lastSaved()).config
    expect(merged.runtime_validation).toBe('strict')
    expect(merged).not.toHaveProperty('save_validation')

    await selectDropdownOption('Runtime validation', 'Default (warn)', { user })
    await save(ref)
    expect(updateAdvancedConfig(merged, lastSaved()).config).not.toHaveProperty(
      'runtime_validation'
    )
  })

  it('keeps a stored runtime_validation while runtime checks are disabled', async () => {
    mockUseWorkflowContractRuntimeChecksEnabled.mockReturnValue([false, true])
    const ref = createRef<AdvancedConfigTabRef>()
    const config: WorkflowConfiguration = { states: [], runtime_validation: 'strict' }
    render(<AdvancedConfigTab {...defaultProps} ref={ref} config={config} />)

    await save(ref)

    expect(updateAdvancedConfig(config, lastSaved()).config.runtime_validation).toBe('strict')
  })

  it('an invalid runtime_validation from YAML does not block the save while its control is hidden', async () => {
    mockUseWorkflowContractRuntimeChecksEnabled.mockReturnValue([false, true])
    const ref = createRef<AdvancedConfigTabRef>()
    const config = { states: [], runtime_validation: 'loud' } as unknown as WorkflowConfiguration
    render(<AdvancedConfigTab {...defaultProps} ref={ref} config={config} />)

    let saved: boolean | undefined
    await act(async () => {
      saved = await ref.current?.save()
    })

    expect(saved).toBe(true)
  })

  it('linking off: an invalid runtime_validation is still checked while its control is shown', async () => {
    mockUseWorkflowContractsEnabled.mockReturnValue([false, true])
    const ref = createRef<AdvancedConfigTabRef>()
    const config = { states: [], runtime_validation: 'loud' } as unknown as WorkflowConfiguration
    render(<AdvancedConfigTab {...defaultProps} ref={ref} config={config} />)

    let saved: boolean | undefined
    await act(async () => {
      saved = await ref.current?.save()
    })

    expect(saved).toBe(false)
  })
})

describe('AdvancedConfigTab — Retry Policy clear', () => {
  const FIELDS = [
    [/^max attempts/i, 'max_attempts'],
    [/^initial interval/i, 'initial_interval'],
    [/^max interval/i, 'max_interval'],
    [/^backoff factor/i, 'backoff_factor'],
  ] as const
  const SAVED = { max_attempts: 5, initial_interval: 2, max_interval: 40, backoff_factor: 3 }

  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkflowContextValue.activeIssue = null
    mockUseSubWorkflowEnabled.mockReturnValue([false, true])
  })

  const mergedAfterSave = async (
    config: WorkflowConfiguration,
    ref: React.RefObject<AdvancedConfigTabRef | null>
  ) => {
    await act(async () => {
      await ref.current!.save()
    })
    return updateAdvancedConfig(config, defaultProps.onConfigChange.mock.calls[0][0]).config
  }

  it.each(FIELDS)('removes only the cleared key (%s) from the merged config', async (name, key) => {
    const config: WorkflowConfiguration = { states: [], retry_policy: { ...SAVED } }
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} config={config} ref={ref} />)
    await userEvent.clear(screen.getByRole('spinbutton', { name }))
    const { [key]: _removed, ...rest } = SAVED
    expect((await mergedAfterSave(config, ref)).retry_policy).toEqual(rest)
  })

  it('removes retry_policy from the merged config when every field is cleared', async () => {
    const config: WorkflowConfiguration = { states: [], retry_policy: { max_attempts: 5 } }
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} config={config} ref={ref} />)
    await userEvent.clear(screen.getByRole('spinbutton', { name: /^max attempts/i }))
    const merged = await mergedAfterSave(config, ref)
    expect(merged).not.toHaveProperty('retry_policy')
  })

  it('is not dirty after set-then-clear on a field that was empty at mount', async () => {
    const ref = createRef<AdvancedConfigTabRef>()
    render(<AdvancedConfigTab {...defaultProps} ref={ref} />)
    const input = screen.getByRole('spinbutton', { name: /^max attempts/i })
    await userEvent.type(input, '3')
    expect(ref.current!.isDirty()).toBe(true)
    await userEvent.clear(input)
    expect(ref.current!.isDirty()).toBe(false)
  })

  it('does not revive a cleared value from the stale workflow prop after save', () => {
    const config: WorkflowConfiguration = { states: [], max_concurrency: 4 }
    render(
      <AdvancedConfigTab
        {...defaultProps}
        config={config}
        workflow={{ retry_policy: { max_attempts: 5 } }}
      />
    )
    expect(screen.getByRole('spinbutton', { name: /^max attempts/i })).toHaveValue(null)
  })

  it('keeps a saved marker after clearing the only retry key, so the workflow fallback stays off', async () => {
    const config: WorkflowConfiguration = { states: [], retry_policy: { max_attempts: 5 } }
    const ref = createRef<AdvancedConfigTabRef>()
    const { unmount } = render(<AdvancedConfigTab {...defaultProps} config={config} ref={ref} />)
    await userEvent.clear(screen.getByRole('spinbutton', { name: /^max attempts/i }))
    const merged = await mergedAfterSave(config, ref)
    unmount()
    expect(merged.enable_summarization_node).toBeDefined()
    render(
      <AdvancedConfigTab
        {...defaultProps}
        config={merged}
        workflow={{ retry_policy: { max_attempts: 5 } }}
      />
    )
    expect(screen.getByRole('spinbutton', { name: /^max attempts/i })).toHaveValue(null)
  })
})
