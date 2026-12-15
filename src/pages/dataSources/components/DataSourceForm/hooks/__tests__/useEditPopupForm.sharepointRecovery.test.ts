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

import { describe, it, expect } from 'vitest'

import { INDEX_TYPES, SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'

import { editingSchema } from '../useEditPopupForm'

const stored = {
  siteUrl: 'https://contoso.sharepoint.com/sites/a',
  includePages: true,
  includeDocuments: true,
  includeLists: true,
  sharepointFilesFilter: '',
  sharepointAuthType: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE,
  sharepointCustomClientId: '',
  sharepointTenantId: '',
}

const base = {
  indexType: INDEX_TYPES.SHAREPOINT,
  projectName: 'p',
  name: 'sp-source',
  description: 'desc',
  projectSpaceVisible: true,
  isEditing: true,
  guardrail_assignments: [],
  ...stored,
  sharepointAccessToken: '',
  sharepointFetching: true,
  sharepointStored: stored,
}

const validate = (overrides: Record<string, unknown>) =>
  editingSchema.validate({ ...base, ...overrides }, { abortEarly: false })

const TOKEN_ERR = 'Please sign in with Microsoft before saving'

describe('editingSchema - SharePoint recovery token', () => {
  it('requires a token when fetching and siteUrl changed', async () => {
    await expect(validate({ siteUrl: 'https://contoso.sharepoint.com/sites/b' })).rejects.toThrow(
      TOKEN_ERR
    )
  })

  it('requires a token when fetching and files filter changed (null stored treated as empty)', async () => {
    await expect(validate({ sharepointFilesFilter: '*.pdf' })).rejects.toThrow(TOKEN_ERR)
  })

  it('accepts an empty token when only the name changed', async () => {
    await expect(validate({ name: 'renamed-source' })).resolves.toBeTruthy()
  })

  it('accepts an empty token when not fetching', async () => {
    await expect(
      validate({ sharepointFetching: false, siteUrl: 'https://contoso.sharepoint.com/sites/b' })
    ).resolves.toBeTruthy()
  })

  it('accepts an empty token for integration auth', async () => {
    const integrationStored = { ...stored, sharepointAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION }
    await expect(
      validate({
        sharepointAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION,
        sharepointStored: integrationStored,
        siteUrl: 'https://contoso.sharepoint.com/sites/b',
        setting_id: 'integration-id',
      })
    ).resolves.toBeTruthy()
  })

  it('accepts a provided token', async () => {
    await expect(
      validate({
        siteUrl: 'https://contoso.sharepoint.com/sites/b',
        sharepointAccessToken: 'token',
      })
    ).resolves.toBeTruthy()
  })

  it('requires the token again once sharepointFetching is set back to true', async () => {
    const changed = { siteUrl: 'https://contoso.sharepoint.com/sites/b' }
    await expect(validate({ ...changed, sharepointFetching: false })).resolves.toBeTruthy()
    await expect(validate({ ...changed, sharepointFetching: true })).rejects.toThrow(TOKEN_ERR)
  })

  it('requires a token when only the read-only mode changed on an OAuth source', async () => {
    await expect(
      validate({
        sharepointFetching: false,
        sharepointReadOnly: true,
        sharepointStored: { ...stored, sharepointReadOnly: false },
      })
    ).rejects.toThrow(TOKEN_ERR)
  })

  it('accepts an empty token when the read-only mode is unchanged', async () => {
    await expect(
      validate({
        sharepointFetching: false,
        sharepointReadOnly: true,
        sharepointStored: { ...stored, sharepointReadOnly: true },
      })
    ).resolves.toBeTruthy()
  })

  it('treats a legacy unset stored mode as off', async () => {
    await expect(
      validate({
        sharepointFetching: false,
        sharepointReadOnly: false,
        sharepointStored: { ...stored, sharepointReadOnly: null },
      })
    ).resolves.toBeTruthy()
  })

  it('accepts an empty token for integration auth when the read-only mode changed', async () => {
    const integrationStored = {
      ...stored,
      sharepointAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION,
      sharepointReadOnly: false,
    }
    await expect(
      validate({
        sharepointFetching: false,
        sharepointAuthType: SHAREPOINT_AUTH_TYPES.INTEGRATION,
        sharepointStored: integrationStored,
        sharepointReadOnly: true,
        setting_id: 'integration-id',
      })
    ).resolves.toBeTruthy()
  })
})
