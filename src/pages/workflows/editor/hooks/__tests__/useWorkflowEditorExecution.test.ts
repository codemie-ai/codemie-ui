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

import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  configState,
  execState,
  xyEdge,
  xyNode,
} from '@/utils/workflowEditor/helpers/executions/__tests__/factories'

import { useWorkflowEditorExecution } from '../useWorkflowEditorExecution'

describe('useWorkflowEditorExecution', () => {
  it.each([
    ['RECOVERING', undefined],
    ['NEEDS_TRIAGE', undefined],
    ['In Progress', undefined],
    ['Interrupted', undefined],
    ['Succeeded', 'Succeeded'],
  ] as const)('synthesizes END only when %s is terminal', (status, expected) => {
    const { result } = renderHook(() =>
      useWorkflowEditorExecution({
        executionEnabled: true,
        executionStates: [execState({ resolvedId: 'A' })],
        executionActiveStateId: null,
        overallExecutionStatus: status,
        configStates: [configState({ id: 'A', next: 'end' }), configState({ id: 'end' })],
        nodes: [xyNode('start'), xyNode('A'), xyNode('end')],
        edges: [xyEdge('start', 'A'), xyEdge('A', 'end')],
      })
    )
    expect(result.current.statesStatusMap.get('end')).toBe(expected)
  })
})
