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
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

const row = (id: string, scope: 'user' | 'project') =>
  ({ id, scope, name: id, project: { id: 'p', name: 'p' } } as any)

describe('schedulersStore.deleteScheduler', () => {
  beforeEach(() => {
    vi.mocked(api.delete).mockReset()
    vi.mocked(api.delete).mockResolvedValue({ json: async () => ({}) } as Response)
    schedulersStore.schedulers = [row('a', 'user'), row('b', 'project')]
  })

  it('deletes a project row through the project setting path', async () => {
    await schedulersStore.deleteScheduler(IntegrationScope.PROJECT, 'b')

    expect(api.delete).toHaveBeenCalledWith('v1/settings/project/b')
    expect(schedulersStore.schedulers.map((s) => s.id)).toEqual(['a'])
  })

  it('deletes a user row through the user setting path', async () => {
    await schedulersStore.deleteScheduler(IntegrationScope.USER, 'a')

    expect(api.delete).toHaveBeenCalledWith('v1/settings/user/a')
    expect(schedulersStore.schedulers.map((s) => s.id)).toEqual(['b'])
  })
})

describe('schedulersStore.toggleScheduler', () => {
  beforeEach(() => {
    vi.mocked(api.patch).mockReset()
    schedulersStore.schedulers = [{ ...row('a', 'project'), isEnabled: true }]
  })

  it('keeps the row scope when the response omits it', async () => {
    vi.mocked(api.patch).mockResolvedValue({
      json: async () => ({ id: 'a', name: 'a', isEnabled: false }),
    } as Response)

    await schedulersStore.toggleScheduler('a', false)

    expect(schedulersStore.schedulers[0].scope).toBe('project')
    expect(schedulersStore.schedulers[0].isEnabled).toBe(false)
    expect(schedulersStore.schedulers[0].project).toEqual({ id: 'p', name: 'p' })
  })
})
