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

import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { hostedApplicationsStore } from '@/store/hostedApplications'

import DownloadReminder from '../DownloadReminder'

const alice = { id: 'u-1', name: 'Alice', email: 'alice@test.com', can_download: true }
const bob = { id: 'u-2', name: 'Bob', email: 'bob@test.com', can_download: true }
const carol = { id: 'u-3', name: 'Carol', email: 'carol@test.com', can_download: false }

describe('DownloadReminder', () => {
  const load = vi.spyOn(hostedApplicationsStore.sharing, 'loadSharedWith')

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('names the people who can download and says what they get', async () => {
    load.mockResolvedValue([alice, carol, bob])
    render(<DownloadReminder appId="app-1" />)
    expect(await screen.findByText(/full original upload/)).toBeInTheDocument()
    expect(screen.getByText('The following users will have access to downloading:')).toBeVisible()
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.queryByText('Carol')).toBeNull()
    expect(load).toHaveBeenCalledWith('app-1')
  })

  it('keeps a long list in a scrollable box', async () => {
    load.mockResolvedValue(
      Array.from({ length: 30 }, (_, i) => ({ ...alice, id: `u-${i}`, name: `User ${i}` }))
    )
    render(<DownloadReminder appId="app-1" />)
    const list = await screen.findByRole('list', { name: 'Users with download access' })
    expect(list).toHaveClass('overflow-y-auto', 'max-h-40')
    expect(list.querySelectorAll('li')).toHaveLength(30)
    list.querySelectorAll('li').forEach((item) => expect(item).toHaveClass('list-disc'))
  })

  it('lists two people with the same name without duplicate-key warnings', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    load.mockResolvedValue([alice, { ...bob, name: 'Alice' }])
    render(<DownloadReminder appId="app-1" />)
    expect(await screen.findAllByText('Alice')).toHaveLength(2)
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('renders nothing when nobody can download', async () => {
    load.mockResolvedValue([carol])
    const { container } = render(<DownloadReminder appId="app-1" />)
    await waitFor(() => expect(load).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the generic reminder without names when the list is refused', async () => {
    load.mockRejectedValue({ status: 403 })
    render(<DownloadReminder appId="app-1" />)
    expect(await screen.findByText(/full original upload/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })
})
