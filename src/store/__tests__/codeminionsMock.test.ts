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

import { describe, expect, it } from 'vitest'

import { createMockCodeMinionsClient, mockUserName } from '@/store/codeminionsMock'

const memoryStorage = (): Storage => {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, String(value))
    },
  }
}

describe('createMockCodeMinionsClient per-project enablement', () => {
  it('seeds mock-project as enabled and lists it', async () => {
    const client = createMockCodeMinionsClient(memoryStorage())

    await expect(client.getProjectEnablement('mock-project')).resolves.toEqual({
      project: 'mock-project',
      enabled: true,
    })
    const list = await client.listEnabledProjects()
    expect(list).toEqual([expect.objectContaining({ project: 'mock-project', enabled: true })])
  })

  it('switches a project off and on', async () => {
    const client = createMockCodeMinionsClient(memoryStorage())
    const record = await client.setProjectEnabled('mock-project', false)

    expect(record).toMatchObject({ project: 'mock-project', enabled: false })
    expect(record.updated_by).toBeTruthy()
    await expect(client.getProjectEnablement('mock-project')).resolves.toMatchObject({
      enabled: false,
    })

    await client.setProjectEnabled('mock-project', true)
    await expect(client.getProjectEnablement('mock-project')).resolves.toMatchObject({
      enabled: true,
    })
  })

  it('setProjectEnabled on an unknown project rejects 404 Project not found', async () => {
    const client = createMockCodeMinionsClient(memoryStorage())

    await expect(client.setProjectEnabled('no-such-project', true)).rejects.toMatchObject({
      status: 404,
      parsedError: { message: 'Project not found' },
    })
  })

  it('records persist across a re-created client', async () => {
    const storage = memoryStorage()
    await createMockCodeMinionsClient(storage).setProjectEnabled('mock-project', false)

    const again = createMockCodeMinionsClient(storage)

    await expect(again.getProjectEnablement('mock-project')).resolves.toMatchObject({
      enabled: false,
    })
  })

  it('mockUserName resolves the changer id', () => {
    expect(mockUserName('mock-admin')).toBe('Mock Admin')
    expect(mockUserName('someone')).toBe('someone')
  })
})

describe('createMockCodeMinionsClient public host groups', () => {
  it('listPublicHostGroups returns groups with the PublicHostGroup shape', async () => {
    const groups = await createMockCodeMinionsClient(memoryStorage()).listPublicHostGroups('any')

    expect(groups.length).toBeGreaterThan(0)
    for (const group of groups) {
      expect(typeof group.id).toBe('string')
      expect(typeof group.label).toBe('string')
      expect(Array.isArray(group.hosts)).toBe(true)
      expect(typeof group.available).toBe('boolean')
    }
  })
})
