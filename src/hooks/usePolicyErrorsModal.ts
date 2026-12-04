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

import { useCallback, useRef, useState } from 'react'

import {
  collectBlockedPolicyItems,
  PolicyBlockedItem,
  reconcileBlockedToolkits,
  stripBlockedToolkits,
} from '@/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits'
import { AssistantToolkit } from '@/types/entity/assistant'

export interface PolicyErrorsModalState {
  isModalVisible: boolean
  blockedItems: PolicyBlockedItem[]
}

interface UsePolicyErrorsModalOptions {
  /** The policy-filtered catalog of internal (non-external) toolkits. */
  internalCatalog: AssistantToolkit[]
  /** Skips the check entirely (e.g. toolkit governance feature flag is off). */
  enabled: boolean
}

interface PendingResolution<T> {
  values: T
  resolve: (result: T | null) => void
}

/**
 * Gates a save with a client-side policy check before the real submit runs. Reuses the
 * same `reconcileBlockedToolkits` reconciliation already powering the inline
 * "Blocked by policy" badges, so a save-time list of violations never needs its own
 * round trip to the backend (which only ever returns one flat message at a time).
 */
export const usePolicyErrorsModal = <T extends { toolkits: AssistantToolkit[] }>({
  internalCatalog,
  enabled,
}: UsePolicyErrorsModalOptions) => {
  const [state, setState] = useState<PolicyErrorsModalState>({
    isModalVisible: false,
    blockedItems: [],
  })
  const pendingRef = useRef<PendingResolution<T> | null>(null)

  const resolvePolicyErrors = useCallback(
    (values: T): Promise<T | null> => {
      if (!enabled) return Promise.resolve(values)

      const internalSelected = values.toolkits.filter((toolkit) => !toolkit.is_external)
      const { blockedReasons } = reconcileBlockedToolkits(internalCatalog, internalSelected)
      const blockedItems = collectBlockedPolicyItems(blockedReasons, internalSelected)

      if (blockedItems.length === 0) return Promise.resolve(values)

      return new Promise<T | null>((resolve) => {
        pendingRef.current = { values, resolve }
        setState({ isModalVisible: true, blockedItems })
      })
    },
    [enabled, internalCatalog]
  )

  const handleCancelPolicyErrors = useCallback(() => {
    pendingRef.current?.resolve(null)
    pendingRef.current = null
    setState({ isModalVisible: false, blockedItems: [] })
  }, [])

  const handleRemoveBlockedAndSave = useCallback(() => {
    const pending = pendingRef.current
    if (!pending) return

    const sanitizedToolkits = stripBlockedToolkits(pending.values.toolkits, state.blockedItems)
    pendingRef.current = null
    setState({ isModalVisible: false, blockedItems: [] })
    pending.resolve({ ...pending.values, toolkits: sanitizedToolkits })
  }, [state.blockedItems])

  return {
    policyErrorsState: state,
    resolvePolicyErrors,
    handleCancelPolicyErrors,
    handleRemoveBlockedAndSave,
  }
}
