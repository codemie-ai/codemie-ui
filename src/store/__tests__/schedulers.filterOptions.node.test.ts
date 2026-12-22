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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { schedulersStore } from '@/store/schedulers'
import api from '@/utils/api'
import { IntegrationScope } from '@/utils/integrationScope'

vi.mock('@/utils/api', () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}))

const mockFilterOptionsResponse = {
  resources: [
    { id: 'r1', name: 'Daily Jira Reporter', type: 'Assistant' },
    { id: 'r2', name: 'Sales Pipeline Sync', type: 'Workflow' },
  ],
  projects: [
    { id: 'p1', name: 'Platform Team' },
    { id: 'p2', name: 'Growth Squad' },
  ],
}

describe('schedulersStore.fetchFilterOptions', () => {
  beforeEach(() => {
    schedulersStore.filterOptions = { resources: [], projects: [] }
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('populates filterOptions.resources from GET /v1/schedulers/filter-options', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockFilterOptionsResponse),
    } as Response)

    await schedulersStore.fetchFilterOptions()

    expect(api.get).toHaveBeenCalledWith('v1/schedulers/filter-options', {
      params: { ownerType: 'all' },
    })
    expect(schedulersStore.filterOptions.resources).toEqual(mockFilterOptionsResponse.resources)
  })

  it('populates filterOptions.projects from GET /v1/schedulers/filter-options', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockFilterOptionsResponse),
    } as Response)

    await schedulersStore.fetchFilterOptions()

    expect(schedulersStore.filterOptions.projects).toEqual(mockFilterOptionsResponse.projects)
  })

  it('forwards scope to the filter-options request', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      json: () => Promise.resolve(mockFilterOptionsResponse),
    } as Response)

    await schedulersStore.fetchFilterOptions(IntegrationScope.PROJECT)

    expect(api.get).toHaveBeenCalledWith('v1/schedulers/filter-options', {
      params: { ownerType: 'project' },
    })
  })

  it('keeps the latest options when an earlier request resolves last', async () => {
    const opts = (name: string) => ({
      json: () => Promise.resolve({ resources: [], projects: [{ id: name, name }] }),
    })
    let resolveFirst: (v: Response) => void = () => {}
    vi.mocked(api.get)
      .mockReturnValueOnce(
        new Promise<Response>((r) => {
          resolveFirst = r
        })
      )
      .mockResolvedValueOnce(opts('second') as unknown as Response)

    const first = schedulersStore.fetchFilterOptions(IntegrationScope.USER)
    await schedulersStore.fetchFilterOptions(IntegrationScope.PROJECT)
    resolveFirst(opts('first') as unknown as Response)
    await first

    expect(schedulersStore.filterOptions.projects).toEqual([{ id: 'second', name: 'second' }])
  })
})
