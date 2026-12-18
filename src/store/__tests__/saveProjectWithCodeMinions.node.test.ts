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

import { saveProjectWithCodeMinions } from '@/store/saveProjectWithCodeMinions'

const hoisted = vi.hoisted(() => ({
  client: { listEnabledProjects: vi.fn(), setProjectEnabled: vi.fn() },
  updateProject: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/store/codeminions', () => ({
  codeminionsClient: hoisted.client,
  isCodeMinionsMock: false,
}))
vi.mock('@/store/user', () => ({ userStore: { getUserById: vi.fn() } }))
vi.mock('@/store/projects', () => ({ projectsStore: { updateProject: hoisted.updateProject } }))
vi.mock('@/utils/toaster', () => ({ default: { error: hoisted.toastError } }))

const saved = (name: string) => ({ id: name, name } as never)

describe('saveProjectWithCodeMinions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('makes no CodeMinions call and strips the switch from the project body when it is unchanged', async () => {
    hoisted.updateProject.mockResolvedValue(saved('alpha'))

    const outcome = await saveProjectWithCodeMinions('alpha', {
      display_name: 'Alpha',
    })

    expect(outcome).toEqual({ ok: true, savedProject: saved('alpha') })
    expect(hoisted.updateProject).toHaveBeenCalledWith('alpha', { display_name: 'Alpha' })
    expect(hoisted.client.setProjectEnabled).not.toHaveBeenCalled()
  })

  it('makes no PUT when the project save fails, and keeps the error for the caller', async () => {
    const failure = new Error('409')
    hoisted.updateProject.mockRejectedValue(failure)

    await expect(
      saveProjectWithCodeMinions('alpha', { name: 'beta', codeminions_enabled: true })
    ).rejects.toBe(failure)

    expect(hoisted.client.setProjectEnabled).not.toHaveBeenCalled()
  })

  it('PUTs the switch under the saved name after a rename', async () => {
    hoisted.updateProject.mockResolvedValue(saved('beta'))
    hoisted.client.setProjectEnabled.mockResolvedValue({
      project: 'beta',
      enabled: true,
      updated_by: 'u1',
      updated_at: '2026-11-23T10:00:00Z',
    })

    const outcome = await saveProjectWithCodeMinions('alpha', {
      name: 'beta',
      codeminions_enabled: true,
    })

    expect(hoisted.updateProject).toHaveBeenCalledWith('alpha', { name: 'beta' })
    expect(hoisted.client.setProjectEnabled).toHaveBeenCalledWith('beta', true)
    expect(outcome).toEqual({ ok: true, savedProject: saved('beta') })
  })

  it('returns ok false with the saved project when the switch PUT fails', async () => {
    hoisted.updateProject.mockResolvedValue(saved('beta'))
    hoisted.client.setProjectEnabled.mockRejectedValue(new Error('500'))

    const outcome = await saveProjectWithCodeMinions('alpha', {
      name: 'beta',
      codeminions_enabled: false,
    })

    expect(outcome).toEqual({ ok: false, savedProject: saved('beta') })
    expect(hoisted.toastError).toHaveBeenCalledWith('Project saved, CodeMinions not')
  })
})
