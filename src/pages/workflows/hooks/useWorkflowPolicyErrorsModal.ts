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

import { PolicyBlockedItem } from '@/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits'
import { AssistantToolkit } from '@/types/entity/assistant'
import { Setting } from '@/types/entity/setting'
import { WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import {
  collectWorkflowBlockedItems,
  stripFixableBlockedItems,
  WorkflowFixableBlockedItem,
  WorkflowPolicyMeta,
} from '../utils/reconcileWorkflowPolicy'

export interface WorkflowPolicyErrorsModalState {
  isModalVisible: boolean
  blockedItems: PolicyBlockedItem[]
  // False when any blocked item is an unfixable standalone tool node — see
  // reconcileWorkflowPolicy.ts for why those can't be auto-stripped.
  canAutoFix: boolean
}

interface UseWorkflowPolicyErrorsModalOptions {
  /** The full policy-filtered catalog, external toolkits included. */
  catalog: AssistantToolkit[]
  settings: Record<string, Setting[]>
  /** Skips the check entirely (e.g. toolkit governance feature flag is off). */
  enabled: boolean
  /** Sibling GET /workflows/id/{id} metadata — see reconcileWorkflowPolicy.ts's WorkflowPolicyMeta. */
  meta?: WorkflowPolicyMeta
}

interface PendingResolution {
  fixable: WorkflowFixableBlockedItem[]
  resolve: (result: WorkflowConfiguration | null) => void
}

const INITIAL_STATE: WorkflowPolicyErrorsModalState = {
  isModalVisible: false,
  blockedItems: [],
  canAutoFix: true,
}

/**
 * Gates a workflow save with a client-side policy check, same spirit as usePolicyErrorsModal
 * but operating on a WorkflowConfiguration instead of a flat `toolkits` array, since a
 * workflow's tools live in two different places (assistant actors vs standalone tool nodes)
 * with different auto-fix safety — see reconcileWorkflowPolicy.ts.
 */
export const useWorkflowPolicyErrorsModal = ({
  catalog,
  settings,
  enabled,
  meta,
}: UseWorkflowPolicyErrorsModalOptions) => {
  const [state, setState] = useState<WorkflowPolicyErrorsModalState>(INITIAL_STATE)
  const pendingRef = useRef<PendingResolution | null>(null)
  const configRef = useRef<WorkflowConfiguration | null>(null)

  const resolveWorkflowPolicyErrors = useCallback(
    (config: WorkflowConfiguration): Promise<WorkflowConfiguration | null> => {
      if (!enabled) return Promise.resolve(config)

      const { fixable, unfixable } = collectWorkflowBlockedItems(config, catalog, settings, meta)
      if (fixable.length === 0 && unfixable.length === 0) return Promise.resolve(config)

      return new Promise<WorkflowConfiguration | null>((resolve) => {
        configRef.current = config
        pendingRef.current = { fixable, resolve }
        setState({
          isModalVisible: true,
          blockedItems: [...unfixable, ...fixable],
          canAutoFix: unfixable.length === 0,
        })
      })
    },
    [enabled, catalog, settings, meta]
  )

  const handleCancelPolicyErrors = useCallback(() => {
    pendingRef.current?.resolve(null)
    pendingRef.current = null
    configRef.current = null
    setState(INITIAL_STATE)
  }, [])

  const handleRemoveBlockedAndSave = useCallback(() => {
    const pending = pendingRef.current
    const config = configRef.current
    if (!pending || !config || !state.canAutoFix) return

    const sanitizedConfig = stripFixableBlockedItems(
      config,
      pending.fixable,
      catalog,
      settings,
      meta
    )
    pendingRef.current = null
    configRef.current = null
    setState(INITIAL_STATE)
    pending.resolve(sanitizedConfig)
  }, [catalog, settings, state.canAutoFix, meta])

  return {
    policyErrorsState: state,
    resolveWorkflowPolicyErrors,
    handleCancelPolicyErrors,
    handleRemoveBlockedAndSave,
  }
}
