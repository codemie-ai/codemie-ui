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

import { describe, it, expect, vi, beforeEach } from 'vitest'

import { analyticsStore, isHostedUsageNotAvailable } from '@/store/analytics'
import { TimePeriod } from '@/types/analytics'
import api from '@/utils/api'

const mockOk = () =>
  vi.spyOn(api, 'get').mockResolvedValue({
    json: async () => ({ items: [] }),
  } as unknown as Response)

describe('analytics hosted usage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('requests the hosted apps usage list with the given params', async () => {
    const spy = mockOk()
    const params = {
      time_period: TimePeriod.LAST_7_DAYS,
      sort: 'opens' as const,
      page: 0,
      per_page: 10,
    }

    await analyticsStore.fetchHostedAppsUsage(params)

    expect(spy).toHaveBeenCalledWith(
      'v1/analytics/hosted-applications/usage',
      expect.objectContaining({ params })
    )
  })

  it('sends empty project and user filters as absent, not as empty arrays', async () => {
    const spy = mockOk()

    await analyticsStore.fetchHostedAppsUsage({
      projects: [],
      users: [],
      sort: 'opens',
      page: 0,
      per_page: 10,
    })

    const sent = (spy.mock.calls[0][1] as { params: Record<string, unknown> }).params
    expect(sent.projects).toBeFalsy()
    expect(sent.users).toBeFalsy()
  })

  it('encodes the app id and sends only the view when requesting one app usage', async () => {
    const spy = mockOk()

    await analyticsStore.fetchHostedAppUsage('a/b', 'weekly_6m')

    expect(spy).toHaveBeenCalledWith(
      'v1/analytics/hosted-applications/a%2Fb/usage',
      expect.objectContaining({ params: { view: 'weekly_6m' } })
    )
  })

  it('maps only a 404 to not available', () => {
    expect(isHostedUsageNotAvailable({ status: 404 })).toBe(true)
    expect(isHostedUsageNotAvailable({ status: 403 })).toBe(false)
    expect(isHostedUsageNotAvailable(null)).toBe(false)
  })
})
