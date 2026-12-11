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

import { FC, ReactNode, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import Select from '@/components/form/Select'
import { IntegrationSelectDropdown } from '@/pages/assistants/components/AssistantForm/components/Toolkits/IntegrationSelectDropdown'
import { settingsStore } from '@/store/settings'
import { Setting } from '@/types/entity/setting'

import UnavailableIntegration from './UnavailableIntegration'

export const MAX_CODEMINION_INTEGRATIONS = 20

export const OUT_OF_PROJECT_MESSAGE =
  'This integration belongs to another project. Remove it to save.'

// Integration types a CodeMinion supports: the gateway knows how to inject their credentials
const TYPES = [
  { label: 'Git', value: 'git' },
  { label: 'Jira', value: 'jira' },
]

/** Settings usable in a project: the author's personal and the project's, in it or global */
export const usableIn =
  (project: string) =>
  (setting: Setting): boolean =>
    setting.project_name === project || !!setting.is_global

/**
 * Splits ids by what the settings say: usable in the project, held by another project, or not
 * found. Before the settings load nothing is known to be out of the project.
 */
export const classifyIntegrationIds = (
  ids: readonly string[],
  settings: Record<string, readonly Setting[]>,
  project: string,
  loaded: boolean
) => {
  const byId = new Map(Object.values(settings).flatMap((list) => list.map((s) => [s.id, s])))
  const result = { usable: [] as string[], outOfProject: [] as string[], unknown: [] as string[] }
  ids.forEach((id) => {
    const found = byId.get(id)
    if (!found) result.unknown.push(id)
    else if (usableIn(project)(found)) result.usable.push(id)
    else if (loaded) result.outOfProject.push(id)
    else result.unknown.push(id)
  })
  return result
}

interface Row {
  type: string | null
  id: string | null
}

interface IntegrationsPickerProps {
  label: string
  /** Names one row for assistive tech, e.g. "agent integration" */
  itemName: string
  hint?: ReactNode
  project: string
  /** Which settings the rows offer */
  offer: (setting: Setting) => boolean
  /** Until the settings load, an id that does not resolve is not yet known to be unavailable */
  settingsLoaded: boolean
  value: string[]
  onChange: (ids: string[]) => void
  onAddIntegration: (credentialType: string) => void
}

/** Integration rows of a type and an integration of that type; the value holds the ids only. */
const IntegrationsPicker: FC<IntegrationsPickerProps> = ({
  label,
  itemName,
  hint,
  project,
  offer,
  settingsLoaded,
  value,
  onChange,
  onAddIntegration,
}) => {
  const { settings } = useSnapshot(settingsStore)
  const [rows, setRows] = useState<Row[]>(() => value.map((id) => ({ type: null, id })))

  const typed = useMemo(
    () =>
      // The typed store holds the same lists as the snapshot, which only drives the recompute
      Object.keys(settingsStore.settings).flatMap((type) =>
        settingsStore.settings[type].map((setting) => ({ type, setting }))
      ),
    [settings]
  )
  const outOfProject = new Set(
    classifyIntegrationIds(
      rows.flatMap((row) => (row.id ? [row.id] : [])),
      settingsStore.settings,
      project,
      settingsLoaded
    ).outOfProject
  )
  const find = (id: string | null) => (id ? typed.find(({ setting }) => setting.id === id) : null)

  // Adopt ids that come from outside (a loaded CodeMinion) and are not in a row yet
  useEffect(() => {
    setRows((current) => {
      const held = new Set(current.map((row) => row.id))
      const missing = value.filter((id) => !held.has(id))
      return missing.length ? [...current, ...missing.map((id) => ({ type: null, id }))] : current
    })
  }, [value])

  const update = (next: Row[]) => {
    setRows(next)
    const ids = [...new Set(next.map((row) => row.id).filter((id): id is string => !!id))]
    // A row without an integration is not an edit: a stored null list stays untouched
    if (ids.length !== value.length || ids.some((id, i) => id !== value[i])) onChange(ids)
  }
  const chosen = new Set(rows.map((row) => row.id))
  const offered = (type: string, own: string | null) =>
    typed
      .filter(({ type: t, setting }) => t === type && offer(setting))
      .map(({ setting }) => setting)
      .filter((setting) => setting.id === own || !chosen.has(setting.id))

  return (
    <fieldset aria-label={label} className="flex flex-col gap-2">
      <span className="text-sm text-text-tertiary">{label}</span>
      {hint && <span className="text-xs text-text-quaternary">{hint}</span>}
      {rows.map((row, index) => {
        const found = find(row.id)
        const type = row.type ?? found?.type ?? null
        const name = `${itemName} ${index + 1}`
        const remove = (
          <Button
            variant="secondary"
            aria-label={`Remove ${name}`}
            onClick={() => update(rows.filter((_, i) => i !== index))}
          >
            Remove
          </Button>
        )

        if (row.id && outOfProject.has(row.id)) {
          return (
            // eslint-disable-next-line react/no-array-index-key -- rows have no identity of their own
            <div key={index} className="flex items-center gap-2">
              <UnavailableIntegration id={row.id} message={OUT_OF_PROJECT_MESSAGE} />
              {remove}
            </div>
          )
        }

        if (row.id && !found) {
          return (
            // eslint-disable-next-line react/no-array-index-key -- rows have no identity of their own
            <div key={index} className="flex items-center gap-2">
              {settingsLoaded ? (
                <UnavailableIntegration
                  id={row.id}
                  message="This integration is no longer available. You can safely remove it."
                />
              ) : (
                <span className="flex-1 min-w-0 truncate font-ui-mono text-sm text-text-tertiary">
                  {row.id}
                </span>
              )}
              {remove}
            </div>
          )
        }

        return (
          // eslint-disable-next-line react/no-array-index-key -- rows have no identity of their own
          <div key={index} className="flex items-center gap-2">
            <Select
              rootClassName="w-40"
              placeholder="Type"
              ariaLabel={`${name} type`}
              value={type}
              options={TYPES}
              onChangeValue={(next) =>
                update(rows.map((r, i) => (i === index ? { type: next, id: null } : r)))
              }
            />
            <IntegrationSelectDropdown
              isAutoMode={false}
              clearable={false}
              className="flex-1"
              placeholder="Integration"
              ariaLabel={`${name} integration`}
              value={found?.setting ?? null}
              settingsDefinitions={type ? offered(type, row.id) : []}
              disabled={!type}
              onAddSettingClick={() => type && onAddIntegration(type)}
              onChange={(setting) =>
                setting && update(rows.map((r, i) => (i === index ? { type, id: setting.id } : r)))
              }
            />
            {remove}
          </div>
        )
      })}
      <Button
        variant="secondary"
        className="w-fit"
        disabled={rows.length >= MAX_CODEMINION_INTEGRATIONS}
        onClick={() => setRows([...rows, { type: null, id: null }])}
      >
        Add integration
      </Button>
    </fieldset>
  )
}

export default IntegrationsPicker
