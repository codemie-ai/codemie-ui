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

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  INDEX_TYPE_CHUNK_SUMMARY,
  INDEX_TYPE_CODE,
  INDEX_TYPE_SUMMARY,
  INDEX_TYPES,
} from '@/constants/dataSources'
import { dataSourceStore } from '@/store/dataSources'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'

import { useIndexCreation } from '../useCreateIndex'
import { FormValues } from '../useEditPopupForm'

vi.mock('@/store/dataSources', () => ({
  dataSourceStore: {
    healthCheckDatasource: vi.fn().mockResolvedValue({ implemented: false }),
    createApplicationGitIndex: vi.fn().mockResolvedValue({}),
    updateApplicationIndex: vi.fn().mockResolvedValue({}),
    createApplicationSvnIndex: vi.fn().mockResolvedValue({}),
    updateApplicationSvnIndex: vi.fn().mockResolvedValue({}),
    createKBIndexGitFaq: vi.fn().mockResolvedValue({}),
    updateKBIndex: vi.fn().mockResolvedValue({}),
  },
}))

const makeValues = (overrides: Record<string, unknown>) =>
  ({
    name: 'My_Repo-2',
    description: 'A datasource',
    projectName: 'test-project',
    projectSpaceVisible: true,
    isEditing: false,
    setting_id: 'setting-1',
    embeddingsModel: '',
    guardrail_assignments: [],
    cronExpression: '',
    timezone: 'UTC',
    repoLink: 'https://example.com/repo.git',
    branch: 'main',
    ...overrides,
  } as unknown as FormValues)

const storedIndex = {
  id: 'ds-1',
  repo_name: 'My_Repo-2',
  project_name: 'test-project',
  setting_id: 'setting-1',
} as unknown as DataSourceDetailsResponse

const renderCreation = (index?: DataSourceDetailsResponse) =>
  renderHook(() => useIndexCreation({ setIsSubmitting: vi.fn(), index })).result.current

describe('useIndexCreation — Git name case', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates with the name exactly as typed', async () => {
    const { createIndex } = renderCreation()
    await createIndex(makeValues({ indexType: INDEX_TYPES.GIT, repoIndexType: INDEX_TYPE_CODE }))

    const [project, request] = vi.mocked(dataSourceStore.createApplicationGitIndex).mock.calls[0]
    expect(project).toBe('test-project')
    expect(request.name).toBe('My_Repo-2')
  })

  it.each([INDEX_TYPE_CODE, INDEX_TYPE_SUMMARY, INDEX_TYPE_CHUNK_SUMMARY])(
    'keeps the name for repoIndexType %s',
    async (repoIndexType) => {
      const { createIndex } = renderCreation()
      await createIndex(makeValues({ indexType: INDEX_TYPES.GIT, repoIndexType }))

      const [, request] = vi.mocked(dataSourceStore.createApplicationGitIndex).mock.calls[0]
      expect(request.name).toBe('My_Repo-2')
      expect(request.indexType).toBe(repoIndexType)
    }
  )

  it('uses the stored mixed-case name in the edit URL segment and body', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(
      makeValues({ indexType: INDEX_TYPES.GIT, repoIndexType: INDEX_TYPE_CODE, isEditing: true })
    )

    const [project, repoName, , body] = vi.mocked(dataSourceStore.updateApplicationIndex).mock
      .calls[0]
    expect(project).toBe('test-project')
    expect(repoName).toBe('My_Repo-2')
    expect(body?.name).toBe('My_Repo-2')
  })
})

describe('useIndexCreation — SVN name case', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates with the name exactly as typed', async () => {
    const { createIndex } = renderCreation()
    await createIndex(makeValues({ indexType: INDEX_TYPES.SVN }))

    const [project, request] = vi.mocked(dataSourceStore.createApplicationSvnIndex).mock.calls[0]
    expect(project).toBe('test-project')
    expect(request.name).toBe('My_Repo-2')
  })

  it('uses the stored mixed-case name in the edit URL segment and body', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(makeValues({ indexType: INDEX_TYPES.SVN, isEditing: true }))

    const [project, repoName, , body] = vi.mocked(dataSourceStore.updateApplicationSvnIndex).mock
      .calls[0]
    expect(project).toBe('test-project')
    expect(repoName).toBe('My_Repo-2')
    expect(body?.name).toBe('My_Repo-2')
  })
})

describe('useIndexCreation — Git FAQ name case', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates with the name exactly as typed', async () => {
    const { createIndex } = renderCreation()
    await createIndex(makeValues({ indexType: INDEX_TYPES.GIT_FAQ, name: 'My-Faq' }))

    expect(vi.mocked(dataSourceStore.createKBIndexGitFaq).mock.calls[0][0].name).toBe('My-Faq')
  })

  it('still sends the name unchanged on edit', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(
      makeValues({ indexType: INDEX_TYPES.GIT_FAQ, name: 'My-Faq', isEditing: true })
    )

    const [type, body] = vi.mocked(dataSourceStore.updateKBIndex).mock.calls[0]
    expect(type).toBe(INDEX_TYPES.GIT_FAQ)
    expect((body as Record<string, unknown>).name).toBe('My-Faq')
  })
})
