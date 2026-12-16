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

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import api from '@/utils/api'

import { workflowExecutionsStore } from '../workflowExecutions'

vi.mock('@/utils/api', () => ({
  default: {
    put: vi.fn().mockResolvedValue({ json: vi.fn().mockResolvedValue({}) }),
    get: vi.fn().mockResolvedValue({
      status: 200,
      json: vi.fn().mockResolvedValue({
        data: [],
        pagination: { page: 0, per_page: 10000, total: 0, pages: 0 },
      }),
    }),
  },
}))

vi.mock('@/utils/helpers', () => ({
  sleep: vi.fn().mockResolvedValue(undefined),
  formatDateTime: vi.fn(),
}))

vi.mock('./workflows', () => ({ workflowsStore: {} }))
vi.mock('./utils/workflowExecutions', () => ({ mapPagination: vi.fn() }))

describe('workflowExecutionsStore.resumeWorkflowExecution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends file_names in body when fileNames are provided', async () => {
    await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1', 'my message', [
      'encoded-url-1',
      'encoded-url-2',
    ])

    expect(api.put).toHaveBeenCalledWith(
      'v1/workflows/wf-1/executions/exec-1/resume',
      {
        user_input: 'my message',
        file_names: ['encoded-url-1', 'encoded-url-2'],
      },
      { skipErrorHandling: true }
    )
  })

  it('sends only user_input when no fileNames provided', async () => {
    await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1', 'msg only')

    expect(api.put).toHaveBeenCalledWith(
      'v1/workflows/wf-1/executions/exec-1/resume',
      {
        user_input: 'msg only',
      },
      { skipErrorHandling: true }
    )
  })

  it('sends only file_names when no userInput provided', async () => {
    await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1', undefined, [
      'encoded-url-1',
    ])

    expect(api.put).toHaveBeenCalledWith(
      'v1/workflows/wf-1/executions/exec-1/resume',
      {
        file_names: ['encoded-url-1'],
      },
      { skipErrorHandling: true }
    )
  })

  it('sends undefined body when neither userInput nor fileNames provided', async () => {
    await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')

    expect(api.put).toHaveBeenCalledWith('v1/workflows/wf-1/executions/exec-1/resume', undefined, {
      skipErrorHandling: true,
    })
  })

  describe('stale state regression', () => {
    const gatedState = { id: 'state-gated', name: 'gated step', status: 'Succeeded' }
    const pagination = { page: 0, per_page: 10000, total: 1, pages: 1 }
    const calls: string[] = []
    const defaultGet = vi.mocked(api.get).getMockImplementation()

    afterEach(() => {
      vi.mocked(api.get).mockImplementation(defaultGet!)
    })

    beforeEach(() => {
      calls.length = 0
      workflowExecutionsStore.executionStates = []
      workflowExecutionsStore.execution = {
        execution_id: 'exec-1',
        overall_status: 'Interrupted',
      } as any
      vi.mocked(api.get).mockImplementation((url: string) => {
        calls.push(url)
        if (url.includes('/states')) {
          return Promise.resolve({
            status: 200,
            json: () => Promise.resolve({ data: [gatedState], pagination }),
          }) as any
        }
        return Promise.resolve({
          status: 200,
          json: () => Promise.resolve({ id: 'exec-1', overall_status: 'Succeeded' }),
        }) as any
      })
    })

    it.each([
      ['plain Continue', undefined],
      ['Continue with message', 'my message'],
    ])('refreshes execution then states after %s', async (_name, userInput) => {
      await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1', userInput)

      const executionIdx = calls.findIndex((u) => u === 'v1/workflows/wf-1/executions/exec-1')
      const statesIdx = calls.findIndex((u) => u.includes('/executions/exec-1/states'))
      expect(executionIdx).toBeGreaterThanOrEqual(0)
      expect(statesIdx).toBeGreaterThan(executionIdx)
      expect(calls[statesIdx]).toContain('per_page=10000')
      expect(workflowExecutionsStore.executionStates).toEqual([gatedState])
      expect(workflowExecutionsStore.execution?.overall_status).toBe('Succeeded')
    })

    it('resolves the resume when the states refresh fails', async () => {
      const response = { json: vi.fn() }
      vi.mocked(api.put).mockResolvedValueOnce(response as any)
      vi.mocked(api.get).mockImplementation((url: string) => {
        calls.push(url)
        if (url.includes('/states')) return Promise.reject(new Error('states failed'))
        return Promise.resolve({
          status: 200,
          json: () => Promise.resolve({ id: 'exec-1', overall_status: 'Succeeded' }),
        }) as any
      })

      await expect(workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')).resolves.toBe(
        response
      )
      expect(calls.some((u) => u.includes('/executions/exec-1/states'))).toBe(true)
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/states'), {
        skipErrorHandling: true,
      })
    })

    it('reads the execution once more while it is still AUTHENTICATION_REQUIRED', async () => {
      const statuses = ['AUTHENTICATION_REQUIRED', 'In Progress']
      vi.mocked(api.get).mockImplementation((url: string) => {
        calls.push(url)
        if (url.includes('/states')) {
          return Promise.resolve({
            status: 200,
            json: () => Promise.resolve({ data: [gatedState], pagination }),
          }) as any
        }
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'exec-1',
              execution_id: 'exec-1',
              overall_status: statuses.shift(),
            }),
        }) as any
      })

      await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')

      const executionReads = calls.filter((u) => u === 'v1/workflows/wf-1/executions/exec-1')
      expect(executionReads).toHaveLength(2)
      expect(workflowExecutionsStore.execution?.overall_status).toBe('In Progress')
    })

    it('resolves the resume when the second execution read fails', async () => {
      const response = { json: vi.fn() }
      vi.mocked(api.put).mockResolvedValueOnce(response as any)
      let reads = 0
      vi.mocked(api.get).mockImplementation((url: string) => {
        if (url.includes('/states')) {
          return Promise.resolve({
            status: 200,
            json: () => Promise.resolve({ data: [gatedState], pagination }),
          }) as any
        }
        reads += 1
        if (reads > 1) return Promise.reject(new Error('read failed'))
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'exec-1',
              execution_id: 'exec-1',
              overall_status: 'AUTHENTICATION_REQUIRED',
            }),
        }) as any
      })

      await expect(workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')).resolves.toBe(
        response
      )
    })

    it('reads the execution only once when it left AUTHENTICATION_REQUIRED', async () => {
      await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')

      const executionReads = calls.filter((u) => u === 'v1/workflows/wf-1/executions/exec-1')
      expect(executionReads).toHaveLength(1)
    })

    it('does not refresh when another execution was opened during the delay', async () => {
      workflowExecutionsStore.execution = {
        execution_id: 'exec-2',
        overall_status: 'Succeeded',
      } as any

      await workflowExecutionsStore.resumeWorkflowExecution('wf-1', 'exec-1')

      expect(calls).toEqual([])
      expect(workflowExecutionsStore.execution?.execution_id).toBe('exec-2')
    })
  })
})
