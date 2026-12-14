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

import { yupResolver } from '@hookform/resolvers/yup'
import { forwardRef, useImperativeHandle, useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { useSnapshot } from 'valtio'

import InfoBox from '@/components/form/InfoBox'
import Input from '@/components/form/Input'
import Switch from '@/components/form/Switch'
import Textarea from '@/components/form/Textarea'
import GuardrailAssignmentPanel from '@/components/guardrails/GuardrailAssignmentPanel/GuardrailAssignmentPanel'
import ProjectSelector from '@/components/ProjectSelector'
import LogoUploadPanel from '@/pages/assistants/components/AssistantForm/components/AssistantSetup/LogoUploadPanel'
import MarketplaceCategories from '@/pages/assistants/components/AssistantForm/components/MarketplaceCategories'
import WorkflowConversationStartersField from '@/pages/workflows/components/WorkflowConversationStartersField'
import {
  baseWorkflowSchema,
  getConversationStarterItemErrors,
  WorkflowFormValues,
} from '@/pages/workflows/components/workflowSchema'
import { filesStore } from '@/store/files'
import { settingsStore } from '@/store/settings'
import { GuardrailEntity } from '@/types/entity/guardrail'
import { Setting } from '@/types/entity/setting'
import { WORKFLOW_ICON_ACCEPT, WORKFLOW_ICON_HINT } from '@/utils/iconUrl'
import toaster from '@/utils/toaster'
import { hasUserIntegrationInYamlConfig } from '@/utils/workflows'

import TabFooter from './components/TabFooter'

interface GeneralConfigTabProps {
  defaultValues?: Partial<WorkflowFormValues>
  yamlConfig?: string
  onChange?: (values: WorkflowFormValues) => void
  onUpdate?: (values: WorkflowFormValues) => void
  onClose: (skipDirtyCheck?: boolean) => void
}

const GeneralConfigTab = forwardRef(
  ({ defaultValues = {}, yamlConfig, onChange, onUpdate, onClose }: GeneralConfigTabProps, ref) => {
    const { settings, indexSettings } = useSnapshot(settingsStore)

    useEffect(() => {
      if (Object.keys(settings).length === 0) {
        indexSettings()
      }
    }, [])

    const isUserIntegration = hasUserIntegrationInYamlConfig(
      yamlConfig ?? '',
      settings as Record<string, Setting[]>
    )

    const { control, formState, trigger, getValues, watch, reset, setValue } =
      useForm<WorkflowFormValues>({
        resolver: yupResolver(baseWorkflowSchema) as any,
        mode: 'onChange',
        defaultValues: {
          name: defaultValues.name ?? '',
          project: defaultValues.project ?? '',
          description: defaultValues.description ?? '',
          start_hint: defaultValues.start_hint ?? '',
          conversation_starters: defaultValues.conversation_starters?.length
            ? defaultValues.conversation_starters
            : [''],
          icon_url: defaultValues.icon_url ?? '',
          shared: defaultValues.shared ?? false,
          guardrail_assignments: defaultValues.guardrail_assignments ?? [],
          categories: defaultValues.categories ?? [],
        },
      })

    const values = watch()

    useEffect(() => {
      if (isUserIntegration) {
        setValue('shared', false, { shouldDirty: false })
      }
    }, [isUserIntegration, setValue])

    useEffect(() => {
      onChange?.(values)
    }, [values, onChange])

    const saveData = async (): Promise<boolean> => {
      if (filesStore.pendingIconUploads > 0) {
        toaster.error('Wait for the icon upload to finish before saving.')
        return false
      }
      const isValid = await trigger()
      if (isValid) {
        const values = getValues()
        reset(values)
        onUpdate?.(values)
        return true
      }
      return false
    }

    const handleSave = async () => {
      const success = await saveData()
      if (success) {
        onClose?.(true)
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        validate: async () => {
          return trigger()
        },
        getValues: () => getValues(),
        isDirty: () => formState.isDirty,
        save: saveData,
      }),
      [formState.isDirty, formState.dirtyFields, trigger, getValues, reset, onUpdate, defaultValues]
    )

    return (
      <>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Controller
              name="project"
              control={control}
              render={({ field }) => (
                <ProjectSelector label="Project name" className="grow max-w-full" {...field} />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Controller
              name="shared"
              control={control}
              disabled={isUserIntegration}
              render={({ field }) => (
                <Switch
                  id="shared"
                  label="Shared with Project Team"
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.checked)}
                  disabled={isUserIntegration}
                  styledDisabled={isUserIntegration}
                />
              )}
            />
            {isUserIntegration && (
              <InfoBox>
                Sharing is disabled because this workflow contains User-integration configuration.
              </InfoBox>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Controller
              name="name"
              control={control}
              render={({ field, fieldState }) => (
                <Input
                  id="name"
                  label="Name"
                  placeholder="Name*"
                  error={fieldState.error?.message}
                  {...field}
                />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Controller
              name="description"
              control={control}
              render={({ field, fieldState }) => (
                <Textarea
                  id="description"
                  placeholder="Description"
                  label="Description"
                  rows={4}
                  error={fieldState.error?.message}
                  {...field}
                />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Controller
              name="start_hint"
              control={control}
              render={({ field, fieldState }) => (
                <Textarea
                  id="start_hint"
                  placeholder="Optional hint shown to users when starting a new execution"
                  label="Start Hint"
                  rows={3}
                  error={fieldState.error?.message}
                  {...field}
                  value={field.value ?? ''}
                />
              )}
            />
          </div>

          <Controller
            name="conversation_starters"
            control={control}
            render={({ field, fieldState }) => (
              <WorkflowConversationStartersField
                value={field.value ?? ['']}
                onChange={field.onChange}
                // Only array-level errors here: per-entry messages are shown under each input.
                error={fieldState.error?.message ?? (fieldState.error as any)?.root?.message}
                itemErrors={getConversationStarterItemErrors(
                  formState.errors.conversation_starters
                )}
                name={field.name}
              />
            )}
          />

          <div className="flex flex-col gap-2">
            <Controller
              name="icon_url"
              control={control}
              render={({ field, fieldState }) => (
                <LogoUploadPanel
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message}
                  name={field.name}
                  isCompactView
                  uploadFile={filesStore.uploadWorkflowIcon}
                  accept={WORKFLOW_ICON_ACCEPT}
                  hint={WORKFLOW_ICON_HINT}
                  inputRef={field.ref}
                  urlLabel="Icon URL"
                  inputId="icon_url"
                />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Controller
              name="categories"
              control={control}
              render={({ field, fieldState }) => (
                <MarketplaceCategories
                  value={field.value ?? []}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
          </div>

          {values.project && (
            <GuardrailAssignmentPanel
              isEmbedded
              project={values.project}
              entityType={GuardrailEntity.WORKFLOW}
              control={control}
              formState={formState}
              trigger={trigger}
              getValues={getValues}
            />
          )}
        </div>

        <TabFooter onCancel={() => onClose(true)} onSave={handleSave} />
      </>
    )
  }
)

GeneralConfigTab.displayName = 'GeneralConfigTab'

export default GeneralConfigTab
