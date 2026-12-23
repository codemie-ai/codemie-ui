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

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import UsersManagementBulkActions from '../UsersManagementBulkActions'

vi.mock('@/components/DropdownButton/DropdownButton', () => ({
  default: ({ items }: { items: { label: string; onClick: () => void }[] }) => (
    <div data-testid="bulk-items">
      {items.map((i) => (
        <button key={i.label} type="button" onClick={i.onClick}>
          {i.label}
        </button>
      ))}
    </div>
  ),
}))
vi.mock('@/components/Table/BulkActions', () => ({
  default: ({ children }: any) => <div data-testid="bulk-panel">{children}</div>,
}))
vi.mock('@/pages/settings/administration/components/BudgetAssignmentsModal', () => ({
  default: () => null,
}))
vi.mock('../bulkPopups/AssignToProjectPopup', () => ({ default: () => null }))
vi.mock('../bulkPopups/BulkResetBudgetsPopup', () => ({ default: () => null }))
vi.mock('../bulkPopups/ChangeRolePopup', () => ({ default: () => null }))
vi.mock('../bulkPopups/ExportUsersCsvPopup', () => ({
  default: ({ isOpen, selectedUsers }: any) =>
    isOpen ? <div data-testid="export-popup">{selectedUsers.length} users</div> : null,
}))
vi.mock('../bulkPopups/UnassignBudgetsPopup', () => ({ default: () => null }))
vi.mock('../bulkPopups/UnassignFromProjectPopup', () => ({ default: () => null }))

const renderBar = (
  props: { canManageBudgets?: boolean; membershipLocked?: boolean; canExport?: boolean },
  selectedUsers: any[] = []
) =>
  render(
    <UsersManagementBulkActions
      selectedUsers={selectedUsers}
      onClearSelection={vi.fn()}
      refresh={vi.fn()}
      {...props}
    />
  )

describe('UsersManagementBulkActions — IdP managed mode', () => {
  it('offers project actions when membership is not locked', () => {
    renderBar({ canManageBudgets: false })
    expect(screen.getByText('Assign to Project')).toBeInTheDocument()
    expect(screen.getByText('Unassign from Project')).toBeInTheDocument()
  })

  it('removes project actions and keeps budget actions when locked', () => {
    renderBar({ canManageBudgets: true, membershipLocked: true })
    expect(screen.queryByText('Assign to Project')).not.toBeInTheDocument()
    expect(screen.queryByText('Unassign from Project')).not.toBeInTheDocument()
    expect(screen.getByText('Assign Budgets')).toBeInTheDocument()
    expect(screen.getByText('Unassign Budgets')).toBeInTheDocument()
    expect(screen.getByText('Reset Budgets')).toBeInTheDocument()
  })

  it('renders no panel when locked and no budget rights', () => {
    renderBar({ canManageBudgets: false, membershipLocked: true, canExport: false })
    expect(screen.queryByTestId('bulk-panel')).not.toBeInTheDocument()
  })

  it('lists only the CSV export when locked, no budget rights and export is allowed', () => {
    renderBar({ canManageBudgets: false, membershipLocked: true, canExport: true })
    expect(screen.getByTestId('bulk-panel')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Export Selected as CSV',
    ])
  })

  it('does not offer the CSV export when canExport is false', () => {
    renderBar({ canManageBudgets: true })
    expect(screen.queryByText('Export Selected as CSV')).not.toBeInTheDocument()
  })

  it('opens the export dialog with the selected users', () => {
    renderBar({ canExport: true }, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    expect(screen.queryByTestId('export-popup')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Export Selected as CSV'))
    expect(screen.getByTestId('export-popup')).toHaveTextContent('3 users')
  })
})
