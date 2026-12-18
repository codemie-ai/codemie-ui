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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '@/utils/api'

import { workflowExecutionsStore } from '../workflowExecutions'

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

vi.mock('@/utils/helpers', () => ({
  sleep: vi.fn().mockResolvedValue(undefined),
  formatDateTime: vi.fn(),
}))

const respond = (body: unknown) =>
  vi.mocked(api.get).mockResolvedValue({
    status: 200,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response)

describe('workflowExecutionsStore.getExecution findings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    workflowExecutionsStore.removeExecution()
  })

  it('stores normalized findings and counts', async () => {
    respond({
      execution_id: 'e1',
      findings: [{ id: 'f1', state_id: 'n', check: 'output', mode: 'warn', message: 'm' }],
      findings_total: 3,
      dropped_count: 2,
    })
    await workflowExecutionsStore.getExecution('wf', 'e1')
    expect(workflowExecutionsStore.executionFindings).toHaveLength(1)
    expect(workflowExecutionsStore.executionFindings[0].stateId).toBe('n')
    expect(workflowExecutionsStore.findingsTotal).toBe(3)
    expect(workflowExecutionsStore.findingsDropped).toBe(2)
  })

  it('leaves empty findings when the response has none', async () => {
    respond({ execution_id: 'e1' })
    await workflowExecutionsStore.getExecution('wf', 'e1')
    expect(workflowExecutionsStore.executionFindings).toEqual([])
    expect(workflowExecutionsStore.findingsTotal).toBe(0)
    expect(workflowExecutionsStore.findingsDropped).toBe(0)
  })

  it('resets findings when the execution is removed', async () => {
    respond({ execution_id: 'e1', findings: [{ id: 'f' }], findings_total: 1, dropped_count: 0 })
    await workflowExecutionsStore.getExecution('wf', 'e1')
    workflowExecutionsStore.removeExecution()
    expect(workflowExecutionsStore.executionFindings).toEqual([])
    expect(workflowExecutionsStore.findingsTotal).toBe(0)
  })

  it('resets findings when a new execution is created', async () => {
    respond({ execution_id: 'e1', findings: [{ id: 'f' }], findings_total: 1, dropped_count: 0 })
    await workflowExecutionsStore.getExecution('wf', 'e1')
    vi.mocked(api.post).mockResolvedValue({
      json: vi.fn().mockResolvedValue({ execution_id: 'e2' }),
    } as unknown as Response)
    await workflowExecutionsStore.createWorkflowExecution('wf', 'hi')
    expect(workflowExecutionsStore.executionFindings).toEqual([])
    expect(workflowExecutionsStore.findingsTotal).toBe(0)
  })
})
