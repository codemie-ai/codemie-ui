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
import { Control, Controller } from 'react-hook-form'

import Switch from '@/components/form/Switch'
import { ENFORCE_HINT_BUDGET_OFF, ENFORCE_HINT_ENABLED } from '@/constants/projectEnforcement'

import type { ProjectModalFormValues } from '../ProjectModal'

interface EnforceMemberSpendLimitsFieldProps {
  control: Control<ProjectModalFormValues>
  isBudgetManagementEnabled: boolean
}

const EnforceMemberSpendLimitsField: FC<EnforceMemberSpendLimitsFieldProps> = ({
  control,
  isBudgetManagementEnabled,
}) => (
  <Controller
    name="enforce_member_spend_limits"
    control={control}
    render={({ field: { value, onChange, onBlur, ref } }) => (
      <Switch
        id="enforce_member_spend_limits"
        label="Enforce member spend limits"
        hint={isBudgetManagementEnabled ? ENFORCE_HINT_ENABLED : ENFORCE_HINT_BUDGET_OFF}
        value={value}
        disabled={!isBudgetManagementEnabled}
        onBlur={onBlur}
        ref={ref}
        onChange={(event) => onChange((event.target as HTMLInputElement).checked)}
      />
    )}
  />
)

export default EnforceMemberSpendLimitsField
