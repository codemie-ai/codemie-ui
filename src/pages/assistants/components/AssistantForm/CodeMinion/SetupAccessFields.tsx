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

import { ComponentProps, FC, useState } from 'react'
import { Control, Controller, useController } from 'react-hook-form'

import Switch from '@/components/form/Switch'

import { SETUP_INTEGRATIONS_HINT, SETUP_SWITCH_HINT, SETUP_SWITCH_LABEL } from './accessCopy'
import IntegrationsPicker from './IntegrationsPicker'
import PublicHostGroupsPicker, { PublicHostGroupsState } from './PublicHostGroupsPicker'
import { getSetupAccessHint, isSetupSeparate } from './setupAccessHint'
import SetupScriptField from './SetupScriptField'

import type { CodeMinionSectionValues } from './CodeMinionSection'

type PickerProps = ComponentProps<typeof IntegrationsPicker>

interface SetupAccessFieldsProps {
  control: Control<CodeMinionSectionValues>
  project: string
  offer: PickerProps['offer']
  settingsLoaded: boolean
  onAddIntegration: PickerProps['onAddIntegration']
  hostGroups: PublicHostGroupsState
}

const SetupAccessFields: FC<SetupAccessFieldsProps> = ({
  control,
  project,
  offer,
  settingsLoaded,
  onAddIntegration,
  hostGroups,
}) => {
  const { field: integrations } = useController({ name: 'codeminion.setup_integrations', control })
  const { field: hosts } = useController({ name: 'codeminion.public_hosts.setup', control })
  const separate = isSetupSeparate(integrations.value, hosts.value)
  // Once setup is separate the block stays open, even after its last host is removed
  const [pinned, setPinned] = useState(false)
  if (separate && !pinned) setPinned(true)
  const open = separate || pinned

  // Hosts have no inherit value, so [] is their off state; on starts with empty pickers
  const toggle = (on: boolean) => {
    setPinned(on)
    integrations.onChange(on ? [] : null)
    hosts.onChange([])
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Switch
            label={SETUP_SWITCH_LABEL}
            labelClassName="text-sm"
            value={open}
            onChange={(e) => toggle(e.target.checked)}
          />
          <span className="text-xs text-text-quaternary">{SETUP_SWITCH_HINT}</span>
        </div>
        {open && (
          <>
            <IntegrationsPicker
              label="Integrations for setup"
              itemName="setup integration"
              hint={SETUP_INTEGRATIONS_HINT}
              project={project}
              offer={offer}
              settingsLoaded={settingsLoaded}
              value={integrations.value ?? []}
              onChange={integrations.onChange}
              onAddIntegration={onAddIntegration}
            />
            <PublicHostGroupsPicker control={control} phase="setup" {...hostGroups} />
            <span className="text-xs text-text-quaternary">
              {getSetupAccessHint(integrations.value, hosts.value)}
            </span>
          </>
        )}
      </div>
      <Controller
        name="codeminion.setup_script"
        control={control}
        render={({ field, fieldState }) => (
          <SetupScriptField
            value={field.value ?? ''}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
    </>
  )
}

export default SetupAccessFields
