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

import { FC } from 'react'

import ConfirmationModal from '@/components/ConfirmationModal'
import { ButtonType } from '@/constants'
import { ENFORCE_CONFIRM_OFF, ENFORCE_CONFIRM_ON } from '@/constants/projectEnforcement'

interface EnforcementConfirmationProps {
  /** The value the switch is being changed to; null when no confirmation is pending. */
  nextValue: boolean | null
  isConfirming: boolean
  onConfirm: () => void
  onCancel: () => void
}

const EnforcementConfirmation: FC<EnforcementConfirmationProps> = ({
  nextValue,
  isConfirming,
  onConfirm,
  onCancel,
}) => {
  const copy = nextValue ? ENFORCE_CONFIRM_ON : ENFORCE_CONFIRM_OFF

  return (
    <ConfirmationModal
      visible={nextValue !== null}
      header={copy.header}
      message={copy.message}
      confirmText={copy.confirmText}
      confirmButtonType={ButtonType.PRIMARY}
      confirmDisabled={isConfirming}
      confirmTestId="enforce-confirm"
      cancelTestId="enforce-cancel"
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p className="mb-2 text-sm text-text-quaternary">{copy.details}</p>
    </ConfirmationModal>
  )
}

export default EnforcementConfirmation
