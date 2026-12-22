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

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { schedulersStore } from '@/store/schedulers'
import { requestRegistry } from '@/test-utils/_mock-state'
import { mockAPI, renderPage } from '@/test-utils/integration'
import api from '@/utils/api'
import { IntegrationScope } from '@/utils/integrationScope'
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

  it('accepts scope in fetchSchedulers query', async () => {
    mockAPI('GET', 'v1/schedulers', mockSchedulersResponse)
    await schedulersStore.fetchSchedulers({ scope: IntegrationScope.USER })
    expect(schedulersStore.schedulers).toBeDefined()
  })

  describe('multi-value URL filters', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      globalThis.history.replaceState({}, '', '/')
    })

    it('restores multi-value projectId/resourceId from the URL', async () => {
      const url = '/schedulers?projectId=A&projectId=B&resourceId=r1'
      globalThis.history.replaceState({}, '', url)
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
      globalThis.history.replaceState({}, '', url)
      const spy = vi.spyOn(schedulersStore, 'fetchSchedulers')
      renderPage(url)
      await waitFor(() => {
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ projectId: [] }))
      })
    })
  })

  describe('unified scope list', () => {
    const adminUser = {
      user_id: 'admin-id',
      email: 'admin@example.com',
      name: 'Admin User',
      username: 'adminuser',
      is_admin: true,
      is_maintainer: false,
      user_type: 'INTERNAL',
      applications: ['demo'],
      applications_admin: ['demo'],
    }
    const row = (id: string, scope: 'user' | 'project') => ({
      id,
      name: `sched-${id}`,
      scope,
      resource: { id: 'r1', name: 'Res', type: 'Assistant' },
      project: { id: 'p1', name: 'demo' },
      schedule: { cron: '0 * * * *', description: 'Hourly', timezone: 'UTC', nextRunAt: null },
      isEnabled: true,
      lastRun: null,
    })
    const mixedRows = {
      items: [row('u1', 'user'), row('p1', 'project')],
      pagination: { page: 0, per_page: 10, total: 2, pages: 1 },
    }

    afterEach(() => {
      vi.restoreAllMocks()
      globalThis.history.replaceState({}, '', '/')
      globalThis.localStorage.clear()
    })

    const openRowMenu = async (name: string) => {
      const cell = await screen.findByText(name)
      const tr = cell.closest('tr') as HTMLElement
      fireEvent.click(within(tr).getByRole('button', { name: /more options/i }))
    }

    it('renders no Scheduler Type switch and shows mixed rows with scope badges', async () => {
      mockAPI('GET', 'v1/schedulers', mixedRows)
      renderPage('/schedulers')
      expect(await screen.findByText('sched-u1')).toBeInTheDocument()
      expect(screen.getByText('sched-p1')).toBeInTheDocument()
      expect(screen.queryByText('Scheduler Type:')).not.toBeInTheDocument()
      expect(screen.getAllByText('User').length).toBeGreaterThan(0)
      expect(screen.getAllByText('Project').length).toBeGreaterThan(0)
    })

    it('hides the Scope filter for a member and fetches with scope user', async () => {
      const spy = vi.spyOn(schedulersStore, 'fetchSchedulers')
      const { container } = renderPage('/schedulers')
      await waitFor(() => {
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ scope: 'user' }))
      })
      expect(container.querySelector('input[name="scope"]')).toBeNull()
    })

    it('shows the Scope filter for an admin, defaults to all and refetches on Project', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      const fetchSpy = vi.spyOn(schedulersStore, 'fetchSchedulers')
      const optionsSpy = vi.spyOn(schedulersStore, 'fetchFilterOptions')
      const { container } = renderPage('/schedulers')
      await waitFor(() => {
        expect(container.querySelector('input[name="scope"]')).not.toBeNull()
      })
      const inputs = container.querySelectorAll<HTMLInputElement>('input[name="scope"]')
      expect(inputs[0]).toBeChecked()
      fireEvent.click(inputs[2])
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'project' }))
      })
      expect(optionsSpy).toHaveBeenLastCalledWith('project')
    })

    it('sends the chosen scope to the API as ownerType, together with other filters', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      const url = '/schedulers?scope=user&status=enabled'
      globalThis.history.replaceState({}, '', url)
      const getSpy = vi.spyOn(api, 'get')
      renderPage(url)
      await waitFor(() => {
        expect(getSpy).toHaveBeenCalledWith(
          'v1/schedulers',
          expect.objectContaining({
            params: expect.objectContaining({ ownerType: 'user', status: 'enabled' }),
          })
        )
      })
      expect(getSpy).toHaveBeenCalledWith('v1/schedulers/filter-options', {
        params: { ownerType: 'user' },
      })
    })

    it.each([
      ['project', 'project'],
      ['user', 'user'],
      [undefined, 'user'],
    ] as const)(
      'Create opens /schedulers/new preselecting scope for filter %s',
      async (filterScope, expected) => {
        mockAPI('GET', 'v1/user', adminUser)
        mockRouterState.push.mockClear()
        const url = filterScope ? `/schedulers?scope=${filterScope}` : '/schedulers'
        globalThis.history.replaceState({}, '', url)
        const { container } = renderPage(url)
        await waitFor(() => {
          expect(container.querySelector('input[name="scope"]')).not.toBeNull()
        })
        fireEvent.click(screen.getByRole('button', { name: /create/i }))
        expect(mockRouterState.push).toHaveBeenLastCalledWith({
          path: '/schedulers/new',
          query: { scope: expected },
        })
      }
    )

    it('routes edit by row scope', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      mockAPI('GET', 'v1/schedulers', mixedRows)
      mockRouterState.push.mockClear()
      renderPage('/schedulers')

      await openRowMenu('sched-p1')
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
      expect(mockRouterState.push).toHaveBeenLastCalledWith(
        expect.objectContaining({ path: '/schedulers/project/edit' })
      )

      await openRowMenu('sched-u1')
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
      expect(mockRouterState.push).toHaveBeenLastCalledWith(
        expect.objectContaining({ path: '/schedulers/user/edit' })
      )
    })

    it('deletes a project row through the project scope', async () => {
      mockAPI('GET', 'v1/user', adminUser)
      mockAPI('GET', 'v1/schedulers', mixedRows)
      const deleteSpy = vi.spyOn(schedulersStore, 'deleteScheduler').mockResolvedValue()
      renderPage('/schedulers')
      await openRowMenu('sched-p1')
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
      fireEvent.click(await screen.findByRole('button', { name: /confirm|yes|delete/i }))
      await waitFor(() => {
        expect(deleteSpy).toHaveBeenCalledWith('project', 'p1')
      })
    })

    it('hides Edit and Delete on a project row for a non-admin', async () => {
      mockAPI('GET', 'v1/schedulers', mixedRows)
      renderPage('/schedulers')
      await openRowMenu('sched-p1')
      await screen.findByRole('menuitem', { name: /view details/i })
      expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()
    })

    it('keeps the badge and actions after a toggle response without scope', async () => {
      mockAPI('GET', 'v1/schedulers', mixedRows)
      mockAPI('PATCH', 'v1/schedulers/u1', {
        ...row('u1', 'user'),
        scope: undefined,
        isEnabled: false,
      })
      renderPage('/schedulers')
      await openRowMenu('sched-u1')
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Disable' }))
      await waitFor(() => {
        expect(schedulersStore.schedulers[0].isEnabled).toBe(false)
      })
      expect(schedulersStore.schedulers[0].scope).toBe('user')
      await openRowMenu('sched-u1')
      expect(await screen.findByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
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
