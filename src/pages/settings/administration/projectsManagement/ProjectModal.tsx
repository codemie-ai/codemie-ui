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
import { FC, useEffect, useState } from 'react'
import { useForm, Controller, SubmitHandler } from 'react-hook-form'
import { useSnapshot } from 'valtio'
import * as Yup from 'yup'

import Autocomplete from '@/components/form/Autocomplete'
import Input from '@/components/form/Input'
import Switch from '@/components/form/Switch'
import Textarea from '@/components/form/Textarea'
import Popup from '@/components/Popup'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useBudgetManagementEnabled, useFeatureFlag } from '@/hooks/useFeatureFlags'
import { costCentersStore } from '@/store/costCenters'
import { userStore } from '@/store/user'
import { Project, ProjectType } from '@/types/entity/project'
import { ProjectDetail } from '@/types/entity/projectManagement'
import { FilterOption } from '@/types/filters'
import { isUserProjectAdmin } from '@/utils/user'

import { CodeMinionsField, usePendingSwitchSubmit } from './components/CodeMinionsField'
import EnforceMemberSpendLimitsField from './components/EnforceMemberSpendLimitsField'
import EnforcementConfirmation from './components/EnforcementConfirmation'
import { useEnforcementConfirmation } from './hooks/useEnforcementConfirmation'
import {
  buildProjectPayload,
  ProjectFormData,
  ProjectModalFormValues,
  toFormValues,
} from './projectPayload'

interface ProjectModalProps {
  visible: boolean
  project?: Project | ProjectDetail | null
  onHide: () => void
  /** Resolves false when the save did not complete and the modal must stay as it is */
  onSubmit: (data: ProjectFormData) => Promise<boolean | void>
}

export type { ProjectFormData, ProjectModalFormValues } from './projectPayload'

const PROJECT_NAME_REGEX = /^[a-z0-9][a-z0-9_-]*$/

const validationSchema = Yup.object({
  name: Yup.string()
    .required('Name is required')
    .matches(PROJECT_NAME_REGEX, "Use lowercase letters, numbers, '-' and '_' only")
    .defined(),
  display_name: Yup.string().max(150, 'Display name cannot exceed 150 characters').default(''),
  description: Yup.string().max(500, 'Description cannot exceed 500 characters').default(''),
  cost_center_id: Yup.string().default(''),
})

