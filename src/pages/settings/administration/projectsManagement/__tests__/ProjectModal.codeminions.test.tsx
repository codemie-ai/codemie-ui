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

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { Project } from '@/types/entity/project'

import ProjectModal from '../ProjectModal'

const hoisted = vi.hoisted(() => ({
  flags: [] as string[],
  user: { isAdmin: false, isMaintainer: false } as Record<string, unknown>,
  store: { rows: [] as { project: string; enabled: boolean }[], load: vi.fn() },
}))

vi.mock('@/store/user', () => ({
  userStore: {
    get user() {
      return hoisted.user
    },
  },
}))
vi.mock('@/store/codeminionsAdmin', () => ({ codeminionsAdminStore: hoisted.store }))
vi.mock('@/store/costCenters', () => ({
  costCentersStore: { getCostCenterOptions: vi.fn().mockResolvedValue([]) },
}))
vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: (flag: string) => [hoisted.flags.includes(flag), true],
  useBudgetManagementEnabled: () => [false, true],
}))

// The popup and the form fields are stand-ins; the modal's own logic is what is under test
vi.mock('@/components/Popup', () => ({
  default: ({
    visible,
    children,
    onSubmit,
    submitDisabled,
  }: {
    visible: boolean
    children: React.ReactNode
    onSubmit?: () => void
    submitDisabled?: boolean
  }) =>
    visible ? (
      <div>
        {children}
        <button type="button" disabled={submitDisabled} onClick={() => onSubmit?.()}>
          Save
        </button>
      </div>
    ) : null,
}))
vi.mock('@/components/form/Input', () => ({
  default: ({ id, label, value, onChange }: never) => (
    <input aria-label={label} id={id} value={value} onChange={onChange} />
  ),
}))
vi.mock('@/components/form/Textarea', () => ({
  default: ({ id, label, value, onChange }: never) => (
    <textarea aria-label={label} id={id} value={value} onChange={onChange} />
  ),
}))
vi.mock('@/components/form/Autocomplete', () => ({ default: () => null }))
vi.mock('./../components/EnforceMemberSpendLimitsField', () => ({ default: () => null }))
vi.mock('@/components/form/Switch', () => ({
  default: ({
    id,
    label,
    value,
    disabled,
    onChange,
  }: {
    id: string
    label: string
    value?: boolean
    disabled?: boolean
    onChange?: (event: { target: { checked: boolean } }) => void
  }) => (
    <label>
      {label}
      <input
        type="checkbox"
        role="switch"
        data-testid={id}
        checked={!!value}
        disabled={disabled}
        onChange={(event) => onChange?.({ target: { checked: event.target.checked } })}
      />
    </label>
  ),
}))

const project = { name: 'alpha', display_name: 'Alpha', user_count: 0 } as unknown as Project
const switchEl = () => screen.queryByRole('switch', { name: 'Enable CodeMinions' })
const requireSwitch = () => screen.getByRole('switch', { name: 'Enable CodeMinions' })
const saveButton = () => screen.getByRole('button', { name: 'Save' })

const renderModal = (props: Partial<React.ComponentProps<typeof ProjectModal>> = {}) => {
  const onSubmit = vi.fn().mockResolvedValue(true)
  const onHide = vi.fn()
  const view = render(
    <ProjectModal visible project={project} onHide={onHide} onSubmit={onSubmit} {...props} />
  )
  return { ...view, onSubmit, onHide }
}

describe('ProjectModal CodeMinions switch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hoisted.flags = [FEATURE_FLAGS.CODEMINIONS]
    hoisted.user = { isAdmin: true, isMaintainer: false }
    hoisted.store.rows = [{ project: 'alpha', enabled: true }]
    hoisted.store.load.mockResolvedValue(true)
  })

  it('shows the switch to a global administrator editing a project, with the stored value', async () => {
    renderModal()
    await waitFor(() => expect(switchEl()).toBeChecked())
    expect(hoisted.store.load).toHaveBeenCalledTimes(1)
  })

  it('reads an absent row as off', async () => {
    hoisted.store.rows = []
    renderModal()
    await waitFor(() => expect(switchEl()).not.toBeChecked())
  })

  it('shows no switch and loads nothing when the feature flag is off', () => {
    hoisted.flags = []
    renderModal()
    expect(switchEl()).toBeNull()
    expect(hoisted.store.load).not.toHaveBeenCalled()
  })

  it('shows no switch when creating a project', () => {
    renderModal({ project: null })
    expect(switchEl()).toBeNull()
    expect(hoisted.store.load).not.toHaveBeenCalled()
  })

  it.each([
    ['a maintainer', { isAdmin: false, isMaintainer: true }],
    [
      'a project administrator',
      { isAdmin: false, isMaintainer: false, applicationsAdmin: ['alpha'] },
    ],
  ])('shows no switch to %s', (_, user) => {
    hoisted.user = user
    renderModal()
    expect(switchEl()).toBeNull()
    expect(hoisted.store.load).not.toHaveBeenCalled()
  })

  it('hides the switch when the load fails', async () => {
    hoisted.store.load.mockResolvedValue(false)
    renderModal()
    await waitFor(() => expect(hoisted.store.load).toHaveBeenCalled())
    expect(switchEl()).toBeNull()
  })

  it('keeps Save disabled after the load, and enables it only when the switch changes', async () => {
    const { onSubmit } = renderModal()
    await waitFor(() => expect(switchEl()).toBeChecked())
    expect(saveButton()).toBeDisabled()

    await userEvent.click(requireSwitch())
    expect(saveButton()).toBeEnabled()
    await userEvent.click(saveButton())

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ codeminions_enabled: false }))
  })

  it('does not send the switch when it is unchanged', async () => {
    const { onSubmit } = renderModal()
    await waitFor(() => expect(switchEl()).toBeChecked())
    await userEvent.type(screen.getByLabelText('Display Name'), ' two')
    await userEvent.click(saveButton())
    expect(onSubmit.mock.calls[0][0].codeminions_enabled).toBeUndefined()
  })

  it('keeps the modal open when the submit resolves false', async () => {
    const { onSubmit } = renderModal()
    onSubmit.mockResolvedValue(false)
    await waitFor(() => expect(switchEl()).toBeChecked())
    await userEvent.click(requireSwitch())
    await act(async () => {
      await userEvent.click(saveButton())
    })
    expect(switchEl()).toBeInTheDocument()
    expect(switchEl()).not.toBeChecked()
  })

  it('keeps a pending switch change when a failed save renames the project and reloads', async () => {
    hoisted.store.rows = []
    const onSubmit = vi.fn().mockResolvedValue(false)
    const view = renderModal({ onSubmit })
    await waitFor(() => expect(switchEl()).not.toBeChecked())

    await userEvent.click(requireSwitch())
    await userEvent.click(saveButton())
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())

    view.rerender(
      <ProjectModal
        visible
        project={{ ...project, name: 'beta' } as Project}
        onHide={vi.fn()}
        onSubmit={onSubmit}
      />
    )
    await waitFor(() => expect(hoisted.store.load).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(switchEl()).not.toBeDisabled())

    expect(requireSwitch()).toBeChecked()
  })
})
