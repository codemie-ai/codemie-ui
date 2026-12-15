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
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { INDEX_TYPES, SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { dataSourceStore } from '@/store/dataSources'
import { DataSourceDetailsResponse } from '@/types/entity/dataSource'

import { useIndexCreation } from '../useCreateIndex'
import { FormValues } from '../useEditPopupForm'

vi.mock('@/store/dataSources', () => ({
  dataSourceStore: {
    healthCheckDatasource: vi.fn().mockResolvedValue({ implemented: false }),
    createKBIndexSharePoint: vi.fn().mockResolvedValue({}),
    updateKBIndex: vi.fn().mockResolvedValue({}),
  },
}))

const stored = { sharepointReadOnly: false }

const baseValues = {
  indexType: INDEX_TYPES.SHAREPOINT,
  name: 'sp-source',
  description: 'desc',
  projectName: 'test-project',
  projectSpaceVisible: true,
  isEditing: false,
  siteUrl: 'https://contoso.sharepoint.com/sites/a',
  sharepointAuthType: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE,
  sharepointAccessToken: 'token',
  setting_id: '',
  embeddingsModel: '',
  guardrail_assignments: [],
  cronExpression: '',
  timezone: 'UTC',
} as unknown as FormValues

const storedIndex = {
  id: 'ds-sp-1',
  repo_name: 'sp-source',
  project_name: 'test-project',
  index_type: 'knowledge_base_sharepoint',
} as unknown as DataSourceDetailsResponse

const updateBody = (): Record<string, unknown> =>
  vi.mocked(dataSourceStore.updateKBIndex).mock.calls[0][1] as Record<string, unknown>

const renderCreation = (index?: DataSourceDetailsResponse) =>
  renderHook(() =>
    useIndexCreation({ setIsSubmitting: vi.fn(), index, setError: vi.fn() as never })
  ).result.current

const editValues = (overrides: Record<string, unknown>) =>
  ({
    ...baseValues,
    isEditing: true,
    sharepointStored: stored,
    ...overrides,
  } as unknown as FormValues)

describe('useIndexCreation - SharePoint read-only mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends the chosen mode on create, including an explicit false', async () => {
    const { createIndex } = renderCreation()
    await createIndex({ ...baseValues, sharepointReadOnly: false } as FormValues)

    expect(vi.mocked(dataSourceStore.createKBIndexSharePoint).mock.calls[0][0].read_only).toBe(
      false
    )
  })

  it('omits the mode on an edit when it was not changed', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(editValues({ sharepointReadOnly: false, description: 'new description' }))

    expect(updateBody().read_only).toBeUndefined()
  })

  it('omits the mode on Save & Reindex when it was not changed', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(editValues({ sharepointReadOnly: false, reindexOnEdit: 'full_reindex' }))

    expect(updateBody().read_only).toBeUndefined()
    expect(vi.mocked(dataSourceStore.updateKBIndex).mock.calls[0][2]).toBe(true)
  })

  it('sends the mode on an edit when it was changed', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(editValues({ sharepointReadOnly: true }))

    expect(updateBody().read_only).toBe(true)
  })

  it('treats a legacy unset stored mode as off, so an untouched edit omits it', async () => {
    const { createIndex } = renderCreation(storedIndex)
    await createIndex(
      editValues({ sharepointReadOnly: false, sharepointStored: { sharepointReadOnly: null } })
    )

    expect(updateBody().read_only).toBeUndefined()
  })
})
