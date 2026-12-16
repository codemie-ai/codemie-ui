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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { workflowExecutionsStore } from '@/store/workflowExecutions'
import { formatErrorMessage } from '@/utils/api'
import toaster from '@/utils/toaster'

import useExecutionResume from '../useExecutionResume'

vi.mock('@/store/workflowExecutions', () => ({
  workflowExecutionsStore: { resumeWorkflowExecution: vi.fn() },
}))
vi.mock('@/utils/toaster', () => ({ default: { error: vi.fn(), info: vi.fn() } }))

const parsedError = { message: 'Forbidden', details: 'Not your run', help: 'Ask the owner' }

describe('useExecutionResume errors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const run = (kind: 'resume' | 'resumeWithMessage') => {
    const { result } = renderHook(() => useExecutionResume({ workflowId: 'wf', executionId: 'ex' }))
    return act(async () => {
      if (kind === 'resume') await result.current.resume()
      else await result.current.resumeWithMessage('hi', [])
    })
  }

  it.each(['resume', 'resumeWithMessage'] as const)(
    '%s shows exactly one toast with the backend text',
    async (kind) => {
      vi.mocked(workflowExecutionsStore.resumeWorkflowExecution).mockRejectedValueOnce(
        Object.assign(new Error('x'), { parsedError })
      )

      await run(kind)

      expect(toaster.error).toHaveBeenCalledTimes(1)
      expect(toaster.error).toHaveBeenCalledWith(
        formatErrorMessage({ error: parsedError }, true, true)
      )
    }
  )

  it.each(['resume', 'resumeWithMessage'] as const)(
    '%s falls back to the fixed text without a parsed error',
    async (kind) => {
      vi.mocked(workflowExecutionsStore.resumeWorkflowExecution).mockRejectedValueOnce(
        new Error('network')
      )

      await run(kind)

      expect(toaster.error).toHaveBeenCalledOnce()
      expect(toaster.error).toHaveBeenCalledWith('Failed to resume workflow execution')
    }
  )

  describe('409 refusals', () => {
    const bodies = [
      {
        message: 'execution has no checkpoint to resume from',
        details: 'Execution exec-1 stopped for sign-in without a saved checkpoint.',
        help: 'Start the workflow again.',
      },
      {
        message: 'execution is still ending its stop',
        details: 'Execution exec-1 has not finished its stopped run yet.',
        help: 'Wait a few seconds and try again.',
      },
    ]

    it.each(
      bodies.flatMap((body) => [['resume', body] as const, ['resumeWithMessage', body] as const])
    )('%s shows one toast and ends resuming: %o', async (kind, body) => {
      vi.mocked(workflowExecutionsStore.resumeWorkflowExecution).mockRejectedValueOnce(
        Object.assign(new Error('x'), { status: 409, parsedError: body })
      )
      const { result } = renderHook(() =>
        useExecutionResume({ workflowId: 'wf', executionId: 'ex' })
      )

      await act(async () => {
        if (kind === 'resume') await result.current.resume()
        else await result.current.resumeWithMessage('hi', [])
      })

      expect(toaster.error).toHaveBeenCalledTimes(1)
      expect(toaster.error).toHaveBeenCalledWith(formatErrorMessage({ error: body }, true, true))
      expect(result.current.isResuming).toBe(false)
    })
  })

  it('shows backend HTML as escaped text', async () => {
    vi.mocked(workflowExecutionsStore.resumeWorkflowExecution).mockRejectedValueOnce(
      Object.assign(new Error('x'), {
        parsedError: { message: 'x', details: '<img src=x onerror=alert(1)> details', help: '' },
      })
    )

    await run('resume')

    const shown = vi.mocked(toaster.error).mock.calls[0][0]
    expect(shown).not.toContain('<img')
    expect(shown).toContain('details')
  })
})
