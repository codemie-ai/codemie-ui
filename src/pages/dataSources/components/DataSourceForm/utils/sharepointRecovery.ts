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

export interface SharePointStoredValues {
  siteUrl?: string | null
  includePages?: boolean | null
  includeDocuments?: boolean | null
  includeLists?: boolean | null
  sharepointFilesFilter?: string | null
  sharepointAuthType?: string | null
  sharepointCustomClientId?: string | null
  sharepointTenantId?: string | null
}

export interface SharePointRecoveryValues extends SharePointStoredValues {
  sharepointFetching?: boolean | null
  sharepointStored?: SharePointStoredValues | null
}

const STRING_FIELDS = [
  'siteUrl',
  'sharepointFilesFilter',
  'sharepointAuthType',
  'sharepointCustomClientId',
  'sharepointTenantId',
] as const

const BOOLEAN_FIELDS = ['includePages', 'includeDocuments', 'includeLists'] as const

export const pickSharePointStored = (values: SharePointStoredValues): SharePointStoredValues => ({
  siteUrl: values.siteUrl ?? '',
  includePages: values.includePages ?? true,
  includeDocuments: values.includeDocuments ?? true,
  includeLists: values.includeLists ?? true,
  sharepointFilesFilter: values.sharepointFilesFilter ?? '',
  sharepointAuthType: values.sharepointAuthType ?? '',
  sharepointCustomClientId: values.sharepointCustomClientId ?? '',
  sharepointTenantId: values.sharepointTenantId ?? '',
})

/**
 * Mirrors the backend recovery-save check: a SharePoint datasource that is stuck
 * Fetching needs a fresh sign-in only when a fetch-relevant field was changed.
 */
export const isSharePointRecoveryEdit = (values: SharePointRecoveryValues): boolean => {
  if (!values.sharepointFetching || !values.sharepointStored) return false
  const stored = values.sharepointStored

  const stringChanged = STRING_FIELDS.some((key) => (values[key] ?? '') !== (stored[key] ?? ''))
  const booleanChanged = BOOLEAN_FIELDS.some(
    (key) => (values[key] ?? true) !== (stored[key] ?? true)
  )

  return stringChanged || booleanChanged
}
