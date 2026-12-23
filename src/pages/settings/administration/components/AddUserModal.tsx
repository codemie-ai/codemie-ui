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
import { FC, useCallback, useMemo, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import * as yup from 'yup'

import MultiSelect from '@/components/form/MultiSelect'
import Select from '@/components/form/Select'
import Popup from '@/components/Popup'
import { useUserChipSearch } from '@/hooks/useUserChipSearch'
import { userStore } from '@/store/user'
import { ProjectRole } from '@/types/entity/project'

interface AddUserModalProps {
  visible: boolean
  onHide: () => void
  // null while the project roster is still loading: the picker stays locked until it arrives.
  memberIds: Set<string> | null
  onSubmit: (data: AddUserFormData) => Promise<void>
}

export interface AddUserFormData {
  userIds: string[]
  role: string
  labelById: Record<string, string>
}

const schema = yup.object({
  userIds: yup.array().of(yup.string().required()).min(1, 'Select at least one user').required(),
  role: yup.string().oneOf(Object.values(ProjectRole)).required('Role is required'),
})

type AddUserFormValues = yup.InferType<typeof schema>

const DEFAULT_VALUES: AddUserFormValues = { userIds: [], role: ProjectRole.USER }
const NO_MEMBERS = new Set<string>()

const searchUsers = (query: string, perPage: number, page: number) =>
  userStore.searchUsers(query, perPage, page)

const ROLE_OPTIONS = [
  { label: 'User', value: ProjectRole.USER },
  { label: 'Project Admin', value: ProjectRole.ADMINISTRATOR },
]

// The global `.p-multiselect` rule fixes the field at 34px and its label truncates, which clips every
// chip after the first line. Let the field grow with its chips and scroll once they get tall.
const CHIP_FIELD_CLASS_NAME = [
  '[&_.p-multiselect]:!h-auto',
  '[&_.p-multiselect-label-container]:!max-h-40',
  '[&_.p-multiselect-label-container]:!overflow-y-auto',
  '[&_.p-multiselect-label]:!overflow-visible',
  '[&_.p-multiselect-label]:!whitespace-normal',
  '[&_.p-multiselect-label]:!py-1.5',
].join(' ')

// Plain function, not a component: MultiSelect calls it as selectedItemTemplate.
const renderChipLabel = (label: string) => <span>{label}</span>

const AddUserModal: FC<AddUserModalProps> = ({ visible, onHide, memberIds, onSubmit }) => {
  const inFlightRef = useRef(false)
  const membersLoading = memberIds === null

  const {
    control,
    handleSubmit,
    watch,
    reset: resetForm,
    formState: { isValid, isSubmitting },
  } = useForm<AddUserFormValues>({
    mode: 'onChange',
    defaultValues: DEFAULT_VALUES,
    resolver: yupResolver(schema),
  })
  const selectedIds = watch('userIds')

  const { options, loading, hint, onFilter, rememberSelected, labelFor, reset } = useUserChipSearch(
    { search: searchUsers, excludeIds: memberIds ?? NO_MEMBERS }
  )

  const pickerOptions = useMemo(() => options.map((o) => ({ ...o })), [options])

  const resetFormState = useCallback(() => {
    resetForm(DEFAULT_VALUES)
    reset()
  }, [resetForm, reset])

  const renderSelectedItem = useMemo(
    () => (id: string) => renderChipLabel(labelFor(id) ?? id),
    [labelFor, selectedIds]
  )

  const submit = async ({ userIds, role }: AddUserFormValues) => {
    if (inFlightRef.current) return
    inFlightRef.current = true

    const labelById: Record<string, string> = {}
    userIds.forEach((id) => {
      const label = labelFor(id)
      if (label) labelById[id] = label
    })

    try {
      await onSubmit({ userIds, role, labelById })
      resetFormState()
    } catch {
      // Parent already showed the error; keep selection and role for retry.
    } finally {
      inFlightRef.current = false
    }
  }

  const handleFormSubmit = handleSubmit(submit)

  const handleModalHide = () => {
    resetFormState()
    onHide()
  }

  return (
    <Popup
      visible={visible}
      onHide={handleModalHide}
      header="Add Users to Project"
      onSubmit={handleFormSubmit}
      submitText="Save"
      submitDisabled={!isValid || membersLoading}
      busy={isSubmitting}
      cancelText="Cancel"
      limitWidth
      withBorderBottom={false}
      overlayClassName="z-60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleFormSubmit()
        }}
        className="space-y-4"
      >
        <p className="font-ui-mono text-sm font-normal leading-[21px] text-text-quaternary mb-4">
          Invite teammates to this project.
        </p>

        <Controller
          name="userIds"
          control={control}
          render={({ field }) => (
            <MultiSelect
              id="userIds"
              name="userIds"
              display="chip"
              className={CHIP_FIELD_CLASS_NAME}
              value={field.value}
              onChange={(e) => {
                const ids: string[] = e.value ?? []
                // Must run before the next search replaces the raw results.
                rememberSelected(ids)
                field.onChange(ids)
              }}
              options={pickerOptions}
              optionLabel="label"
              optionValue="value"
              label="Users"
              placeholder={
                membersLoading ? 'Loading project members...' : 'Search users by name or email'
              }
              filterPlaceholder="Search for user"
              onFilter={onFilter}
              serverSideFilter
              emptyFilterMessage={hint ? 'Refine your search' : 'Type to search users'}
              selectedItemTemplate={renderSelectedItem}
              loading={loading}
              disabled={membersLoading || isSubmitting}
              size="medium"
              fullWidth
            />
          )}
        />

        <div className="!mt-6">
          <Controller
            name="role"
            control={control}
            render={({ field }) => (
              <Select
                id="role"
                name="role"
                value={field.value}
                onChange={(e) => field.onChange(e.value)}
                options={ROLE_OPTIONS}
                label="Role"
                disabled={isSubmitting}
              />
            )}
          />
          <p className="font-ui-mono text-xs font-normal leading-none text-text-tertiary mt-2">
            Project Admin allows managing project settings & team access.
          </p>
        </div>
      </form>
    </Popup>
  )
}

export default AddUserModal
