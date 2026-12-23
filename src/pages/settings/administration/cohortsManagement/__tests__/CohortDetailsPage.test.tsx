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

import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
} from '@/constants/routes'
import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { useVueRouter } from '@/hooks/useVueRouter'
import { cohortsStore } from '@/store/cohorts'

import CohortDetailsPage from '../CohortDetailsPage'

const layoutMounted = vi.hoisted(() => vi.fn())

vi.unmock('valtio')
vi.mock('../hooks/useCohortStatusWatch', () => ({ useCohortStatusWatch: vi.fn() }))
vi.mock('../CohortOverviewSection', () => ({ default: () => <div>overview tab</div> }))
vi.mock('../CohortMembersSection', () => ({ default: () => <div>members tab</div> }))
vi.mock('../CohortModelsSection', () => ({ default: () => <div>models tab</div> }))
vi.mock('@/pages/settings/components/SettingsLayout', async () => {
  const { useEffect } = await import('react')
  const SettingsLayoutMock = ({ content }: any) => {
    useEffect(() => {
      layoutMounted()
    }, [])
    return <div>{content}</div>
  }
  return { default: SettingsLayoutMock }
})

const openTab = (name: string) =>
  vi.mocked(useVueRouter).mockReturnValue({
    ...mockRouterState,
    name,
    params: { cohortId: 'c1' },
  } as never)

describe('CohortDetailsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cohortsStore.detail = { id: null, cohort: null, loading: false, error: null }
    vi.spyOn(cohortsStore, 'getCohort').mockResolvedValue({
      id: 'c1',
      name: 'Team',
      type: 'custom',
      attributes: {},
      member_count: 1,
      models: null,
      status: 'Ready',
      failure_reason: null,
    })
  })

  it('switches tabs without rebuilding the settings layout or loading the cohort again', async () => {
    openTab(COHORTS_MANAGEMENT_OVERVIEW)
    const { rerender } = render(<CohortDetailsPage />)
    expect(await screen.findByText('overview tab')).toBeInTheDocument()
    const loads = vi.mocked(cohortsStore.getCohort).mock.calls.length
    const mounts = layoutMounted.mock.calls.length

    openTab(COHORTS_MANAGEMENT_MEMBERS)
    await act(async () => rerender(<CohortDetailsPage />))
    expect(screen.getByText('members tab')).toBeInTheDocument()

    openTab(COHORTS_MANAGEMENT_MODELS)
    await act(async () => rerender(<CohortDetailsPage />))
    expect(screen.getByText('models tab')).toBeInTheDocument()

    expect(layoutMounted).toHaveBeenCalledTimes(mounts)
    expect(cohortsStore.getCohort).toHaveBeenCalledTimes(loads)
  })
})
