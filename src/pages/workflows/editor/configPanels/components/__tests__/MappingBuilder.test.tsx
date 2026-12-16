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

import { render, screen, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'

import { WorkflowContext } from '@/pages/workflows/editor/hooks/useWorkflowContext'
import { TransformMapping, TransformMappingType } from '@/types/workflowEditor/configuration'

import MappingBuilder from '../MappingBuilder'

const workflowContext = {
  selectedStateId: null,
  activeIssue: null,
  getIssueField: vi.fn(() => ({ ref: { current: null }, onChange: vi.fn() })),
  isIssueResolved: vi.fn(() => false),
  isIssueDirty: vi.fn(() => false),
  markIssueDirty: vi.fn(),
  removeArrayIssue: vi.fn(),
  tempIssues: null,
}

const mappings: TransformMapping[] = [
  { output_field: 'first', type: TransformMappingType.EXTRACT, source_path: 'a', default: [] },
  { output_field: 'second', type: TransformMappingType.EXTRACT, source_path: 'b' },
]

const Harness = () => {
  const [value, setValue] = useState(mappings)
  return (
    <WorkflowContext.Provider value={workflowContext as any}>
      <MappingBuilder value={value} onChange={setValue} stateId="transform_1" />
    </WorkflowContext.Provider>
  )
}

describe('MappingBuilder — JSON mode memory follows the mapping', () => {
  it('does not hand a deleted mapping’s JSON mode to the next mapping', () => {
    render(<Harness />)

    // Open the first mapping: its saved [] puts Default Value in JSON mode and remembers it.
    fireEvent.click(screen.getByRole('button', { name: /toggle first/i }))
    expect(screen.getByLabelText('Default Value').tagName).toBe('TEXTAREA')

    fireEvent.click(screen.getAllByRole('button', { name: /delete mapping/i })[0])
    fireEvent.click(screen.getByRole('button', { name: /toggle second/i }))

    expect(screen.getByLabelText('Default Value').tagName).toBe('INPUT')
  })
})
