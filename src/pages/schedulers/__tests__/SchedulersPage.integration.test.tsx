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

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IntegrationOption } from '@/constants/integration'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { schedulersStore } from '@/store/schedulers'
import { requestRegistry } from '@/test-utils/_mock-state'
import { mockAPI, renderPage } from '@/test-utils/integration'
import toaster from '@/utils/toaster'

const mockSchedulersResponse = {
  items: [],
  pagination: { page: 0, per_page: 10, total: 0, pages: 0 },
}

const mockFilterOptionsResponse = {
  resources: [
    { id: 'r1', name: 'Daily Jira Reporter', type: 'Assistant' },
    { id: 'r2', name: 'Sales Pipeline Sync', type: 'Workflow' },
  ],
  projects: [{ id: 'p1', name: 'Platform Team' }],
}

describe('SchedulersPage', () => {
  beforeEach(() => {
    schedulersStore.schedulers = []
    schedulersStore.filterOptions = { resources: [], projects: [] }
    mockAPI('GET', 'v1/schedulers', mockSchedulersResponse)
    mockAPI('GET', 'v1/schedulers/filter-options', mockFilterOptionsResponse)
  })

  afterEach(() => {
    schedulersStore.schedulers = []
    schedulersStore.filterOptions = { resources: [], projects: [] }
  })

  it('calls GET /v1/schedulers/filter-options on mount', async () => {
    renderPage('/schedulers')
    await waitFor(() => {
      expect(schedulersStore.filterOptions.resources).toHaveLength(2)
    })
  })

  it('shows resource names in the Resource filter dropdown', async () => {
    const { container } = renderPage('/schedulers')
    await waitFor(() => {
      expect(schedulersStore.filterOptions.resources).toHaveLength(2)
    })
    // Resource is the second .p-multiselect (Project first, Resource second)
    const triggers = container.querySelectorAll('.p-multiselect')
    fireEvent.click(triggers[1])
    expect(screen.getByText('Daily Jira Reporter')).toBeInTheDocument()
    expect(screen.getByText('Sales Pipeline Sync')).toBeInTheDocument()
  })

  it('shows project names and a search input in the Project filter dropdown', async () => {
    mockAPI('GET', 'v1/user', {
      user_id: 'user-id',
      email: 'user@example.com',
      name: 'Regular User',
      username: 'regularuser',
      is_admin: false,
      is_maintainer: false,
      user_type: 'INTERNAL',
      applications: ['demo'],
      applications_admin: [],
      projects: [{ name: 'Platform Team', is_project_admin: false }],
    })
    const { container } = renderPage('/schedulers')
    await waitFor(() => {
      expect(schedulersStore.filterOptions.projects).toHaveLength(1)
    })
    const triggers = container.querySelectorAll('.p-multiselect')
    fireEvent.click(triggers[0])
    await waitFor(() => {
      expect(screen.getByText('Platform Team')).toBeInTheDocument()
    })
    expect(document.querySelector('.p-multiselect-panel input[type="text"]')).toBeInTheDocument()
  })

  it('accepts ownerType in fetchSchedulers query', async () => {
    mockAPI('GET', 'v1/schedulers', mockSchedulersResponse)
    await schedulersStore.fetchSchedulers({ ownerType: IntegrationOption.USER })
    expect(schedulersStore.schedulers).toBeDefined()
  })

  describe('multi-value URL filters', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      window.history.replaceState({}, '', '/')
    })

    it('restores multi-value projectId/resourceId from the URL', async () => {
      const url = '/schedulers?projectId=A&projectId=B&resourceId=r1'
      window.history.replaceState({}, '', url)
      const spy = vi.spyOn(schedulersStore, 'fetchSchedulers')
      renderPage(url)
      await waitFor(() => {
        expect(spy).toHaveBeenCalledWith(
          expect.objectContaining({ projectId: ['A', 'B'], resourceId: ['r1'] })
        )
      })
    })

    it('treats a blank projectId param as no selection', async () => {
      const url = '/schedulers?projectId='
      window.history.replaceState({}, '', url)
      const spy = vi.spyOn(schedulersStore, 'fetchSchedulers')
      renderPage(url)
      await waitFor(() => {
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ projectId: [] }))
      })
    })
  })

  describe('Scheduler Type switch', () => {
    it('renders the type switch with only User option for non-admin users', async () => {
      // default v1/user mock in setupTests returns is_admin: false — no override needed
      renderPage('/schedulers')
      await waitFor(() => {
        expect(schedulersStore.schedulers).toBeDefined()
      })
      expect(screen.getByText('Scheduler Type:')).toBeInTheDocument()
      // PrimeReact SelectButton renders options as role="button" divs
      const switchWrapper = screen.getByText('Scheduler Type:').closest('div')!.parentElement!
      const optionButtons = switchWrapper.querySelectorAll('[role="button"]')
      expect(optionButtons).toHaveLength(1)
      expect(optionButtons[0]).toHaveTextContent('User')
    })

    it('always renders the Create button', async () => {
      renderPage('/schedulers')
      await waitFor(() => {
        expect(schedulersStore.schedulers).toBeDefined()
      })
      expect(screen.getByText('Create')).toBeInTheDocument()
    })

    it('renders the type switch for admin users', async () => {
      mockAPI('GET', 'v1/user', {
        user_id: 'admin-id',
        email: 'admin@example.com',
        name: 'Admin User',
        username: 'adminuser',
        is_admin: true,
        is_maintainer: false,
        user_type: 'INTERNAL',
        applications: ['demo'],
        applications_admin: ['demo'],
      })
      renderPage('/schedulers')
      await waitFor(() => {
        expect(screen.getByText('Scheduler Type:')).toBeInTheDocument()
      })
    })
  })

  describe('Run now action', () => {
    const buildScheduler = (isEnabled: boolean) => ({
      id: 's1',
      name: 'Nightly Sync',
      resource: { id: 'r1', name: 'Daily Jira Reporter', type: 'Assistant' },
      project: { id: 'p1', name: 'Platform Team' },
      schedule: { cron: '0 0 * * *', description: 'Every day', timezone: 'UTC', nextRunAt: null },
      isEnabled,
      lastRun: null,
    })

    const mockSchedulers = (isEnabled: boolean) =>
      mockAPI('GET', 'v1/schedulers', {
        items: [buildScheduler(isEnabled)],
        pagination: { page: 0, per_page: 10, total: 1, pages: 1 },
      })

    const openRowMenu = async () => {
      renderPage('/schedulers')
      const row = (await screen.findByText('Nightly Sync')).closest('tr')!
      await userEvent.click(within(row).getByRole('button', { name: /More options/ }))
    }

    const runNowCalls = () =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.filter(
          ([url, init]) =>
            (url as string).includes('v1/schedulers/s1/run') && init?.method === 'POST'
        )

    beforeEach(() => {
      mockRouterState.push.mockClear()
      vi.mocked(toaster.error).mockClear()
    })

    it('runs an enabled scheduler after confirmation and opens the new run', async () => {
      mockSchedulers(true)
      mockAPI('POST', 'v1/schedulers/s1/run', {
        id: 'run-1',
        status: 'running',
        trigger: 'manual',
        startedAt: '2026-10-05T10:00:00Z',
      })
      await openRowMenu()

      await userEvent.click(await screen.findByRole('menuitem', { name: 'Run now' }))
      expect(runNowCalls()).toHaveLength(0)
      await userEvent.click(await screen.findByRole('button', { name: 'Run now' }))

      await waitFor(() =>
        expect(mockRouterState.push).toHaveBeenCalledWith('/schedulers/s1/runs/run-1')
      )
      expect(runNowCalls()).toHaveLength(1)
      expect(toaster.error).not.toHaveBeenCalled()
    })

    it('disables Run now for a disabled scheduler', async () => {
      mockSchedulers(false)
      await openRowMenu()

      expect(await screen.findByRole('menuitem', { name: 'Run now' })).toBeDisabled()
    })

    it.each([404, 409, 400])(
      'does not navigate and shows a single error toast when the API returns %i',
      async (status) => {
        mockSchedulers(true)
        mockAPI('POST', 'v1/schedulers/s1/run', { error: { message: 'Cannot run' } }, status)
        await openRowMenu()

        await userEvent.click(await screen.findByRole('menuitem', { name: 'Run now' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Run now' }))

        await waitFor(() => expect(toaster.error).toHaveBeenCalledTimes(1))
        expect(mockRouterState.push).not.toHaveBeenCalled()
      }
    )

    it('does not navigate and shows an error toast when the request fails without a response', async () => {
      mockSchedulers(true)
      requestRegistry.set('POST:v1/schedulers/s1/run', {
        factory: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      await openRowMenu()

      await userEvent.click(await screen.findByRole('menuitem', { name: 'Run now' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Run now' }))

      await waitFor(() => expect(toaster.error).toHaveBeenCalledTimes(1))
      expect(toaster.error).toHaveBeenCalledWith('Failed to start scheduler run')
      expect(mockRouterState.push).not.toHaveBeenCalled()
    })
  })
})
