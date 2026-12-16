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

import { useCallback, useState } from 'react'

import { workflowExecutionsStore } from '@/store/workflowExecutions'
import { formatErrorMessage } from '@/utils/api'
import toaster from '@/utils/toaster'

interface UseExecutionResumeParams {
  workflowId: string | null
  executionId: string | null
}

type UseExecutionResumeReturn = {
  isResuming: boolean
  resume: () => Promise<void>
  resumeWithMessage: (message: string | undefined, fileNames: string[]) => Promise<void>
  refreshOutputKey: number
  refreshOutput: () => void
}

// The backend's own refusal text when there is one (it never reaches the toast as markup),
// else the fixed message for a failure with no body such as a network error.
const showResumeError = (error: any): void => {
  const body = error?.parsedError
  toaster.error(
    body ? formatErrorMessage({ error: body }, true, true) : 'Failed to resume workflow execution'
  )
}

const useExecutionResume = ({
  workflowId,
  executionId,
}: UseExecutionResumeParams): UseExecutionResumeReturn => {
  const [isResuming, setIsResuming] = useState(false)
  const [refreshOutputKey, setOutputRefreshKey] = useState(0)

  const resume = useCallback(async () => {
    if (!executionId || !workflowId) return

    setIsResuming(true)
    try {
      await workflowExecutionsStore.resumeWorkflowExecution(workflowId, executionId)
    } catch (error) {
      showResumeError(error)
    } finally {
      setIsResuming(false)
    }
  }, [workflowId, executionId])

  const resumeWithMessage = useCallback(
    async (message: string | undefined, fileNames: string[]) => {
      if (!executionId || !workflowId) return

      setIsResuming(true)
      try {
        await workflowExecutionsStore.resumeWorkflowExecution(
          workflowId,
          executionId,
          message,
          fileNames
        )
      } catch (error) {
        showResumeError(error)
      } finally {
        setIsResuming(false)
      }
    },
    [workflowId, executionId]
  )

  const refreshOutput = useCallback(() => setOutputRefreshKey((prev) => prev + 1), [])

  return { isResuming, resume, resumeWithMessage, refreshOutputKey, refreshOutput }
}

export default useExecutionResume
