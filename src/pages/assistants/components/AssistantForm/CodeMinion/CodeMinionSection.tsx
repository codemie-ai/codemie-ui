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

import { ReactNode, useEffect, useMemo, useState } from 'react'
import { Control, Controller, useFieldArray, useFormState } from 'react-hook-form'

import Accordion from '@/components/Accordion'
import Button from '@/components/Button'
import Input from '@/components/form/Input'
import { settingsStore } from '@/store/settings'
import { CodeMinionFormValue } from '@/store/utils/assistants'

import {
  AGENT_ACCESS_DESCRIPTION,
  AGENT_ACCESS_TITLE,
  SETUP_ACCESS_DESCRIPTION,
  SETUP_ACCESS_TITLE,
} from './accessCopy'
import AgentAccessFields from './AgentAccessFields'
import { usableIn } from './IntegrationsPicker'
import RepositoryRows from './RepositoryRows'
import SetupAccessFields from './SetupAccessFields'
import { usePublicHostGroups } from './usePublicHostGroups'

export { MAX_CODEMINION_REPOSITORIES } from './RepositoryRows'
export const MAX_CODEMINION_PLUGINS = 20

const SECTION_BODY = 'px-4 pb-4 flex flex-col gap-6'

const AGENT_LABELS: Record<CodeMinionFormValue['agent'], string> = {
  'claude-code': 'Claude Code',
}

/** The form fields this section reads and writes. */
export interface CodeMinionSectionValues {
  codeminion: CodeMinionFormValue
  tool_call_policy: string
}

/** Generic so a larger form that contains these fields can pass its own control */
export interface CodeMinionSectionProps<
  T extends CodeMinionSectionValues = CodeMinionSectionValues
> {
  control: Control<T>
  project: string
  /** The saved assistant being edited, if any */
  assistantId?: string
  onAddIntegration: (credentialType: string) => void
  /** Told once the integration settings have loaded, for a form that validates against them */
  onSettingsLoaded?: () => void
  /** The model select, shown next to the agent */
  modelField?: ReactNode
  /** The system instructions, shown with the agent */
  instructionsField?: ReactNode
}

const CodeMinionSection = <T extends CodeMinionSectionValues>({
  control: formControl,
  project,
  assistantId,
  onAddIntegration,
  onSettingsLoaded,
  modelField,
  instructionsField,
}: CodeMinionSectionProps<T>) => {
  // Every T holds the CodeMinionSectionValues paths used below
  const control = formControl as unknown as Control<CodeMinionSectionValues>
  const plugins = useFieldArray({ control, name: 'codeminion.plugins' })
  // A row error inside a collapsed accordion would otherwise stay out of sight after Save
  const { errors } = useFormState({ control, name: 'codeminion' })
  // The form's Tools section, which loads settings for an assistant, is hidden here
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  // Both lists offer the same: nothing is filtered by personal or project
  const hostGroups = usePublicHostGroups(assistantId)
  const offer = useMemo(() => usableIn(project), [project])

  useEffect(() => {
    settingsStore
      .indexSettings()
      .catch(() => {})
      .finally(() => {
        setSettingsLoaded(true)
        onSettingsLoaded?.()
      })
  }, [project])

  return (
    <>
      <Accordion
        title="Agent"
        description="The coding agent, its model, its plugins and its instructions."
        forceOpen={!!errors.codeminion?.plugins}
      >
        <div className={SECTION_BODY}>
          <div className="flex flex-wrap items-start gap-4">
            <Controller
              name="codeminion.agent"
              control={control}
              render={({ field }) => (
                <Input
                  id="codeminion-agent"
                  label="Agent"
                  value={AGENT_LABELS[field.value] ?? field.value}
                  readOnly
                  rootClass="w-72"
                />
              )}
            />
            <div className="w-72">{modelField}</div>
          </div>
          <fieldset aria-label="Claude Code plugins" className="flex flex-col gap-2">
            <span className="text-sm text-text-tertiary">Claude Code plugins</span>
            <span className="text-xs text-text-quaternary">
              Installed from a marketplace repository; its host needs an integration below.
            </span>
            {plugins.fields.map((row, index) => (
              <div key={row.id} className="flex items-start gap-2">
                <Controller
                  name={`codeminion.plugins.${index}.marketplace`}
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      id={`codeminion-plugin-${index}-marketplace`}
                      label={index === 0 ? 'Marketplace' : undefined}
                      aria-label={`Plugin ${index + 1} marketplace`}
                      placeholder="https://gitlab.example.com/group/skills.git"
                      rootClass="flex-1"
                      error={fieldState.error?.message}
                    />
                  )}
                />
                <Controller
                  name={`codeminion.plugins.${index}.plugin`}
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      id={`codeminion-plugin-${index}-plugin`}
                      label={index === 0 ? 'Plugin' : undefined}
                      aria-label={`Plugin ${index + 1} name`}
                      placeholder="sdlc-factory"
                      rootClass="w-56"
                      error={fieldState.error?.message}
                    />
                  )}
                />
                <Button
                  variant="secondary"
                  className={index === 0 ? 'mt-6' : undefined}
                  aria-label={`Remove plugin ${index + 1}`}
                  onClick={() => plugins.remove(index)}
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              variant="secondary"
              className="w-fit"
              disabled={plugins.fields.length >= MAX_CODEMINION_PLUGINS}
              onClick={() => plugins.append({ marketplace: '', plugin: '' })}
            >
              Add plugin
            </Button>
          </fieldset>
          {instructionsField}
        </div>
      </Accordion>

      <Accordion
        title="Repositories"
        description="Cloned into the workspace before the agent starts."
        forceOpen={!!errors.codeminion?.repositories}
      >
        <div className={SECTION_BODY}>
          <RepositoryRows control={control} />
        </div>
      </Accordion>

      <Accordion title={AGENT_ACCESS_TITLE} description={AGENT_ACCESS_DESCRIPTION}>
        <div className={SECTION_BODY}>
          <AgentAccessFields
            control={control}
            project={project}
            offer={offer}
            settingsLoaded={settingsLoaded}
            onAddIntegration={onAddIntegration}
            hostGroups={hostGroups}
          />
        </div>
      </Accordion>

      <Accordion title={SETUP_ACCESS_TITLE} description={SETUP_ACCESS_DESCRIPTION}>
        <div className={SECTION_BODY}>
          <SetupAccessFields
            control={control}
            project={project}
            offer={offer}
            settingsLoaded={settingsLoaded}
            onAddIntegration={onAddIntegration}
            hostGroups={hostGroups}
          />
        </div>
      </Accordion>
    </>
  )
}

export default CodeMinionSection
