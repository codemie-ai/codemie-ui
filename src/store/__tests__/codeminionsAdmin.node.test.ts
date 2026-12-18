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

import { codeminionsAdminStore, save } from '@/store/codeminionsAdmin'

const hoisted = vi.hoisted(() => ({
  client: { listEnabledProjects: vi.fn(), setProjectEnabled: vi.fn() },
  toastError: vi.fn(),
}))

vi.mock('@/store/codeminions', () => ({ codeminionsClient: hoisted.client }))
vi.mock('@/utils/toaster', () => ({ default: { error: hoisted.toastError } }))

const record = (project: string, enabled: boolean, updated_by = 'u1') => ({
  project,
  enabled,
  updated_by,
  updated_at: '2026-11-23T10:00:00Z',
})

describe('codeminionsAdminStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    codeminionsAdminStore.reset()
  })

  it('load stores the projects and resolves true', async () => {
    hoisted.client.listEnabledProjects.mockResolvedValue([record('a', true), record('b', false)])

    await expect(codeminionsAdminStore.load()).resolves.toBe(true)

    expect(codeminionsAdminStore.rows.map((r) => r.project)).toEqual(['a', 'b'])
    expect(codeminionsAdminStore.loading).toBe(false)
  })

  it('a failed load toasts the backend message and resolves false', async () => {
    hoisted.client.listEnabledProjects.mockRejectedValue({ parsedError: { message: 'Forbidden' } })

    await expect(codeminionsAdminStore.load()).resolves.toBe(false)

    expect(hoisted.toastError).toHaveBeenCalledWith('Forbidden')
    expect(codeminionsAdminStore.loading).toBe(false)
    expect(codeminionsAdminStore.error).toBe('Forbidden')
  })

  it('keeps a failed save error in the store and clears it on the next success', async () => {
    hoisted.client.setProjectEnabled.mockRejectedValueOnce({ parsedError: { message: 'Denied' } })
    await expect(save('a', true)).resolves.toBe(false)
    expect(codeminionsAdminStore.error).toBe('Denied')
    expect(codeminionsAdminStore.saving).toBe(false)

    hoisted.client.setProjectEnabled.mockResolvedValueOnce(record('a', true))
    await expect(save('a', true)).resolves.toBe(true)
    expect(codeminionsAdminStore.error).toBeNull()
  })

  it('reset clears the rows', async () => {
    hoisted.client.listEnabledProjects.mockResolvedValue([record('a', true)])
    await codeminionsAdminStore.load()

    codeminionsAdminStore.reset()

    expect(codeminionsAdminStore.rows).toEqual([])
  })

  describe('save', () => {
    beforeEach(async () => {
      hoisted.client.listEnabledProjects.mockResolvedValue([record('a', true)])
      await codeminionsAdminStore.load()
    })

    it('replaces the row with the saved record and resolves true', async () => {
      hoisted.client.setProjectEnabled.mockResolvedValue(record('a', false, 'u9'))

      await expect(save('a', false)).resolves.toBe(true)

      expect(hoisted.client.setProjectEnabled).toHaveBeenCalledWith('a', false)
      expect(codeminionsAdminStore.rows).toEqual([record('a', false, 'u9')])
    })

    it('adds the row for a project not yet listed', async () => {
      hoisted.client.setProjectEnabled.mockResolvedValue(record('new', true))

      await save('new', true)

      expect(codeminionsAdminStore.rows.map((r) => r.project)).toEqual(['a', 'new'])
    })

    it('a failed save toasts the backend message, resolves false and leaves the row', async () => {
      hoisted.client.setProjectEnabled.mockRejectedValue({ parsedError: { message: 'Nope' } })

      await expect(save('a', false)).resolves.toBe(false)

      expect(hoisted.toastError).toHaveBeenCalledWith('Nope')
      expect(codeminionsAdminStore.rows).toEqual([record('a', true)])
    })
  })
})
