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

import Button from '@/components/Button'
import MultiSelect from '@/components/form/MultiSelect'
import type { PublicHostGroup } from '@/types/entity/codeminion'

import {
  MAX_CODEMINION_PUBLIC_HOSTS,
  PUBLIC_HOSTS_ERROR_LINE,
  PUBLIC_HOSTS_EMPTY,
  PUBLIC_HOSTS_UNAVAILABLE,
} from './publicHostGroups'
import UnavailableIntegration from './UnavailableIntegration'

import type { CodeMinionSectionValues } from './CodeMinionSection'
import type { usePublicHostGroups } from './usePublicHostGroups'

/** Splits a phase's stored ids into the groups that can be picked and the ids that cannot. */
export const splitPhaseValue = (value: readonly string[], groups: readonly PublicHostGroup[]) => {
  const available = new Set(groups.filter((group) => group.available).map((group) => group.id))
  return {
    selected: value.filter((id) => available.has(id)),
    orphans: value.filter((id) => !available.has(id)),
  }
}

const toOption = (group: PublicHostGroup) => ({
  label: group.label,
  value: group.id,
  hint: group.hosts.join(', '),
})

type Phase = 'setup' | 'work'

const PHASE_LABELS: Record<Phase, string> = {
  setup: 'Setup public hosts (no credentials)',
  work: 'Public hosts (no credentials)',
}

const PHASE_HELP: Record<Phase, string> = {
  setup:
    'Hosts setup reaches anonymously, with no credentials attached. Requests still go through the gateway.',
  work: 'Hosts the agent reaches anonymously, with no credentials attached (for example, the npm registry). Requests still go through the gateway.',
}

export type PublicHostGroupsState = ReturnType<typeof usePublicHostGroups>

interface PhaseProps {
  phase: Phase
  label: string
  value: string[]
  onChange: (value: string[]) => void
  groups: PublicHostGroup[]
  loading: boolean
  error: boolean
}

const NeutralIds: FC<{ ids: string[] }> = ({ ids }) => (
  <div className="flex flex-wrap gap-2">
    {ids.map((id) => (
      <span key={id} className="font-ui-mono text-sm text-text-secondary">
        {id}
      </span>
    ))}
  </div>
)

const PublicHostGroupsPhase: FC<PhaseProps> = ({
  phase,
  label,
  value,
  onChange,
  groups,
  loading,
  error,
}) => {
  if (loading || error) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <NeutralIds ids={value} />
        {error && <span className="text-xs text-text-error">{PUBLIC_HOSTS_ERROR_LINE}</span>}
      </div>
    )
  }

  const { selected, orphans } = splitPhaseValue(value, groups)
  const options = groups.filter((group) => group.available).map(toOption)

  if (!groups.length && !value.length) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-text-quaternary">{PUBLIC_HOSTS_EMPTY}</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <MultiSelect
        label={label}
        name={`public-hosts-${phase}`}
        options={options}
        value={selected}
        max={MAX_CODEMINION_PUBLIC_HOSTS}
        onChange={(e) => onChange([...orphans, ...(e.value as string[])])}
        fullWidth
      />
      {orphans.map((id) => (
        <div key={id} className="flex items-center gap-2">
          <UnavailableIntegration id={id} message={PUBLIC_HOSTS_UNAVAILABLE} />
          <Button
            variant="secondary"
            aria-label={`Remove ${id}`}
            onClick={() => onChange(value.filter((other) => other !== id))}
          >
            Remove
          </Button>
        </div>
      ))}
    </div>
  )
}

interface PublicHostGroupsPickerProps extends PublicHostGroupsState {
  control: Control<CodeMinionSectionValues>
  phase: Phase
}

const PublicHostGroupsPicker: FC<PublicHostGroupsPickerProps> = ({
  control,
  phase,
  groups,
  loading,
  error,
}) => (
  <Controller
    name={`codeminion.public_hosts.${phase}`}
    control={control}
    render={({ field }) => (
      <div className="flex flex-col gap-1">
        <PublicHostGroupsPhase
          phase={phase}
          label={PHASE_LABELS[phase]}
          value={field.value}
          onChange={field.onChange}
          groups={groups}
          loading={loading}
          error={error}
        />
        <span className="text-xs text-text-quaternary">{PHASE_HELP[phase]}</span>
      </div>
    )}
  />
)

export default PublicHostGroupsPicker
