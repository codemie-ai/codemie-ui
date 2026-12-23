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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cohortsStore, OrphanedAssignment } from '@/store/cohorts'
import toaster from '@/utils/toaster'
import OrphanedAssignmentsNotice from '../components/OrphanedAssignmentsNotice'

vi.mock('@/utils/toaster', () => ({ default: { info: vi.fn(), error: vi.fn() } }))

vi.mock('@/components/ConfirmationModal', () => ({
  default: ({ visible, message, onConfirm, onCancel }: any) =>
    visible ? (
      <div>
        <p>{message}</p>
        <button type="button" onClick={onConfirm}>
          Confirm clear
        </button>
        <button type="button" onClick={onCancel}>
          Cancel clear
        </button>
      </div>
    ) : null,
}))

const orphans: OrphanedAssignment[] = [
  { id: 'o1', attribute: 'country', value: 'Atlantis', models: ['gpt-4', 'claude'] },
  { id: 'o2', attribute: 'job_title', value: 'Wizard', models: ['gemini'] },
]

describe('OrphanedAssignmentsNotice', () => {
  const onCleared = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.clearCohortModels = vi.fn().mockResolvedValue(undefined)
  })

  it('names each orphan value and its models', () => {
    render(<OrphanedAssignmentsNotice orphaned={orphans} onCleared={onCleared} />)
    expect(screen.getByText(/Atlantis/)).toBeInTheDocument()
    expect(screen.getByText(/gpt-4, claude/)).toBeInTheDocument()
    expect(screen.getByText(/Wizard/)).toBeInTheDocument()
    expect(screen.getByText(/gemini/)).toBeInTheDocument()
  })

  it('clears after confirmation and reloads', async () => {
    render(<OrphanedAssignmentsNotice orphaned={orphans} onCleared={onCleared} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[1])
    expect(cohortsStore.clearCohortModels).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Confirm clear'))
    await waitFor(() => expect(onCleared).toHaveBeenCalled())
    expect(cohortsStore.clearCohortModels).toHaveBeenCalledWith('o2')
  })

  it('does nothing on cancel', () => {
    render(<OrphanedAssignmentsNotice orphaned={orphans} onCleared={onCleared} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0])
    fireEvent.click(screen.getByText('Cancel clear'))
    expect(cohortsStore.clearCohortModels).not.toHaveBeenCalled()
    expect(onCleared).not.toHaveBeenCalled()
  })

  it('shows the parsed backend message from an API Response rejection', async () => {
    cohortsStore.clearCohortModels = vi
      .fn()
      .mockRejectedValue({ parsedError: { message: 'Backend says no' } })
    render(<OrphanedAssignmentsNotice orphaned={orphans} onCleared={onCleared} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0])
    fireEvent.click(screen.getByText('Confirm clear'))
    await waitFor(() => expect(toaster.error).toHaveBeenCalledWith('Backend says no'))
  })

  it('shows the backend message when clearing fails', async () => {
    cohortsStore.clearCohortModels = vi.fn().mockRejectedValue(new Error('Boom'))
    render(<OrphanedAssignmentsNotice orphaned={orphans} onCleared={onCleared} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0])
    fireEvent.click(screen.getByText('Confirm clear'))
    await waitFor(() => expect(toaster.error).toHaveBeenCalledWith('Boom'))
    expect(onCleared).not.toHaveBeenCalled()
  })
})
