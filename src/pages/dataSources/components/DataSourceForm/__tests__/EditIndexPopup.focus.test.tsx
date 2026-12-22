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
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { UnsavedChangesProvider } from '@/hooks/useUnsavedChangesWarning'
import { dataSourceStore } from '@/store/dataSources'
import { userStore } from '@/store/user'
import { mockAPI } from '@/tests/mockApi'

import EditIndexPopup from '../EditIndexPopup'

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const waitPast100ms = () =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 200)
    })
  })

const Harness = () => {
  const [visible, setVisible] = useState(false)
  const close = () => setVisible(false)
  return (
    <UnsavedChangesProvider>
      <button onClick={() => setVisible(true)}>Open popup</button>
      <EditIndexPopup
        visible={visible}
        onClose={close}
        onFormClose={close}
        canPartialIndex
        canFullIndex
      />
    </UnsavedChangesProvider>
  )
}

const renderHarness = () => {
  const router = createMemoryRouter([{ path: '/', element: <Harness /> }], {
    initialEntries: ['/'],
  })
  onTestFinished(() => router.dispose())
  render(<RouterProvider router={router} />)
}

const openPopup = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Open popup' }))
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument(), {
    timeout: 10000,
  })
  await waitPast100ms()
}

describe('EditIndexPopup focus (add mode)', () => {
  beforeEach(() => {
    userStore.user = {
      userId: 'u1',
      isAdmin: false,
      applications: ['proj-a'],
    } as unknown as typeof userStore.user
    mockAPI('GET', 'v1/providers/datasource_schemas', [])
    vi.spyOn(dataSourceStore, 'healthCheckDatasource').mockResolvedValue({
      implemented: false,
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps Close focused, not the Name input, after the form has mounted', async () => {
    const user = userEvent.setup()
    renderHarness()

    await openPopup(user)

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Name' }))
  })

  it('restores focus to the opener after Close', async () => {
    const user = userEvent.setup()
    renderHarness()
    const trigger = screen.getByRole('button', { name: 'Open popup' })

    await openPopup(user)
    await user.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument()
    })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })
})
