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

import { USER_TYPE_EXTERNAL } from '@/constants'
import { getBaseTypeForOAuthVariant, resolveOAuthVariant } from '@/constants/integration'
import { CREDENTIAL_DEFAULTS } from '@/constants/settings'
import { userStore } from '@/store/user'
import { SettingCredentialValue } from '@/types/entity'
import { ConfigItem } from '@/types/entity/configuration'
import {
  CredentialAccessType,
  CredentialRoleRestriction,
  CredentialUIMap,
  GetCredentialsMappingParams,
} from '@/types/settingsUI'
import { isEnterpriseEdition } from '@/utils/enterpriseEdition'
import { capitalize, formatDateWithPattern } from '@/utils/helpers'
import { IntegrationScope } from '@/utils/integrationScope'
import { CREDENTIAL_UI_MAPPING } from '@/utils/settingsUIConfig'
import { isUserProjectAdmin } from '@/utils/user'

export const SETTING_TYPE_USER = 'user'
export const SETTING_TYPE_PROJECT = 'project'

export const getSettingCredsURL = (
  credentialValues: SettingCredentialValue[],
  credentialType: string
): string => {
  const credConfig = CREDENTIAL_UI_MAPPING[credentialType]
  const rawDefault = credConfig?.defaultUrl ?? CREDENTIAL_DEFAULTS.defaultUrl
  const defaultUrl = typeof rawDefault === 'function' ? rawDefault() : rawDefault
  const urlObj = credentialValues.find((cv) => cv.key === 'url' || cv.key === 'base_url')
  return (urlObj?.value as string) || defaultUrl || ''
}

export const getCredentialUIMapping = ({
  settingType,
  user,
  project,
  checkIfAdminOfAnyProject = false,
  customerConfig,
}: GetCredentialsMappingParams): CredentialUIMap => {
  const isProjectAdmin = isUserProjectAdmin(user, project, checkIfAdminOfAnyProject)
  const isEnterprise = isEnterpriseEdition()

  // Filter credentials based on access type
  const filteredCredentials: CredentialUIMap = {}

  Object.entries(CREDENTIAL_UI_MAPPING).forEach(([key, config]) => {
    const accessType = config.accessType ?? CREDENTIAL_DEFAULTS.accessType
    const roleRestriction = config.roleRestrictionType ?? CREDENTIAL_DEFAULTS.roleRestrictionType
    const enterpriseOnly = config.enterpriseOnly ?? false
    const personalFeatureAllowsUserCredential =
      settingType === SETTING_TYPE_USER &&
      roleRestriction === CredentialRoleRestriction.ADMIN_ONLY &&
      isConfigItemEnabled(customerConfig ?? [], config.personalFeatureFlag ?? '')
    if (
      roleRestriction === CredentialRoleRestriction.ADMIN_ONLY &&
      !isProjectAdmin &&
      !personalFeatureAllowsUserCredential
    ) {
      return
    }

    if (enterpriseOnly && !isEnterprise) {
      return
    }

    if (config.featureFlag && !isConfigItemEnabled(customerConfig ?? [], config.featureFlag)) {
      return
    }

    // For user settings, only include USER access type
    if (
      settingType === SETTING_TYPE_USER &&
      (accessType === CredentialAccessType.USER_ONLY || accessType === CredentialAccessType.ALL)
    ) {
      filteredCredentials[key] = config
    }

    if (
      settingType === SETTING_TYPE_PROJECT &&
      (accessType === CredentialAccessType.PROJECT_ONLY || accessType === CredentialAccessType.ALL)
    ) {
      filteredCredentials[key] = config
    }
  })

  return filteredCredentials
}

/**
 * Scope a credential type is bound to, from its config accessType. Accepts what the Type filter
 * carries (the serverEnum, e.g. 'DIAL', 'GoogleOAuth'); a config key ('dial') works too.
 * USER_ONLY -> 'user', PROJECT_ONLY -> 'project', anything else (incl. unknown) -> null.
 */
export const getTypeScopeBinding = (typeKey: string): IntegrationScope | null => {
  const entries = Object.entries(CREDENTIAL_UI_MAPPING)
  const config =
    CREDENTIAL_UI_MAPPING[typeKey] ??
    entries.find(([key, c]) => c.serverEnum === typeKey && !getBaseTypeForOAuthVariant(key))?.[1]
  if (config?.accessType === CredentialAccessType.USER_ONLY) return IntegrationScope.USER
  if (config?.accessType === CredentialAccessType.PROJECT_ONLY) return IntegrationScope.PROJECT
  return null
}

export const getAvailableCredentialsTypes = ({
  checkIfAdminOfAnyProject = false,
  ...params
}: GetCredentialsMappingParams): string[] => {
  return Object.keys(getCredentialUIMapping({ checkIfAdminOfAnyProject, ...params }))
}

