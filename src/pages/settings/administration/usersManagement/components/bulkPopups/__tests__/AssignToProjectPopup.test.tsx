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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { userStore } from '@/store/user'

import AssignToProjectPopup from '../AssignToProjectPopup'

vi.mock('@/components/Popup', () => ({
  default: ({ visible, children, onSubmit }: any) =>
    visible ? (
      <div data-testid="popup">
        {children}
        <button onClick={onSubmit}>Assign</button>
      </div>
    ) : null,
}))

vi.mock('@/components/ProjectSelector', () => ({
  default: ({ value, onChange }: any) => (
    <select
      data-testid="project-selector"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Select</option>
      <option value="proj-a">proj-a</option>
    </select>
  ),
}))

vi.mock('../../ProjectRoleSelector', () => ({
  default: ({ value, onChange }: any) => (
    <select data-testid="role-selector" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="user">user</option>
      <option value="administrator">administrator</option>
    </select>
  ),
}))

vi.mock('@/store/user', () => ({
  userStore: { bulkAssignToProject: vi.fn().mockResolvedValue(undefined) },
}))

const users = [{ id: 'u1' }, { id: 'u2' }] as any

describe('AssignToProjectPopup - set as default (EPMCDME-15767)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders an unchecked "Set as default project" checkbox', () => {
    render(<AssignToProjectPopup isOpen selectedUsers={users} onClose={vi.fn()} onSave={vi.fn()} />)

    expect(screen.getByLabelText('Set as default project')).not.toBeChecked()
  })

  it('resets "Set as default project" to unchecked when the popup is reopened', () => {
    const props = { selectedUsers: users, onClose: vi.fn(), onSave: vi.fn() }
    const { rerender } = render(<AssignToProjectPopup isOpen {...props} />)

    fireEvent.click(screen.getByLabelText('Set as default project'))
    expect(screen.getByLabelText('Set as default project')).toBeChecked()

    rerender(<AssignToProjectPopup isOpen={false} {...props} />)
    rerender(<AssignToProjectPopup isOpen {...props} />)

    expect(screen.getByLabelText('Set as default project')).not.toBeChecked()
  })

  it('submits with setAsDefault=false when left unchecked', async () => {
    render(<AssignToProjectPopup isOpen selectedUsers={users} onClose={vi.fn()} onSave={vi.fn()} />)

    fireEvent.change(screen.getByTestId('project-selector'), { target: { value: 'proj-a' } })
    fireEvent.click(screen.getByText('Assign'))

    await waitFor(() =>
      expect(userStore.bulkAssignToProject).toHaveBeenCalledWith(
        ['u1', 'u2'],
        'proj-a',
        'user',
        false
      )
    )
  })

  it('submits with setAsDefault=true when checked', async () => {
    render(<AssignToProjectPopup isOpen selectedUsers={users} onClose={vi.fn()} onSave={vi.fn()} />)

    fireEvent.change(screen.getByTestId('project-selector'), { target: { value: 'proj-a' } })
    fireEvent.click(screen.getByLabelText('Set as default project'))
    fireEvent.click(screen.getByText('Assign'))

    await waitFor(() =>
      expect(userStore.bulkAssignToProject).toHaveBeenCalledWith(
        ['u1', 'u2'],
        'proj-a',
        'user',
        true
      )
    )
  })
})
