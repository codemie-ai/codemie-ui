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

import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ViewWorkflowConfiguration from '../ViewWorkflowConfiguration'
import ViewWorkflowTemplateInfo from '../ViewWorkflowTemplateInfo'

const mockUseGradientsEnabled = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useGradientsEnabled', () => ({ useGradientsEnabled: mockUseGradientsEnabled }))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: true }) }))
vi.mock('@/components/CodeBlock', () => ({ default: () => null }))
vi.mock('@/components/form/InputCopy', () => ({ default: () => null }))
vi.mock('@/components/ZoomableImage', () => ({ default: () => null }))
vi.mock('@/components/guardrails/GuardrailAssignmentsDetails/GuardrailAssignmentsDetails', () => ({
  default: () => null,
}))
vi.mock('@/pages/workflows/editor/WorkflowEditor', () => ({ default: () => null }))
vi.mock('@/utils/api', () => ({ default: { BASE_URL: '', get: vi.fn() } }))

// The glow is the decorative element at the top-left corner of the Overview panel.
const glow = (container: HTMLElement) => container.querySelector('[class*="top-[-60px]"]')

const workflow = { id: 'wf-1', name: 'Demo', project: 'codemie', yaml_config: 'states: []' }
const template = { slug: 'demo', name: 'Demo', project: 'codemie', yaml_config: 'states: []' }

beforeEach(() => {
  mockUseGradientsEnabled.mockReturnValue(true)
})

afterEach(cleanup)

describe.each([
  ['ViewWorkflowConfiguration', () => <ViewWorkflowConfiguration workflow={workflow} />],
  ['ViewWorkflowTemplateInfo', () => <ViewWorkflowTemplateInfo template={template} />],
])('%s gradient', (_name, renderComponent) => {
  it('draws the glow when gradients are enabled', () => {
    const { container } = render(renderComponent())

    expect(glow(container)).toBeInTheDocument()
  })

  it('draws no glow when gradients are disabled', () => {
    mockUseGradientsEnabled.mockReturnValue(false)

    const { container } = render(renderComponent())

    expect(glow(container)).not.toBeInTheDocument()
  })
})