const ProjectModal: FC<ProjectModalProps> = ({ visible, project, onHide, onSubmit }) => {
  const { user } = useSnapshot(userStore)
  const isNameDisabled = (project?.user_count ?? 0) > 0
  const isAdmin = user?.isAdmin ?? false
  const isMaintainer = user?.isMaintainer ?? false
  // The backend sends the key only to viewers; a writer is a Global Administrator or Maintainer.
  const showCliAnalytics =
    !!project &&
    project.cli_analytics_enabled !== undefined &&
    project.project_type !== ProjectType.PERSONAL
  const canWriteCliAnalytics = isAdmin || isMaintainer
  const [isCostCentersEnabled] = useFeatureFlag(FEATURE_FLAGS.COST_CENTERS)
  const [isCodeMinionsEnabled] = useFeatureFlag(FEATURE_FLAGS.CODEMINIONS)
  const [isBudgetManagementEnabled] = useBudgetManagementEnabled()
  const [costCenterOptions, setCostCenterOptions] = useState<FilterOption[]>([])

  const {
    control,
    handleSubmit,
    reset,
    resetField,
    setValue,
    watch,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<ProjectModalFormValues>({
    resolver: yupResolver(validationSchema) as any,
    defaultValues: toFormValues(),
  })

  const enforceMemberSpendLimits = watch('enforce_member_spend_limits')
  const isEdit = !!project
  // undefined means the stored value is unknown (list-row fallback): no switch, nothing sent.
  const storedEnforce: boolean | undefined = project?.enforce_member_spend_limits
  const showEnforceSwitch =
    isEdit &&
    storedEnforce !== undefined &&
    (isMaintainer || isUserProjectAdmin(user, project?.name)) &&
    (isBudgetManagementEnabled || enforceMemberSpendLimits)

  const submitSave = usePendingSwitchSubmit({
    visible,
    project,
    form: { reset, setValue, watch, dirtyFields },
    onSubmit,
  })

  useEffect(() => {
    if (visible && isAdmin && isCostCentersEnabled) {
      costCentersStore
        .getCostCenterOptions()
        .then(setCostCenterOptions)
        .catch(() => setCostCenterOptions([]))
    }
  }, [visible, isAdmin, isCostCentersEnabled])

  const handleCostCenterSearch = (query: string) => {
    if (!isAdmin || !isCostCentersEnabled) return
    costCentersStore
      .getCostCenterOptions(query)
      .then(setCostCenterOptions)
      .catch(() => setCostCenterOptions([]))
  }

  const buildPayload = (data: ProjectModalFormValues) =>
    buildProjectPayload(data, {
      project,
      isNameDisabled,
      canChangeCliAnalytics: showCliAnalytics && canWriteCliAnalytics,
      canSendEnforcement: isEdit && storedEnforce !== undefined,
      codeminionsChanged: !!dirtyFields.codeminions_enabled,
    })

  const {
    pending: pendingEnforcement,
    isConfirming,
    request: requestEnforcementConfirmation,
    confirm: confirmEnforcement,
    cancel: cancelEnforcement,
  } = useEnforcementConfirmation<ProjectFormData>({
    visible,
    project,
    submit: submitSave,
    onSubmitted: reset,
    onCancelled: () =>
      setValue('enforce_member_spend_limits', !!storedEnforce, { shouldDirty: true }),
  })

  const handleFormSubmit: SubmitHandler<ProjectModalFormValues> = async (data) => {
    const payload = buildPayload(data)
    if (showEnforceSwitch && data.enforce_member_spend_limits !== storedEnforce) {
      requestEnforcementConfirmation(payload, data.enforce_member_spend_limits)
      return
    }
    if ((await submitSave(payload)) !== false) reset()
  }

  const isSubmitDisabled = isSubmitting || isConfirming || (isEdit && !isDirty)

  const header = isEdit ? 'Edit Project' : 'Create Project'

  return (
    <>
      <Popup
        visible={visible}
        onHide={onHide}
        header={header}
        onSubmit={handleSubmit(handleFormSubmit)}
        submitText={isEdit ? 'Save' : 'Create'}
        submitDisabled={isSubmitDisabled}
        cancelText="Cancel"
        limitWidth
        withBorderBottom={false}
      >
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <span
                data-tooltip-id="react-tooltip"
                data-tooltip-place="bottom"
                data-tooltip-content={
                  isNameDisabled
                    ? 'Project name cannot be changed while users are assigned'
                    : undefined
                }
              >
                <Input
                  {...field}
                  id="name"
                  label="Name"
                  required
                  placeholder="Project Name"
                  error={errors.name?.message}
                  disabled={isNameDisabled}
                />
              </span>
            )}
          />

          <Controller
            name="display_name"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                id="display_name"
                label="Display Name"
                placeholder="e.g. My Project"
                error={errors.display_name?.message}
              />
            )}
          />

          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <Textarea
                {...field}
                id="description"
                label="Description"
                placeholder="Describe what this project is for"
                rows={4}
                error={errors.description?.message}
              />
            )}
          />

          {showCliAnalytics && (
            <Controller
              name="cli_analytics_enabled"
              control={control}
              render={({ field: { value, onChange, onBlur, ref } }) => (
                <div
                  data-tooltip-id="react-tooltip"
                  data-tooltip-place="bottom"
                  data-tooltip-content={
                    canWriteCliAnalytics
                      ? undefined
                      : 'Only Global Administrators and Maintainers can change this setting'
                  }
                >
                  <Switch
                    id="cli_analytics_enabled"
                    label="Enable AI Attribution"
                    hint="Allow analytics ingestion for this project. Turning this off discards incoming analytics; existing data remains available."
                    value={value}
                    disabled={!canWriteCliAnalytics}
                    styledDisabled
                    onBlur={onBlur}
                    ref={ref}
                    onChange={(event) => onChange((event.target as HTMLInputElement).checked)}
                  />
                </div>
              )}
            />
          )}

          <CodeMinionsField
            active={isEdit && isAdmin && isCodeMinionsEnabled}
            visible={visible}
            projectName={project?.name}
            control={control}
            resetField={resetField}
          />

          {isAdmin && isCostCentersEnabled && (
            <Controller
              name="cost_center_id"
              control={control}
              render={({ field }) => (
                <Autocomplete
                  id="cost_center_id"
                  label="Cost center"
                  value={field.value || ''}
                  onChange={field.onChange}
                  options={costCenterOptions}
                  placeholder="Search cost center"
                  allowEmpty
                  showClear
                  localFilter={false}
                  onSearch={handleCostCenterSearch}
                />
              )}
            />
          )}

          {showEnforceSwitch && (
            <EnforceMemberSpendLimitsField
              control={control}
              isBudgetManagementEnabled={isBudgetManagementEnabled}
            />
          )}
        </form>
      </Popup>
      <EnforcementConfirmation
        nextValue={pendingEnforcement ? pendingEnforcement.nextValue : null}
        isConfirming={isConfirming}
        // Callers already surface submit errors; the hook rethrows, so swallow it here.
        onConfirm={() => confirmEnforcement().catch(() => {})}
        onCancel={cancelEnforcement}
      />
    </>
  )
}

export default ProjectModal
