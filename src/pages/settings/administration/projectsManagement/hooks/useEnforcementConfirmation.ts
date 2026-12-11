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

import { useCallback, useEffect, useRef, useState } from 'react'

interface UseEnforcementConfirmationOptions<T> {
  visible: boolean
  /** Pending confirmation is dropped whenever this or `visible` changes. */
  project: unknown
  /** Resolves false when the save did not complete; the form then keeps its values. */
  submit: (payload: T) => Promise<boolean | void>
  /** Called after a confirmed submit succeeds (form reset). */
  onSubmitted: () => void
  /** Called when the confirmation is cancelled (restore the switch). */
  onCancelled: () => void
}

interface PendingEnforcement<T> {
  payload: T
  nextValue: boolean
}

export const useEnforcementConfirmation = <T>({
  visible,
  project,
  submit,
  onSubmitted,
  onCancelled,
}: UseEnforcementConfirmationOptions<T>) => {
  const [pending, setPending] = useState<PendingEnforcement<T> | null>(null)
  const [isConfirming, setIsConfirming] = useState(false)
  // State alone is too late to stop a double click: guard synchronously.
  const inFlight = useRef(false)

  useEffect(() => {
    setPending(null)
  }, [visible, project])

  const request = useCallback((payload: T, nextValue: boolean) => {
    setPending({ payload, nextValue })
  }, [])

  const confirm = async () => {
    if (!pending || inFlight.current) return
    inFlight.current = true
    setIsConfirming(true)
    try {
      if ((await submit(pending.payload)) !== false) onSubmitted()
    } finally {
      inFlight.current = false
      setIsConfirming(false)
      setPending(null)
    }
  }

  const cancel = () => {
    // A confirmed save is already running with the new value: the switch must keep showing it.
    if (inFlight.current) return
    setPending(null)
    onCancelled()
  }

  return { pending, isConfirming, request, confirm, cancel }
}
