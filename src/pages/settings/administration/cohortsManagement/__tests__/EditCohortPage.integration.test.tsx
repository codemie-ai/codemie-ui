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

import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import {
  COHORTS_MANAGEMENT,
  COHORTS_MANAGEMENT_EDIT,
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
  COHORTS_PATH,
} from '@/constants/routes'
import { history, useHistoryStack } from '@/hooks/appLevel/useHistoryStack'
import { setRouter } from '@/routerInstance'
import { Cohort, cohortsStore, EnrichmentUser } from '@/store/cohorts'
import { requestUrl } from '@/tests/requestUrl'
import toaster from '@/utils/toaster'

import EditCohortPage from '../EditCohortPage'

// The real router: where Back, Cancel and Save lead is part of what is tested.
vi.unmock('@/hooks/useVueRouter')

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ contentTitle, content, onBack }: any) => (
    <div>
      <h1>{contentTitle}</h1>
      <button type="button" onClick={onBack}>
        Back
      </button>
      {content}
    </div>
  ),
}))

vi.mock('../components/AttributeFilterSelect', () => ({
  default: ({ attribute, onChange }: any) => (
    <button type="button" aria-label={`filter ${attribute}`} onClick={() => onChange(['Poland'])} />
  ),
}))

const COHORT_PATH = `${COHORTS_PATH}/c1`
const EDIT_PATH = `${COHORT_PATH}/edit`

const cohort: Cohort = {
  id: 'c1',
  name: 'Team',
  type: 'custom',
  attributes: {},
  member_count: 23,
  models: null,
  status: 'Ready',
  failure_reason: null,
}

