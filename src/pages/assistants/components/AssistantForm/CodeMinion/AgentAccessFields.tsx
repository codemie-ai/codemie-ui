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

import { ComponentProps, FC } from 'react'
import { Control, Controller } from 'react-hook-form'

import ToolCallPolicyDropdown, {
  getToolCallPolicySubtitle,
  ToolCallPolicy,
} from '@/components/ToolCallPolicyDropdown/ToolCallPolicyDropdown'

import IntegrationsPicker from './IntegrationsPicker'
import {
  OUTGOING_APPROVAL_HEADING,
  OUTGOING_APPROVAL_LINE,
  OUTGOING_APPROVAL_SUBTITLES,
  OUTGOING_REQUESTS_LABEL,
} from './outgoingApproval'
import PublicHostGroupsPicker, { PublicHostGroupsState } from './PublicHostGroupsPicker'

import type { CodeMinionSectionValues } from './CodeMinionSection'

type PickerProps = ComponentProps<typeof IntegrationsPicker>

interface AgentAccessFieldsProps {
  control: Control<CodeMinionSectionValues>
  project: string
  offer: PickerProps['offer']
  settingsLoaded: boolean
  onAddIntegration: PickerProps['onAddIntegration']
  hostGroups: PublicHostGroupsState
}

const AgentAccessFields: FC<AgentAccessFieldsProps> = ({
  control,
  project,
  offer,
  settingsLoaded,
  onAddIntegration,
  hostGroups,
}) => (
  <>
    <Controller
      name="codeminion.integrations"
      control={control}
      render={({ field }) => (
        <IntegrationsPicker
          label="Integrations for the agent"
          itemName="agent integration"
          hint="Others who run this CodeMinion can use only project integrations"
          project={project}
          offer={offer}
          settingsLoaded={settingsLoaded}
          value={field.value}
          onChange={field.onChange}
          onAddIntegration={onAddIntegration}
        />
      )}
    />
    <PublicHostGroupsPicker control={control} phase="work" {...hostGroups} />
    <fieldset aria-label={OUTGOING_APPROVAL_HEADING} className="flex flex-col gap-2">
      <span className="text-sm text-text-tertiary">{OUTGOING_APPROVAL_HEADING}</span>
      <span className="text-xs text-text-quaternary">{OUTGOING_APPROVAL_LINE}</span>
      <Controller
        name="tool_call_policy"
        control={control}
        render={({ field }) => (
          <div className="flex items-center gap-2">
            <span className="text-sm text-text-tertiary shrink-0">{OUTGOING_REQUESTS_LABEL}</span>
            <ToolCallPolicyDropdown
              value={field.value as ToolCallPolicy}
              onChange={field.onChange}
              onBlur={field.onBlur}
              subtitles={OUTGOING_APPROVAL_SUBTITLES}
              ariaLabel={OUTGOING_REQUESTS_LABEL}
            />
            <span className="text-xs text-text-quaternary">
              {getToolCallPolicySubtitle(field.value, OUTGOING_APPROVAL_SUBTITLES)}
            </span>
          </div>
        )}
      />
    </fieldset>
  </>
)

export default AgentAccessFields
