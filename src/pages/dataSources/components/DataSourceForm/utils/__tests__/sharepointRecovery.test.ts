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

import { SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'

import { isSharePointOAuthReadOnlyChanged } from '../sharepointRecovery'

const make = (authType: string | null, readOnly: boolean, storedReadOnly: boolean | null) => ({
  sharepointAuthType: authType,
  sharepointReadOnly: readOnly,
  sharepointStored: { sharepointReadOnly: storedReadOnly },
})

describe('isSharePointOAuthReadOnlyChanged', () => {
  it('is true when the mode changed on a CodeMie sign-in source', () => {
    expect(
      isSharePointOAuthReadOnlyChanged(make(SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE, true, false))
    ).toBe(true)
  })

  it('is true when the mode changed on a custom-app sign-in source', () => {
    expect(
      isSharePointOAuthReadOnlyChanged(make(SHAREPOINT_AUTH_TYPES.OAUTH_CUSTOM, false, true))
    ).toBe(true)
  })

  it('is false when the mode did not change', () => {
    expect(
      isSharePointOAuthReadOnlyChanged(make(SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE, false, null))
    ).toBe(false)
  })

  it('is false for an integration source, which has no sign-in to install', () => {
    expect(
      isSharePointOAuthReadOnlyChanged(make(SHAREPOINT_AUTH_TYPES.INTEGRATION, true, false))
    ).toBe(false)
  })

  it('is false when there is no stored snapshot (create)', () => {
    expect(
      isSharePointOAuthReadOnlyChanged({
        sharepointAuthType: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE,
        sharepointReadOnly: true,
      })
    ).toBe(false)
  })
})
