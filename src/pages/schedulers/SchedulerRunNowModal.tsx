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

import { useCallback } from 'react'

import ConfirmationModal from '@/components/ConfirmationModal'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Scheduler, schedulersStore } from '@/store/schedulers'
import toaster from '@/utils/toaster'

interface SchedulerRunNowModalProps {
  scheduler: Scheduler | null
  onClose: () => void
}

const SchedulerRunNowModal = ({ scheduler, onClose }: SchedulerRunNowModalProps) => {
  const router = useVueRouter()

  const handleConfirm = useCallback(async () => {
    if (!scheduler) return
    onClose()
    try {
      const runId = await schedulersStore.runNow(scheduler.id)
      toaster.info('Scheduler run started')
      router.push(`/schedulers/${scheduler.id}/runs/${runId}`)
    } catch (error) {
      // HTTP errors are already toasted by the api layer; toast only failures without a response
      if (!(error instanceof Response)) toaster.error('Failed to start scheduler run')
    }
  }, [scheduler, onClose, router])

  return (
    <ConfirmationModal
      header="Run scheduler now"
      message="Run this scheduler now? It will start immediately, in addition to its schedule."
      confirmText="Run now"
      visible={scheduler !== null}
      onConfirm={handleConfirm}
      onCancel={onClose}
    />
  )
}

export default SchedulerRunNowModal