export const getOriginalCredentialType = (value: string): string => {
  // EPMCDME-14586/14587: OAuth is an authentication method within the existing integration type, so
  // an OAuth variant persists under its base type's serverEnum (e.g. 'jiraoauth' -> 'Jira',
  // 'gitlaboauth' -> 'Git'). The auth_type=oauth marker travels in credential_values instead.
  const baseType = getBaseTypeForOAuthVariant(value)
  if (baseType) {
    return getOriginalCredentialType(baseType)
  }
  // Return the serverEnum (backend enum) from config if available (e.g., "AWS", "GCP", "Xray")
  // Otherwise fall back to capitalized value (e.g., "Jira")
  const credConfig = CREDENTIAL_UI_MAPPING[value]
  return credConfig?.serverEnum || capitalize(value)
}

// Get all testable credential types
export const getTestableCredentialTypes = (): string[] => {
  return Object.entries(CREDENTIAL_UI_MAPPING)
    .filter(([, config]) => config.testable ?? CREDENTIAL_DEFAULTS.testable)
    .map(([key]) => key)
}

// Get message for a specific credential type
export const getCredentialMessage = (credentialType: string) => {
  const credConfig = CREDENTIAL_UI_MAPPING[credentialType]
  return credConfig?.message
}

// Saved settings expose credential_values as {key, value} pairs, while the OAuth helpers in
// constants/integration work on the record form used inside the integration form.
export const credentialValuesToRecord = (
  credentialValues: readonly SettingCredentialValue[] | undefined
): Record<string, unknown> =>
  Object.fromEntries((credentialValues ?? []).map(({ key, value }) => [key, value]))

/**
 * True when a saved integration authenticates through OAuth for one of the folded providers
 * (Jira, Confluence, Git/GitLab). Deliberately scoped to those base types via resolveOAuthVariant,
 * so SharePoint — which also stores auth_type=oauth — is not matched.
 */
export const isOAuthProviderSetting = (setting: {
  credential_type?: string
  credential_values?: readonly SettingCredentialValue[]
}): boolean =>
  !!resolveOAuthVariant(
    setting.credential_type ?? '',
    credentialValuesToRecord(setting.credential_values)
  )

export const convertCredsToKeyValue = (
  credentialValues: Record<string, unknown> | undefined
): SettingCredentialValue[] => {
  if (!credentialValues) return []

  return Object.entries(credentialValues).map(([key, value]) => {
    if (
      typeof value === 'object' &&
      value &&
      !Array.isArray(value) &&
      'key' in value &&
      'value' in value
    ) {
      return value as SettingCredentialValue
    }
    return { key, value } as SettingCredentialValue
  })
}

export function getConfigItem(config: unknown, id: string): ConfigItem | null {
  if (Array.isArray(config)) {
    return config.find((item: any) => item.id === id)
  }
  if (typeof config === 'object' && config !== null) {
    return Object.values(config).find((item: any) => item.id === id)
  }
  return null
}

export function isConfigItemEnabled(config: readonly ConfigItem[], id: string): boolean {
  const settings = getConfigItemSettings(config, id)
  if (!settings?.enabled) return false
  const isExternalUser = userStore.user?.user_type === USER_TYPE_EXTERNAL

  // Check if item is available for external users
  return !(isExternalUser && settings.availableForExternal === false)
}

export function getConfigItemSettings(
  config: readonly ConfigItem[],
  id: string
): ConfigItem['settings'] | null {
  const item: any = getConfigItem(config, id)
  return item?.settings ?? null
}

export const getCredentialType = (name: string): string => {
  const type = name.toLowerCase()
  if (name === 'generic_jira_tool') return 'jira'
  if (name === 'generic_confluence_tool') return 'confluence'
  if (type.includes('xwiki')) return 'xwiki'
  if (type.includes('xray')) return 'xray'
  if (type.includes('sharepoint')) return 'sharepoint'
  if (name === 'github' || name === 'gitlab') return 'git'
  if (name === 'azure_devops_git' || type.includes('azure devops')) return 'azuredevops'
  if (name.startsWith('servicenow')) return 'servicenow'
  if (name.startsWith('Report')) return 'reportportal'
  if (name === 'Microsoft Exchange' || name.startsWith('exchange_')) return 'msexchange'
  return type
}

export const getSettingsFieldsSectionTitle = (credentialType: string): string => {
  const credConfig = CREDENTIAL_UI_MAPPING[credentialType]
  return credConfig?.fieldsSectionTitle ?? CREDENTIAL_DEFAULTS.fieldsSectionTitle
}

const ALIAS_SEPARATOR = '-'
const ALIAS_DATE_FORMAT = 'yyyy-MM-dd_HH-mm'

export const slugifyType = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ALIAS_SEPARATOR)
    .replace(/^-/, '')
    .replace(/-$/, '')

// Pattern: {type}-{YYYY-MM-DD_HH-MM}, e.g. jira-2026-05-31_08-08
export const generateDefaultAlias = (type: string): string => {
  if (!type) return ''
  const typeSlug = slugifyType(type)
  if (!typeSlug) return ''
  const dateSuffix = formatDateWithPattern(new Date().toISOString(), ALIAS_DATE_FORMAT)
  return [typeSlug, dateSuffix].join(ALIAS_SEPARATOR)
}
