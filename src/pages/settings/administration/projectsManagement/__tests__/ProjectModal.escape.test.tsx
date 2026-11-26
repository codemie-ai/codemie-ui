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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ProjectModal from '../ProjectModal'

// Popup and ConfirmationModal are deliberately NOT mocked here: the defect lived in how the real
// closable Edit Project dialog and the real hideClose confirmation share the Escape key.

const { userStoreMock } = vi.hoisted(() => ({
  userStoreMock: {
    user: { isAdmin: true, isMaintainer: false, applicationsAdmin: [] as string[] },
  },
}))

vi.mock('@/store/user', () => ({ userStore: userStoreMock }))

vi.mock('@/store/costCenters', () => ({
  costCentersStore: { getCostCenterOptions: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: () => [false, true] as [boolean, boolean],
  useBudgetManagementEnabled: () => [true, true] as [boolean, boolean],
}))

vi.mock('@/assets/icons/cross.svg?react', () => ({
  default: () => <span aria-label="close icon"></span>,
}))

vi.mock('@/components/form/Input', () => ({
  default: ({ id, label, error, disabled, onChange, value, ...rest }: any) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        data-testid={id}
        value={value ?? ''}
        disabled={disabled}
        onChange={onChange}
        {...rest}
      />
      {error && <span>{error}</span>}
    </div>
  ),
}))

vi.mock('@/components/form/Textarea', () => ({
  default: ({ id, label, error, ...rest }: any) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} data-testid={id} {...rest} />
      {error && <span>{error}</span>}
    </div>
  ),
}))

vi.mock('@/components/form/Autocomplete', () => ({
  default: ({ id, value }: any) => <input data-testid={id} value={value ?? ''} readOnly />,
}))

vi.mock('@/components/form/Switch', () => ({
  default: ({ id, label, value, disabled, onChange }: any) => (
    <div>
      {label}
      <input
        type="checkbox"
        role="switch"
        data-testid={`switch-input-${id}`}
        checked={!!value}
        disabled={disabled}
        onChange={(event) => onChange?.({ target: { checked: event.target.checked } })}
      />
    </div>
  ),
}))

const SWITCH_ID = 'switch-input-enforce_member_spend_limits'

const project = {
  id: 'proj-1',
  name: 'existing-project',
  display_name: 'Existing Project',
  description: 'desc',
  project_type: 'shared',
  user_count: 2,
  admin_count: 1,
  enforce_member_spend_limits: false,
} as any

const openConfirmation = async (
  user: ReturnType<typeof userEvent.setup>,
  onSubmit: () => Promise<void>
) => {
  const onHide = vi.fn()
  render(<ProjectModal visible project={project} onHide={onHide} onSubmit={onSubmit} />)

  await user.type(screen.getByTestId('description'), ' more')
  await user.click(screen.getByTestId(SWITCH_ID))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByTestId('enforce-confirm')

  return { onHide }
}

describe('ProjectModal — Escape while the enforcement confirmation is open', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('closes only the confirmation and keeps the Edit Project form with its unsaved edits', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const { onHide } = await openConfirmation(user, onSubmit)

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByTestId('enforce-confirm')).not.toBeInTheDocument())
    expect(onHide).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Edit Project' })).toBeInTheDocument()
    expect(screen.getByTestId<HTMLTextAreaElement>('description').value).toContain('more')
    expect(screen.getByTestId<HTMLInputElement>(SWITCH_ID).checked).toBe(false)
  })

  it('does nothing while the confirmed save is in flight: confirmation and form stay open', async () => {
    const user = userEvent.setup()
    let finishSave: () => void = () => {}
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve
        })
    )
    const { onHide } = await openConfirmation(user, onSubmit)

    await user.click(screen.getByTestId('enforce-confirm'))
    await waitFor(() => expect(screen.getByTestId('enforce-confirm')).toBeDisabled())

    await user.keyboard('{Escape}')

    expect(screen.getByTestId('enforce-confirm')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Edit Project' })).toBeInTheDocument()
    expect(onHide).not.toHaveBeenCalled()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId<HTMLInputElement>(SWITCH_ID).checked).toBe(true)

    await act(async () => {
      finishSave()
    })
    await waitFor(() => expect(screen.queryByTestId('enforce-confirm')).not.toBeInTheDocument())
  })
})
