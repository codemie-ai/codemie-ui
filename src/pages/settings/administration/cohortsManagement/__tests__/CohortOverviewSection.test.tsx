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

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Cohort, cohortsStore } from '@/store/cohorts'

import CohortDetailsPage from '../CohortDetailsPage'
import { useCohortStatusWatch } from '../hooks/useCohortStatusWatch'

const { push } = mockRouterState

vi.unmock('valtio')

vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))

const cohort = (overrides: Partial<Cohort> = {}): Cohort => ({
  id: 'c1',
  name: 'Ukraine team',
  type: 'custom',
  attributes: {
    country: 'Ukraine',
    job_title: null,
    primary_skill: 'React',
    job_title_group: null,
  },
  member_count: 42,
  models: null,
  status: 'Ready',
  failure_reason: null,
  ...overrides,
})

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('CohortDetailsPage, Overview tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
    vi.mocked(useVueRouter).mockReturnValue({
      ...mockRouterState,
      params: { cohortId: 'c1' },
    } as never)
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(cohort())
  })

  it('shows the cohort card and the rules summary', async () => {
    render(<CohortDetailsPage />)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ukraine team' })
    ).toBeInTheDocument()
    expect(cohortsStore.getCohort).toHaveBeenCalledWith('c1')
    const card = screen.getByRole('region', { name: 'Cohort' })
    const field = (label: string) => within(card).getByText(label).nextElementSibling
    expect(field('Name')).toHaveTextContent('Ukraine team')
    expect(field('Type')).toHaveTextContent('Custom')
    expect(field('ID')).toHaveTextContent('c1')
    expect(within(card).queryByText('Status')).not.toBeInTheDocument()
    expect(field('Members')).toHaveTextContent('42')
    expect(field('Country')).toHaveTextContent('Ukraine')
    expect(field('Job title')).toHaveTextContent('-')
    expect(field('Primary skill')).toHaveTextContent('React')
    expect(field('Job title group')).toHaveTextContent('-')

    const rules = screen.getByRole('region', { name: 'Rules summary' })
    expect(within(rules).getByText('Models').nextElementSibling).toHaveTextContent('No restriction')
    expect(within(rules).queryByText('Default model')).not.toBeInTheDocument()
    expect(within(rules).getByText('How allowed models are applied')).toBeInTheDocument()
    const order = within(rules).getAllByRole('list')[0]
    expect(
      within(order)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual([
      'Models disabled on the platform are never allowed.',
      "In a project, the person's own model override decides. Without one, the project allowed-models list decides.",
      'The cohort models list decides everywhere else, and in projects that have neither.',
    ])
    expect(within(rules).getByText(/only the intersection/)).toBeInTheDocument()
    expect(within(rules).getByText('A person in both cohorts may use: Sonnet.')).toBeInTheDocument()
    expect(screen.queryByText(/follow Enrichment automatically/i)).not.toBeInTheDocument()
    expect(useCohortStatusWatch).toHaveBeenCalled()
  })

  it('shows Mixed only where the backend says so', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({
        attributes: { country: 'Mixed', job_title: null },
        mixed_values: { country: ['Poland', 'Ukraine'] },
      })
    )
    render(<CohortDetailsPage />)

    const card = await screen.findByRole('region', { name: 'Cohort' })
    expect(within(card).getAllByText('Mixed')).toHaveLength(1)
    expect(within(card).getByText('Mixed')).toHaveAttribute(
      'data-tooltip-content',
      'Poland, Ukraine'
    )
  })

  it('lists the default model first, with a badge, and opens the Models tab', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ models: ['gpt', 'claude'], default_model: 'claude' })
    )
    render(<CohortDetailsPage />)

    const rules = await screen.findByRole('region', { name: 'Rules summary' })
    const models = within(rules).getByText('Models').nextElementSibling!
    expect(models.textContent).toBe('claudeDefault, gpt Open Models')
    expect(within(models as HTMLElement).getByText('Default')).toBeInTheDocument()
    fireEvent.click(within(rules).getByRole('button', { name: 'Open Models' }))
    expect(push).toHaveBeenCalledWith({
      name: 'cohorts-management-models',
      params: { cohortId: 'c1' },
    })
  })

  it('shows the failure reason of a Failed cohort', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ status: 'Failed', failure_reason: 'interrupted', member_count: 0 })
    )
    render(<CohortDetailsPage />)

    expect(await screen.findByText('Creation failed')).toBeInTheDocument()
    expect(
      screen.getByText('interrupted. No limit applies to anyone because of this cohort.')
    ).toBeInTheDocument()
    const card = screen.getByRole('region', { name: 'Cohort' })
    expect(within(card).getByText('Members').nextElementSibling).toHaveTextContent('-')
  })

  it('says predefined members follow Enrichment automatically', async () => {
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue(
      cohort({ type: 'predefined', status: null, attributes: { country: 'Ukraine' } })
    )
    render(<CohortDetailsPage />)

    expect(
      await screen.findByText(
        'Members follow Enrichment automatically. This cohort cannot be edited or deleted; its models can be assigned and cleared on the Models tab.'
      )
    ).toBeInTheDocument()
    const card = screen.getByRole('region', { name: 'Cohort' })
    expect(within(card).getByText('Type').nextElementSibling).toHaveTextContent('Predefined')
    expect(within(card).queryByText('Status')).toBeNull()
  })

  it('routes the tabs by cohort id', async () => {
    render(<CohortDetailsPage />)
    await screen.findByRole('heading', { level: 1, name: 'Ukraine team' })

    expect(screen.queryAllByRole('tab')).toHaveLength(0)
    const nav = screen.getByRole('navigation', { name: 'Cohort sections' })
    const tabs = within(nav).getAllByRole('button')
    expect(tabs.map((t) => t.textContent)).toEqual(['Overview', 'Members', 'Models'])
    expect(tabs[0]).toHaveAttribute('aria-current', 'page')
    expect(tabs[1]).not.toHaveAttribute('aria-current')

    fireEvent.click(tabs[1])
    expect(push).toHaveBeenCalledWith({
      name: 'cohorts-management-members',
      params: { cohortId: 'c1' },
    })
    fireEvent.click(tabs[2])
    expect(push).toHaveBeenCalledWith({
      name: 'cohorts-management-models',
      params: { cohortId: 'c1' },
    })
  })

  it('shows the banner with Retry when the load fails', async () => {
    const getCohort = vi.spyOn(cohortsStore, 'getCohort')
    getCohort.mockRejectedValueOnce(new Error('boom'))
    render(<CohortDetailsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load cohort.')
    expect(screen.getByRole('alert')).toHaveTextContent('boom')

    getCohort.mockResolvedValueOnce(cohort())
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ukraine team' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a Creating cohort as being resolved and reloads when it settles', async () => {
    const getCohort = vi
      .spyOn(cohortsStore, 'getCohort')
      .mockResolvedValue(cohort({ status: 'Creating', attributes: {}, member_count: null }))
    render(<CohortDetailsPage />)
    await screen.findByRole('heading', { level: 1, name: 'Ukraine team' })
    expect(screen.getByText('Cohort is being created')).toBeInTheDocument()
    const card = screen.getByRole('region', { name: 'Cohort' })
    expect(within(card).getByText('Members').nextElementSibling).toHaveTextContent('Being resolved')
    expect(within(card).getAllByText('...')).toHaveLength(4)

    const onSettled = vi.mocked(useCohortStatusWatch).mock.calls.at(-1)![0]
    expect(onSettled).toEqual(expect.any(Function))
    getCohort.mockResolvedValue(cohort())
    await act(async () => {
      onSettled!()
    })
    expect(screen.queryByText('Cohort is being created')).toBeNull()
    expect(
      within(screen.getByRole('region', { name: 'Cohort' })).getByText('Members').nextElementSibling
    ).toHaveTextContent('42')
  })

  it('loads nothing and says so when the route has no cohort id', async () => {
    vi.mocked(useVueRouter).mockReturnValue({ ...mockRouterState, params: {} } as never)
    render(<CohortDetailsPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No cohort is selected.')
    expect(cohortsStore.getCohort).not.toHaveBeenCalled()
  })

  it('ignores a slower response for a previous cohort', async () => {
    const slow = deferred<Cohort>()
    vi.spyOn(cohortsStore, 'getCohort')
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(cohort({ id: 'c2', name: 'Second team' }))
    const { rerender } = render(<CohortDetailsPage />)
    vi.mocked(useVueRouter).mockReturnValue({
      ...mockRouterState,
      params: { cohortId: 'c2' },
    } as never)
    rerender(<CohortDetailsPage />)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Second team' })
    ).toBeInTheDocument()
    await act(async () => slow.resolve(cohort()))
    expect(screen.queryByRole('heading', { level: 1, name: 'Ukraine team' })).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Second team' })).toBeInTheDocument()
  })
})
