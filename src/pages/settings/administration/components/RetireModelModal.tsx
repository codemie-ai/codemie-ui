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

import { FC, useEffect, useId, useMemo, useState } from 'react'

import Button from '@/components/Button/Button'
import Select from '@/components/form/Select/Select'
import InfoWarning from '@/components/InfoWarning'
import Popup from '@/components/Popup'
import { ButtonType, InfoWarningType } from '@/constants'
import { adminModelsStore } from '@/store/adminModels'
import { AdminModel, RetireModelResult } from '@/types/entity/adminModel'
import { cn } from '@/utils/utils'

type RetireState =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'success'; result: RetireModelResult }
  | { phase: 'error'; message: string }

interface RetireModelModalProps {
  visible: boolean
  source: AdminModel | null
  /** Catalog with the unsaved draft statuses applied. */
  models: AdminModel[]
  /** Catalog as persisted on the server. */
  serverModels: AdminModel[]
  onClose: () => void
  /** Reloads the catalog; never throws. */
  onRetired: () => Promise<void>
}

const STALE_STATUSES = new Set([404, 409])

const RetireModelModal: FC<RetireModelModalProps> = ({
  visible,
  source,
  models,
  serverModels,
  onClose,
  onRetired,
}) => {
  const [target, setTarget] = useState<string | null>(null)
  const [state, setState] = useState<RetireState>({ phase: 'idle' })
  // Kept locally so the text does not go blank while the popup hides after the parent clears `source`.
  const [lastSource, setLastSource] = useState<AdminModel | null>(source)
  // The current source wins, so a newly opened dialog never shows the previous model's name.
  const shownSource = source ?? lastSource
  const targetId = useId()

  useEffect(() => {
    if (source) setLastSource(source)
  }, [source])

  // Reset while rendering the first frame of each opening, so it never shows the previous attempt.
  // Not on close: the result has to stay on screen while the popup hides.
  const openFor = visible ? source?.base_name ?? null : null
  const [openedFor, setOpenedFor] = useState(openFor)
  if (openFor !== openedFor) {
    setOpenedFor(openFor)
    if (openFor) {
      setTarget(null)
      setState({ phase: 'idle' })
    }
  }

  const targetOptions = useMemo(() => {
    const serverEnabled = new Set(
      serverModels.filter((m) => m.status === 'enabled').map((m) => m.base_name)
    )
    return models
      .filter(
        (m) =>
          m.modelType === 'chat' &&
          !m.routerType &&
          m.base_name !== source?.base_name &&
          m.status === 'enabled' &&
          serverEnabled.has(m.base_name)
      )
      .map((m) => ({ label: m.label, value: m.base_name }))
  }, [models, serverModels, source?.base_name])

  // A reload after a 404/409 can drop the chosen target from the list.
  useEffect(() => {
    if (target && !targetOptions.some((option) => option.value === target)) setTarget(null)
  }, [target, targetOptions])

  const targetModel = models.find((m) => m.base_name === target)
  const showImageWarning = !!targetModel && !targetModel.supportsImageGeneration
  const running = state.phase === 'running'

  const handleConfirm = async () => {
    if (!source || !target) return
    setState({ phase: 'running' })
    let result: RetireModelResult
    try {
      result = await adminModelsStore.retireModel(source.base_name, target)
    } catch (error) {
      const { message, status } = error as Error & { status?: number }
      setState({ phase: 'error', message })
      if (status !== undefined && STALE_STATUSES.has(status)) await onRetired()
      return
    }
    setState({ phase: 'success', result })
    await onRetired()
  }

  const succeeded = state.phase === 'success'
  let status: string | null = null
  if (running) status = 'Retiring model...'
  else if (state.phase === 'success') {
    const { assistantsUpdated, workflowsUpdated, workflowsSkipped } = state.result
    status = `${shownSource?.label} has been retired. Assistants migrated: ${assistantsUpdated}. Workflows migrated: ${workflowsUpdated}. Workflows skipped: ${workflowsSkipped}.`
  }

  const footer = (
    <div className="flex w-full items-center justify-end gap-3">
      {/* Kept mounted in the footer, outside the busy body: screen readers skip a live region
          inserted with its text. The result is shown in the body, so here it is for screen readers only. */}
      <output
        aria-live="polite"
        className={cn('mr-auto text-sm text-text-quaternary', succeeded && 'sr-only')}
      >
        {status}
      </output>
      {succeeded ? (
        <Button variant={ButtonType.PRIMARY} onClick={onClose}>
          Close
        </Button>
      ) : (
        <>
          <Button variant={ButtonType.BASE} onClick={onClose} disabled={running}>
            Cancel
          </Button>
          <Button variant={ButtonType.DELETE} onClick={handleConfirm} disabled={!target || running}>
            Retire model
          </Button>
        </>
      )}
    </div>
  )

  return (
    <Popup
      className="min-w-[420px]"
      visible={visible}
      onHide={onClose}
      busy={running}
      header="Retire model"
      hideClose
      withBorder
      limitWidth
      footerContent={footer}
    >
      {state.phase === 'success' ? (
        <div className="mb-2 flex flex-col gap-1 text-sm text-text-primary">
          <p>{shownSource?.label} has been retired.</p>
          <p>Assistants migrated: {state.result.assistantsUpdated}</p>
          <p>Workflows migrated: {state.result.workflowsUpdated}</p>
          <p>Workflows skipped: {state.result.workflowsSkipped}</p>
          {state.result.workflowsSkipped > 0 && (
            <p className="text-text-quaternary">
              {state.result.workflowsSkipped === 1
                ? "1 workflow couldn't be updated automatically and still references the retired model."
                : `${state.result.workflowsSkipped} workflows couldn't be updated automatically and still reference the retired model.`}
            </p>
          )}
        </div>
      ) : (
        <div className="mb-2 flex flex-col gap-4">
          <p className="text-sm text-text-quaternary">
            Assistants and workflows using {shownSource?.label} will move to the model you choose.
            This cannot be undone.
          </p>
          <Select
            label="Replacement model"
            id={targetId}
            options={targetOptions}
            value={target}
            onChangeValue={(value) => setTarget(value ? String(value) : null)}
            placeholder="Select a model"
            disabled={running}
          />
          {showImageWarning && (
            <div role="alert">
              <InfoWarning
                type={InfoWarningType.WARNING}
                message={`${targetModel?.label} doesn't support image generation. Assistants that use ${shownSource?.label} as their image model will switch to the platform default image model.`}
              />
            </div>
          )}
          {state.phase === 'error' && (
            <p className="text-sm text-text-error" role="alert">
              {state.message}
            </p>
          )}
        </div>
      )}
    </Popup>
  )
}

export default RetireModelModal
