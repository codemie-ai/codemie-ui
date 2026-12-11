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

import { codeminionsClient } from '@/store/codeminions'

const mockGet = vi.fn()
const mockPut = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    put: (...args: unknown[]) => mockPut(...args),
  },
}))

const respond = (data: unknown) => ({ json: () => Promise.resolve(data) })
const opts = { skipErrorHandling: true }

describe('codeminionsClient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getProjectEnablement GETs the encoded project and returns the parsed body', async () => {
    mockGet.mockResolvedValue(respond({ project: 'a b', enabled: true }))

    const result = await codeminionsClient.getProjectEnablement('a b')

    expect(mockGet).toHaveBeenCalledWith('v1/codeminions/projects/a%20b', opts)
    expect(result).toEqual({ project: 'a b', enabled: true })
  })

  it('setProjectEnabled PUTs {enabled} to the admin url with skipErrorHandling and returns the record', async () => {
    const record = { project: 'a b', enabled: false, updated_by: 'u1', updated_at: 't' }
    mockPut.mockResolvedValue(respond(record))

    const result = await codeminionsClient.setProjectEnabled('a b', false)

    expect(mockPut).toHaveBeenCalledWith(
      'v1/admin/codeminions/projects/a%20b',
      { enabled: false },
      opts
    )
    expect(result).toBe(record)
  })

  it('listEnabledProjects GETs the admin list', async () => {
    const list = [{ project: 'p', enabled: true, updated_by: 'u1', updated_at: 't' }]
    mockGet.mockResolvedValue(respond(list))

    const result = await codeminionsClient.listEnabledProjects()

    expect(mockGet).toHaveBeenCalledWith('v1/admin/codeminions/projects', opts)
    expect(result).toBe(list)
  })

  it('listPublicHostGroups requests the URL without assistant_id', async () => {
    const groups = [{ id: 'npm', label: 'npm', hosts: ['registry.npmjs.org'], available: true }]
    mockGet.mockResolvedValue(respond(groups))

    const result = await codeminionsClient.listPublicHostGroups()

    expect(mockGet).toHaveBeenCalledWith('v1/codeminions/public-host-groups', opts)
    expect(result).toBe(groups)
  })

  it('listPublicHostGroups sends assistant_id when given', async () => {
    mockGet.mockResolvedValue(respond([]))

    await codeminionsClient.listPublicHostGroups('a1')

    expect(mockGet).toHaveBeenCalledWith('v1/codeminions/public-host-groups', {
      ...opts,
      params: { assistant_id: 'a1' },
    })
  })

  it('has no session routes: a CodeMinion chat uses the conversation endpoints', () => {
    for (const name of [
      'createSession',
      'listSessions',
      'getSession',
      'sendMessage',
      'answer',
      'stop',
      'continueSession',
      'getFeed',
      'decide',
    ]) {
      expect(codeminionsClient).not.toHaveProperty(name)
    }
  })

  it('propagates api errors with parsedError.details.reason intact', async () => {
    const error = Object.assign(new Error('403'), {
      parsedError: { details: { reason: 'not_admin' } },
    })
    mockPut.mockRejectedValue(error)

    await expect(codeminionsClient.setProjectEnabled('p', true)).rejects.toMatchObject({
      parsedError: { details: { reason: 'not_admin' } },
    })
  })
})
