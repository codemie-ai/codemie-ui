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

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import type { HostedUsageListItem } from '@/types/analytics'

import HostedAppsTable from '../HostedAppsTable'

const row: HostedUsageListItem = {
  app_id: 'a1',
  name: 'Alpha',
  project: 'proj',
  owner: 'Olga',
  opens: 12345,
  unique_users: 5,
  manageable: true,
}

const setup = (over: Partial<HostedUsageListItem> = {}, onSort = vi.fn()) => {
  render(
    <MemoryRouter>
      <HostedAppsTable
        rows={[{ ...row, ...over }]}
        sort={{ key: 'opens', order: 'desc' }}
        onSort={onSort}
        pagination={{ page: 0, perPage: 10, totalCount: 1, onChange: vi.fn() }}
      />
    </MemoryRouter>
  )
  return onSort
}

describe('HostedAppsTable', () => {
  it('shows opens and unique users as plain numbers, not pills', () => {
    setup()
    expect(screen.getByText('12,345')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.queryByText('12,345 opens')).not.toBeInTheDocument()
  })

  it('shows project and owner text and no Last open column', () => {
    setup()
    expect(screen.getByText('proj')).toBeInTheDocument()
    expect(screen.getByText('Olga')).toBeInTheDocument()
    expect(screen.queryByText('Last open')).not.toBeInTheDocument()
  })

  it('links the name to the details page when the viewer manages the app', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Alpha' })).toHaveAttribute('href', '/apps/a1')
  })

  it('shows the name as plain text when the viewer does not manage the app', () => {
    setup({ manageable: false })
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Alpha' })).not.toBeInTheDocument()
  })

  it('keeps Opens and Unique users sortable and nothing else', async () => {
    const onSort = setup({}, vi.fn())
    await userEvent.click(screen.getByRole('button', { name: /Unique users/ }))
    expect(onSort).toHaveBeenCalledWith('unique_users')
    expect(screen.queryByRole('button', { name: /^Project/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Owner/ })).toBeNull()
  })
})
