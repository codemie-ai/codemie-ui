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

import { FC, useEffect, useRef } from 'react'
import {
  Control,
  Controller,
  UseFormReset,
  UseFormResetField,
  UseFormSetValue,
  UseFormWatch,
  useFormState,
} from 'react-hook-form'

import Switch from '@/components/form/Switch'

import { useCodeMinionsEnablement } from '../hooks/useCodeMinionsEnablement'
import { toFormValues } from '../projectPayload'

import type { ProjectFormData, ProjectModalFormValues } from '../projectPayload'

const LABEL = 'Enable CodeMinions'
const HINT = 'Allow CodeMinions chats in this project. Only Global Administrators can change this.'

interface CodeMinionsFieldProps {
  /** Global administrator, editing an existing project, with the feature flag on */
  active: boolean
  visible: boolean
  projectName?: string
  control: Control<ProjectModalFormValues>
  resetField: UseFormResetField<ProjectModalFormValues>
}

/** The admin's CodeMinions switch in the edit modal. Its loaded value is the field default, so it never dirties the form. */
export const CodeMinionsField: FC<CodeMinionsFieldProps> = ({
  active,
  visible,
  projectName,
  control,
  resetField,
}) => {
  const { show, loading, enabled, error } = useCodeMinionsEnablement(visible, projectName, active)
  const { dirtyFields } = useFormState({ control, name: 'codeminions_enabled' })
  const dirty = !!dirtyFields.codeminions_enabled

  useEffect(() => {
    // A switch the admin already changed keeps that value over the loaded one
    if (enabled !== undefined && !dirty)
      resetField('codeminions_enabled', { defaultValue: enabled })
  }, [enabled, dirty, resetField])

  if (!show) {
    return error ? (
      <p role="alert" className="text-xs text-text-error">
        {LABEL}: {error}
      </p>
    ) : null
  }
  return (
    <Controller
      name="codeminions_enabled"
      control={control}
      render={({ field: { value, onChange } }) => (
        <Switch
          id="codeminions_enabled"
          label={LABEL}
          hint={HINT}
          value={!!value}
          disabled={loading}
          styledDisabled
          onChange={(event) => onChange((event.target as HTMLInputElement).checked)}
        />
      )}
    />
  )
}

interface PendingSwitchSubmitOptions {
  visible: boolean
  project: Parameters<typeof toFormValues>[0]
  form: {
    reset: UseFormReset<ProjectModalFormValues>
    setValue: UseFormSetValue<ProjectModalFormValues>
    watch: UseFormWatch<ProjectModalFormValues>
    dirtyFields: Partial<Record<keyof ProjectModalFormValues, unknown>>
  }
  onSubmit: (data: ProjectFormData) => Promise<boolean | void>
}

/**
 * The modal's submit and the reset that follows the project reload. A save that resolves false keeps the
 * modal open on the saved project; the reload it causes must not wipe the admin's pending switch value.
 */
export const usePendingSwitchSubmit = ({
  visible,
  project,
  form,
  onSubmit,
}: PendingSwitchSubmitOptions) => {
  const { reset, setValue, watch, dirtyFields } = form
  const pendingSwitch = useRef<boolean | undefined>(undefined)

  useEffect(() => {
    const pending = pendingSwitch.current
    pendingSwitch.current = undefined
    if (!visible) return
    reset(toFormValues(project))
    if (pending !== undefined) setValue('codeminions_enabled', pending, { shouldDirty: true })
  }, [visible, project, reset, setValue])

  return async (payload: ProjectFormData) => {
    pendingSwitch.current = dirtyFields.codeminions_enabled
      ? watch('codeminions_enabled')
      : undefined
    const result = await onSubmit(payload)
    if (result !== false) pendingSwitch.current = undefined
    return result
  }
}
