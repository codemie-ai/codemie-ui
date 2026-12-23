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
import { FC, useRef, useState } from 'react'

import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import InfoWarning from '@/components/InfoWarning'
import { ButtonType, InfoWarningType } from '@/constants'
import { cohortsStore, OrphanedAssignment } from '@/store/cohorts'
import { COHORT_ATTRIBUTES } from '../cohortAttributes'

interface OrphanedAssignmentsNoticeProps {
  orphaned: readonly OrphanedAssignment[]
  onCleared: () => void
}

const attributeLabel = (key: string) =>
  COHORT_ATTRIBUTES.find((attribute) => attribute.key === key)?.label ?? key

const OrphanedAssignmentsNotice: FC<OrphanedAssignmentsNoticeProps> = ({ orphaned, onCleared }) => {
  const [target, setTarget] = useState<OrphanedAssignment | null>(null)
  // The modal keeps its message while it closes after target is cleared.
  const lastTargetRef = useRef<OrphanedAssignment | null>(null)
  if (target) lastTargetRef.current = target
  const shown = target ?? lastTargetRef.current

  const confirmClear = async () => {
    if (!target) return
    const { id } = target
    setTarget(null)
    try {
      await cohortsStore.clearOrphanedAssignment(id)
      onCleared()
    } catch {
      // The store reports the failure.
    }
  }

  return (
    <div className="mb-4">
      <InfoWarning
        header="These model assignments no longer match any cohort."
        message="Their cohort was removed. Clear an assignment to drop its models."
      />
      <ul className="mt-2 flex flex-col gap-2">
        {orphaned.map((orphan) => (
          <li
            key={orphan.id}
            className="flex items-center justify-between gap-4 rounded-md border border-border-structural px-3 py-2 text-sm"
          >
            <span>
              {attributeLabel(orphan.attribute)}: {orphan.value}
              <span className="text-text-quaternary"> — {orphan.models.join(', ')}</span>
            </span>
            <Button variant="tertiary" onClick={() => setTarget(orphan)}>
              Clear
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmationModal
        visible={!!target}
        onCancel={() => setTarget(null)}
        header="Clear models?"
        message={shown ? `Clear the models assigned to "${shown.value}"?` : ''}
        confirmText="Clear"
        confirmButtonType={ButtonType.DELETE}
        onConfirm={confirmClear}
      >
        <InfoWarning
          type={InfoWarningType.INFO}
          message="This action cannot be undone."
          className="mt-4"
        />
      </ConfirmationModal>
    </div>
  )
}

export default OrphanedAssignmentsNotice
