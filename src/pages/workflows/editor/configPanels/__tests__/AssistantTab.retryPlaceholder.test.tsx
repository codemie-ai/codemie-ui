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

import { render } from '@testing-library/react'
import {
  forwardRef,
  useImperativeHandle,
  type ComponentProps,
  type ComponentPropsWithoutRef,
} from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import type { WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import AssistantTab from '../AssistantTab'

import type CommonStateFields from '../CommonStateFields'
import type { CommonStateFieldsRef } from '../CommonStateFields'
import type AssistantSelector from '../components/AssistantSelector'
import type { AssistantSelectorRef } from '../components/AssistantSelector'
import type ConfigAccordion from '../components/ConfigAccordion'
import type { VirtualAssistantFormRef } from '../components/VirtualAssistantForm'

const captured = vi.hoisted(() => ({ props: [] as ComponentProps<typeof CommonStateFields>[] }))

vi.mock('../../utils/visualEditorFieldRegistry', () => ({ registerFields: vi.fn() }))

vi.mock('../../hooks/useWorkflowContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useWorkflowContext')>()
  return {
    ...actual,
    useWorkflowContext: vi.fn().mockReturnValue({
      getIssueField: vi.fn().mockReturnValue({
        ref: { current: null },
        fieldError: undefined,
        onChange: vi.fn(),
      }),
      markIssueDirty: vi.fn(),
      issues: [],
    }),
  }
})

vi.mock('../CommonStateFields', () => ({
  default: forwardRef<CommonStateFieldsRef, ComponentPropsWithoutRef<typeof CommonStateFields>>(
    (props, ref) => {
      captured.props.push(props)
      useImperativeHandle(ref, () => ({
        validate: () => Promise.resolve(true),
        getValues: () => ({ id: 'state-1' }),
        isDirty: () => false,
        reset: vi.fn(),
      }))
      return <div data-testid="common-state-fields" />
    }
  ),
}))

vi.mock('../components/VirtualAssistantForm', () => ({
  default: forwardRef<VirtualAssistantFormRef>((_props, ref) => {
    useImperativeHandle(ref, () => ({
      validate: () => Promise.resolve(true),
      getValues: () => ({} as ReturnType<VirtualAssistantFormRef['getValues']>),
      isDirty: () => false,
      setAIGeneratedFields: vi.fn(),
      reset: vi.fn(),
    }))
    return <div data-testid="virtual-assistant-form" />
  }),
}))

vi.mock('../components/AssistantSelector', () => ({
  default: forwardRef<AssistantSelectorRef, ComponentPropsWithoutRef<typeof AssistantSelector>>(
    (_props, _ref) => <div data-testid="assistant-selector" />
  ),
}))

vi.mock('../components/ConfigAccordion', () => ({
  default: ({ children }: ComponentProps<typeof ConfigAccordion>) => (
    <div data-testid="config-accordion">{children}</div>
  ),
}))

vi.mock('../components/TabFooter', () => ({
  default: () => <div data-testid="tab-footer" />,
}))

vi.mock('../components/ValidationError', () => ({ default: () => null }))

vi.mock('@/pages/assistants/components/AssistantForm/components/FormGenAIPopup', () => ({
  default: () => <div data-testid="form-genai-popup" />,
}))

vi.mock('@/pages/integrations/components/NewIntegrationPopup', () => ({
  default: () => <div data-testid="new-integration-popup" />,
}))

const buildConfig = (maxAttempts?: number): WorkflowConfiguration => ({
  states: [{ id: 'state-1' } as any],
  ...(maxAttempts ? { retry_policy: { max_attempts: maxAttempts } } : {}),
})

const props = {
  project: 'test-project',
  stateId: 'state-1',
  onConfigChange: vi.fn(),
  onClose: vi.fn(),
  onDelete: vi.fn(),
}

describe('AssistantTab — workflowMaxAttempts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    captured.props.length = 0
  })

  it('passes the applied workflow max attempts to CommonStateFields', () => {
    render(<AssistantTab {...props} config={buildConfig(3)} />)
    expect(captured.props.at(-1)?.workflowMaxAttempts).toBe(3)
  })

  it('passes undefined without a workflow value', () => {
    render(<AssistantTab {...props} config={buildConfig()} />)
    expect(captured.props.at(-1)?.workflowMaxAttempts).toBeUndefined()
  })
})
