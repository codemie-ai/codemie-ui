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
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FILTER_INITIAL_STATE } from '@/pages/settings/administration/usersManagement/constants'
import { userStore } from '@/store/user'

import ExportUsersCsvPopup from '../ExportUsersCsvPopup'

vi.mock('@/store/user', () => ({
  userStore: { exportUsersCsv: vi.fn() },
}))

const makeUsers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${i + 1}` })) as any

const renderPopup = (props: Partial<React.ComponentProps<typeof ExportUsersCsvPopup>> = {}) => {
  const onClose = vi.fn()
  render(
    <ExportUsersCsvPopup
      isOpen
      selectedUsers={makeUsers(3)}
      filters={{ ...FILTER_INITIAL_STATE }}
      onClose={onClose}
      {...props}
    />
  )
  return { onClose }
}

const exportButton = () => screen.getByRole('button', { name: 'Export' })
const FIELD_LABELS = ['Name', 'Email', 'User Type', 'Projects']

describe('ExportUsersCsvPopup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(userStore.exportUsersCsv).mockResolvedValue(undefined)
  })

  it('shows the count, no filters and all four fields checked', () => {
    renderPopup()

    expect(screen.getByText(/Export 3 selected user\(s\)/)).toBeInTheDocument()
    expect(screen.getByText('No filters')).toBeInTheDocument()
    FIELD_LABELS.forEach((label) => expect(screen.getByLabelText(label)).toBeChecked())
  })

  it('lists the active filters', () => {
    renderPopup({ filters: { ...FILTER_INITIAL_STATE, search: 'bob' } })

    expect(screen.getByText('Search: bob')).toBeInTheDocument()
    expect(screen.queryByText('No filters')).not.toBeInTheDocument()
  })

  it('disables Export when no field is checked', () => {
    renderPopup()

    FIELD_LABELS.forEach((label) => fireEvent.click(screen.getByLabelText(label)))

    expect(exportButton()).toBeDisabled()
  })

  it('blocks a second submit and closing while the request is pending', async () => {
    let resolve: () => void = () => {}
    vi.mocked(userStore.exportUsersCsv).mockReturnValue(
      new Promise<void>((r) => {
        resolve = r
      })
    )
    const { onClose } = renderPopup()

    fireEvent.click(exportButton())
    fireEvent.click(exportButton())

    expect(userStore.exportUsersCsv).toHaveBeenCalledTimes(1)
    expect(exportButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).not.toHaveBeenCalled()

    await act(async () => resolve())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('keeps the dialog open with the backend message on failure and allows a retry', async () => {
    vi.mocked(userStore.exportUsersCsv).mockRejectedValueOnce({
      parsedError: { message: 'You do not have permission to export users' },
    })
    const { onClose } = renderPopup()

    fireEvent.click(exportButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to export users'
    )
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(exportButton())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(userStore.exportUsersCsv).toHaveBeenCalledTimes(2)
  })

  it('shows a generic message when the failure has no body', async () => {
    vi.mocked(userStore.exportUsersCsv).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderPopup()

    fireEvent.click(exportButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to export users')
  })

  it('sends every selected id, including more than 100, with the chosen fields', async () => {
    renderPopup({ selectedUsers: makeUsers(150) })
    fireEvent.click(screen.getByLabelText('Projects'))

    fireEvent.click(exportButton())

    await waitFor(() => expect(userStore.exportUsersCsv).toHaveBeenCalledTimes(1))
    const [ids, fields] = vi.mocked(userStore.exportUsersCsv).mock.calls[0]
    expect(ids).toHaveLength(150)
    expect(ids[149]).toBe('u150')
    expect(fields).toEqual(['name', 'email', 'user_type'])
  })

  it('uses the typed name with .csv added', async () => {
    renderPopup()
    fireEvent.change(screen.getByLabelText('File name'), { target: { value: 'team' } })

    fireEvent.click(exportButton())

    await waitFor(() => expect(userStore.exportUsersCsv).toHaveBeenCalled())
    expect(vi.mocked(userStore.exportUsersCsv).mock.calls[0][2]).toBe('team.csv')
  })

  it('falls back to the default name when the field is empty', async () => {
    renderPopup()

    fireEvent.click(exportButton())

    await waitFor(() => expect(userStore.exportUsersCsv).toHaveBeenCalled())
    expect(vi.mocked(userStore.exportUsersCsv).mock.calls[0][2]).toMatch(
      /^users-export-\d{4}-\d{2}-\d{2}\.csv$/
    )
  })
})