const person = (email: string, country: string | null, inCohort: boolean): EnrichmentUser => ({
  email,
  name: null,
  first_name: null,
  last_name: null,
  country,
  job_title: null,
  primary_skill: null,
  job_title_group: null,
  in_cohort: inCohort,
})

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}@x.com`)

// 23 members first (one of them no longer a platform user), then 16 others, as the backend orders them.
const PEOPLE = [
  person('gone@x.com', null, true),
  ...numbered('m', 22).map((email) => person(email, 'Poland', true)),
  person('de@x.com', 'Germany', false),
  ...numbered('o', 15).map((email) => person(email, 'Poland', false)),
]

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const refusal = (status: number, message: string, details: string) =>
  json({ error: { message, details, help: null } }, status)

const listUsers = (params: URLSearchParams) => {
  const countries = params.getAll('country')
  const matching = PEOPLE.filter((p) => !countries.length || countries.includes(p.country ?? ''))
  const page = Number(params.get('page'))
  const perPage = Number(params.get('per_page'))
  return json({
    items: matching.slice(page * perPage, (page + 1) * perPage),
    total: matching.length,
    in_cohort_total: matching.filter((p) => p.in_cohort).length,
    page,
    per_page: perPage,
  })
}

const App = () => {
  useHistoryStack()
  return <Outlet />
}

describe('EditCohortPage', () => {
  let answers: {
    cohort: () => Response | Promise<Response>
    users: (p: URLSearchParams) => Response
    save: () => Response | Promise<Response>
  }
  let userQueries: URLSearchParams[]
  let saved: unknown[]

  beforeEach(() => {
    history.stack = []
    history.currentIndex = -1
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
    cohortsStore.list = []
    cohortsStore.creatingIds.clear()
    userQueries = []
    saved = []
    answers = {
      cohort: () => json(cohort),
      users: listUsers,
      save: () => json({ id: 'c1', name: 'Team', status: 'Ready', failure_reason: null }),
    }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(requestUrl(input), 'http://localhost')
      if (url.pathname.endsWith('/v1/admin/enrichment-users')) {
        userQueries.push(url.searchParams)
        return answers.users(url.searchParams)
      }
      if (!url.pathname.endsWith('/v1/admin/cohorts/c1')) return json(null)
      if (init?.method !== 'PATCH') return answers.cohort()
      saved.push(JSON.parse(init.body as string))
      return answers.save()
    })
  })

  const open = async (from?: string) => {
    const router = createMemoryRouter(
      [
        {
          element: <App />,
          children: [
            { id: COHORTS_MANAGEMENT, path: COHORTS_PATH, element: <p>Cohorts list</p> },
            { id: 'other', path: '/other', element: <p>Another page</p> },
            {
              id: COHORTS_MANAGEMENT_OVERVIEW,
              path: `${COHORTS_PATH}/:cohortId`,
              element: <p>Cohort overview</p>,
            },
            {
              id: COHORTS_MANAGEMENT_MEMBERS,
              path: `${COHORTS_PATH}/:cohortId/members`,
              element: <p>Cohort members</p>,
            },
            {
              id: COHORTS_MANAGEMENT_MODELS,
              path: `${COHORTS_PATH}/:cohortId/models`,
              element: <p>Cohort models</p>,
            },
            {
              id: COHORTS_MANAGEMENT_EDIT,
              path: `${COHORTS_PATH}/:cohortId/edit`,
              element: <EditCohortPage />,
            },
          ],
        },
      ],
      { initialEntries: [from ?? EDIT_PATH] }
    )
    setRouter(router)
    onTestFinished(() => router.dispose())
    render(<RouterProvider router={router} />)
    if (from) await act(async () => router.navigate(EDIT_PATH))
    return router
  }

  const openForm = async (from?: string) => {
    const router = await open(from)
    await screen.findByText('m01@x.com')
    return router
  }

  const button = (name: string) => screen.getByRole('button', { name })
  const rowCheckbox = (email: string) =>
    within(screen.getByText(email).closest('tr')!).getByRole('checkbox')
  const pageCheckbox = () => within(screen.getAllByRole('row')[0]).getByRole('checkbox')
  const nameField = () => screen.getByLabelText(/Cohort name/)
  const rename = async (name: string) => {
    await userEvent.clear(nameField())
    if (name) await userEvent.type(nameField(), name)
  }

  it('opens with the current name, the member count and the members ticked on every page', async () => {
    cohortsStore.detail = {
      id: 'c1',
      cohort: { ...cohort, name: 'Old name', member_count: 5 },
      loading: false,
      error: null,
    }
    await openForm()

    expect(screen.getByRole('heading', { name: 'Edit cohort' })).toBeInTheDocument()
    expect(nameField()).toHaveValue('Team')
    expect(screen.getByText('23 selected')).toBeInTheDocument()
    expect(userQueries.at(-1)?.get('cohort_id')).toBe('c1')
    expect(rowCheckbox('gone@x.com')).toBeChecked()
    expect(rowCheckbox('m19@x.com')).toBeChecked()
    expect(button('Save')).toBeDisabled()

    await userEvent.click(button('Next page'))
    expect(await screen.findByText('m22@x.com')).toBeInTheDocument()
    expect(rowCheckbox('m22@x.com')).toBeChecked()
    expect(rowCheckbox('o01@x.com')).not.toBeChecked()
  })

  it('keeps the settings layout in place while the cohort loads and asks for the people once', async () => {
    await open()
    const layoutTitle = screen.getByRole('heading', { name: 'Edit cohort' })
    expect(screen.queryByLabelText(/Cohort name/)).toBeNull()

    expect(await screen.findByText('m01@x.com')).toBeInTheDocument()

    expect(screen.getByRole('heading', { name: 'Edit cohort' })).toBe(layoutTitle)
    expect(userQueries).toHaveLength(1)
  })

  it('shows the form at once when the cohort is already loaded in the list', async () => {
    cohortsStore.list = [cohort]
    answers.cohort = () => new Promise<Response>(() => {})
    await open(COHORTS_PATH)

    expect(nameField()).toHaveValue('Team')
    expect(await screen.findByText('m01@x.com')).toBeInTheDocument()
    expect(screen.getByText('23 selected')).toBeInTheDocument()
  })

  it('sends only the unticked and the ticked person, then returns to the list', async () => {
    await openForm(COHORTS_PATH)
    await userEvent.click(rowCheckbox('m01@x.com'))
    expect(screen.getByText('22 selected (1 removed)')).toBeInTheDocument()
    await userEvent.click(button('Next page'))
    await screen.findByText('o01@x.com')
    await userEvent.click(rowCheckbox('o01@x.com'))
    expect(screen.getByText('23 selected (1 added, 1 removed)')).toBeInTheDocument()

    await userEvent.click(button('Save'))

    expect(await screen.findByText('Cohorts list')).toBeInTheDocument()
    expect(saved).toEqual([{ filters: {}, exceptions: ['m01@x.com'], chosen_ids: ['o01@x.com'] }])
    expect(toaster.success).toHaveBeenCalledWith('Cohort "Team" was updated')
  })

  it('sends the name when only its letter case changed', async () => {
    await openForm()
    await rename('TEAM')
    await userEvent.click(button('Save'))

    expect(await screen.findByText('Cohort overview')).toBeInTheDocument()
    expect(saved).toEqual([{ name: 'TEAM', filters: {}, exceptions: [], chosen_ids: [] }])
  })

  it('disables Save again when the change is undone or the name is empty', async () => {
    await openForm()
    await userEvent.click(rowCheckbox('m01@x.com'))
    expect(button('Save')).toBeEnabled()
    await userEvent.click(rowCheckbox('m01@x.com'))
    expect(button('Save')).toBeDisabled()
    await rename('')
    expect(button('Save')).toBeDisabled()
  })

  it('Select all adds the matching people to the current members', async () => {
    await openForm()
    expect(screen.queryByRole('button', { name: /Select all/ })).toBeNull()
    await userEvent.click(button('filter country'))
    await userEvent.click(await screen.findByRole('button', { name: 'Select all 37 users' }))

    expect(screen.getByText('38 selected (15 added)')).toBeInTheDocument()
    await userEvent.click(button('Save'))
    await screen.findByText('Cohort overview')
    expect(saved).toEqual([{ filters: { country: ['Poland'] }, exceptions: [], chosen_ids: [] }])
  })

  it('unticking the header checkbox removes the members of that page only', async () => {
    await openForm()
    await userEvent.click(pageCheckbox())
    expect(screen.getByText('3 selected (20 removed)')).toBeInTheDocument()
  })

  it('does not save a cohort without people', async () => {
    answers.cohort = () => json({ ...cohort, member_count: 1 })
    await openForm()
    await userEvent.click(rowCheckbox('m01@x.com'))
    expect(screen.getByText('0 selected (1 removed)')).toBeInTheDocument()
    expect(screen.getByText('A cohort needs at least one member.')).toBeInTheDocument()
    expect(button('Save')).toBeDisabled()
  })

  describe('while a save is running', () => {
    const startSave = async () => {
      let finish!: () => void
      const { save } = answers
      answers.save = () =>
        new Promise((resolve) => {
          finish = () => resolve(save() as Response)
        })
      const router = await openForm()
      await userEvent.click(rowCheckbox('m01@x.com'))
      await userEvent.click(button('Save'))
      await waitFor(() => expect(saved).toHaveLength(1))
      return { router, finish: () => act(async () => finish()) }
    }

    it('keeps the name and the people as they were sent', async () => {
      const { finish } = await startSave()
      await userEvent.type(nameField(), ' late')
      await userEvent.click(rowCheckbox('m02@x.com'))

      expect(nameField()).toHaveValue('Team')
      expect(screen.getByText('22 selected (1 removed)')).toBeInTheDocument()
      await finish()
      expect(await screen.findByText('Cohort overview')).toBeInTheDocument()
    })

    it('Cancel and Back do nothing', async () => {
      const { finish } = await startSave()
      expect(button('Cancel')).toBeDisabled()
      await userEvent.click(button('Back'))
      expect(screen.queryByRole('dialog')).toBeNull()

      await finish()
      expect(await screen.findByText('Cohort overview')).toBeInTheDocument()
    })

    it('does not pull the admin back from the page they left for', async () => {
      const { router, finish } = await startSave()
      await act(async () => router.navigate('/other'))
      await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
      await screen.findByText('Another page')

      await finish()
      await waitFor(() => expect(toaster.success).toHaveBeenCalled())
      expect(router.state.location.pathname).toBe('/other')
    })
  })

  it('shows why a save was refused and keeps the changes, guarded by the unsaved-changes popup', async () => {
    answers.save = () =>
      refusal(409, 'Cohort name already in use', 'A cohort with this name already exists')
    await openForm()
    await rename('Taken')
    await userEvent.click(rowCheckbox('m01@x.com'))
    await userEvent.click(button('Save'))

    expect(await screen.findByText(/A cohort with this name already exists/)).toBeInTheDocument()
    expect(nameField()).toHaveValue('Taken')
    expect(screen.getByText('22 selected (1 removed)')).toBeInTheDocument()
    expect(button('Save')).toBeEnabled()
    expect(toaster.success).not.toHaveBeenCalled()

    await userEvent.click(button('Cancel'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByText('Cohort overview')).toBeInTheDocument()
  })

  it.each([
    ['a predefined', { type: 'predefined', status: null }, /Predefined cohorts cannot be edited/],
    ['a Creating', { status: 'Creating' }, /still being created/],
    ['a Failed', { status: 'Failed' }, /failed to be created/],
  ])('shows a message instead of the form for %s cohort', async (_, state, message) => {
    answers.cohort = () => json({ ...cohort, ...state })
    await open()
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Cohort name/)).toBeNull()
    expect(userQueries).toEqual([])
  })

  it('shows a message instead of the form when a cohort from the list no longer exists', async () => {
    cohortsStore.list = [cohort]
    answers.cohort = () => refusal(404, 'Cohort not found', 'It was deleted')
    await open()

    expect(await screen.findByText('Failed to load cohort.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('shows a message for a missing cohort, and Retry loads it', async () => {
    answers.cohort = () => refusal(404, 'Cohort not found', "Cohort 'c1' not found")
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Cohort not found')
    expect(screen.queryByLabelText(/Cohort name/)).toBeNull()

    answers.cohort = () => json(cohort)
    await userEvent.click(button('Retry'))
    expect(await screen.findByLabelText(/Cohort name/)).toHaveValue('Team')
  })

  it.each([
    ['the list', COHORTS_PATH, 'Cohorts list'],
    ['the Members tab', `${COHORT_PATH}/members`, 'Cohort members'],
    ["the cohort's page after a direct opening", undefined, 'Cohort overview'],
  ])('Back and Cancel lead to %s', async (_, from, page) => {
    const router = await openForm(from)
    await userEvent.click(button('Back'))
    expect(await screen.findByText(page)).toBeInTheDocument()

    await act(async () => router.navigate(EDIT_PATH))
    await screen.findByText('m01@x.com')
    await userEvent.click(button('Cancel'))
    expect(await screen.findByText(page)).toBeInTheDocument()
  })

  it('shows no people of an earlier form when the user list fails to load', async () => {
    cohortsStore.users = [person('other-cohort@x.com', 'Poland', true)]
    cohortsStore.usersTotal = 1
    answers.users = () => refusal(500, 'Internal error', 'Try later')
    await open()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Try later'))
    expect(screen.queryByText('other-cohort@x.com')).toBeNull()
  })
})
