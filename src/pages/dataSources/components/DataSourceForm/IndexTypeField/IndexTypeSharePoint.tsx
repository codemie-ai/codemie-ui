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

import { FC, useCallback, useEffect, useRef, useState } from 'react'
import { Control, Controller, FieldErrors, UseFormSetValue, UseFormWatch } from 'react-hook-form'

import Input from '@/components/form/Input'
import RadioGroup from '@/components/form/RadioGroup/RadioGroup'
import Switch from '@/components/form/Switch'
import { SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { useTheme } from '@/hooks/useTheme'
import { OAuthStatus } from '@/types/entity/dataSource'
import { getProductName } from '@/utils/brand'

import { FormValues } from '../hooks/useEditPopupForm'
import { useSharePointOAuth } from '../hooks/useSharePointOAuth'
import EmbeddingsModelField from './shared/EmbeddingsModelField'
import IntegrationSection from './shared/IntegrationSection'
import { useIntegrationManager } from './shared/useIntegrationManager'
import SharePointContentTypesSection from './SharePointContentTypesSection'
import SharePointMicrosoftSignIn from './SharePointMicrosoftSignIn'
import SharePointDeviceCodeInstructions from '../../SharePointDeviceCodeInstructions'

interface SettingOption {
  id: string
  project_name: string
  is_global: boolean
}

interface Props {
  errors: FieldErrors<FormValues>
  hasNoSettings: (indexType: string) => boolean
  value: string
  projectName: string
  isDropdownShown: (indexType: string) => boolean
  control: Control<FormValues>
  filteredSettings: Record<string, SettingOption[]>
  embeddingModels: { value: string; label: string }[]
  setValue: UseFormSetValue<FormValues>
  watch: UseFormWatch<FormValues>
  onIntegrationCreated?: () => void
}

const { INTEGRATION, OAUTH_CODEMIE, OAUTH_CUSTOM } = SHAREPOINT_AUTH_TYPES

export const getSharePointAuthLabel = (authType: string): string =>
  ((
    {
      [OAUTH_CODEMIE]: `Sign in with Microsoft (${getProductName()} Project)`,
      [OAUTH_CUSTOM]: 'Sign in with Microsoft (Custom Project)',
    } as Record<string, string>
  )[authType])

export const getAuthMethodOptions = () => [
  {
    value: INTEGRATION,
    label: 'Use Integration',
    tooltip:
      'Authenticate using an Azure AD app registration (client ID, tenant ID, and client secret). Best for service accounts and automated access.',
  },
  {
    value: OAUTH_CODEMIE,
    label: getSharePointAuthLabel(OAUTH_CODEMIE),
    tooltip: `Sign in with your Microsoft work account via the ${getProductName()} Azure app. Best for accessing EPAM SharePoint sites with your personal credentials.`,
  },
  {
    value: OAUTH_CUSTOM,
    label: getSharePointAuthLabel(OAUTH_CUSTOM),
    tooltip:
      'Sign in with your Microsoft account via your own Azure app registration. Best for accessing private or external SharePoint tenants with a custom app.',
  },
]

const IndexTypeSharePoint: FC<Props> = ({
  errors,
  hasNoSettings,
  value,
  projectName,
  isDropdownShown,
  control,
  filteredSettings,
  embeddingModels,
  setValue,
  watch,
  onIntegrationCreated,
}) => {
  const {
    showIntegrationPopup,
    handleIntegrationSuccess,
    handleIntegrationCancel,
    openIntegrationPopup,
  } = useIntegrationManager({ onIntegrationCreated })

  const { isDark } = useTheme()
  const [isCodeMieOAuthFlagOn, isCodeMieOAuthLoaded] = useFeatureFlag(
    'features:sharepointCodeMieOAuth'
  )
  // The CodeMie sign-in runs the PKCE flow, which the backend answers with 503 when it is off.
  const [isSharePointPkceAvailable] = useFeatureFlag(FEATURE_FLAGS.SHAREPOINT_PKCE)
  const isCodeMieOAuthEnabled = isCodeMieOAuthFlagOn && isSharePointPkceAvailable

  const isEditing = watch('isEditing')
  const storedAuthType = watch('sharepointAuthType') ?? INTEGRATION
  const [authMethod, setAuthMethod] = useState<string>(storedAuthType)

  const {
    oauthStatus,
    oauthUsername,
    oauthError,
    deviceCode,
    handleSignIn,
    onAuthMethodChange,
    initForEditMode,
    resetSignIn,
  } = useSharePointOAuth({
    projectName,
    setValue,
    initialAuthType: isEditing ? storedAuthType : INTEGRATION,
    authType: authMethod,
    readOnly: watch('sharepointReadOnly') ?? undefined,
  })

  // Sync authMethod when editing an existing datasource (storedAuthType populated from defaults).
  // Use a ref to track the previous stored value so the effect only fires on actual changes,
  // without adding authMethod as a dependency (which would re-run on every user selection).
  const prevStoredAuthTypeRef = useRef(storedAuthType)
  useEffect(() => {
    if (!storedAuthType || storedAuthType === prevStoredAuthTypeRef.current) return
    prevStoredAuthTypeRef.current = storedAuthType
    setAuthMethod(storedAuthType)
    if (isEditing) {
      initForEditMode(storedAuthType)
    }
  }, [storedAuthType, initForEditMode, isEditing])

  const handleAuthMethodChange = useCallback(
    (v: string) => {
      const newMethod = String(v)
      onAuthMethodChange(authMethod, newMethod)
      setAuthMethod(newMethod)
      prevStoredAuthTypeRef.current = newMethod
      setValue('sharepointAuthType', newMethod)
    },
    [authMethod, onAuthMethodChange, setValue]
  )

  const isMicrosoftAuth = authMethod === OAUTH_CODEMIE || authMethod === OAUTH_CUSTOM

  const visibleAuthMethodOptions = getAuthMethodOptions().filter(
    (opt) => opt.value !== OAUTH_CODEMIE || isCodeMieOAuthEnabled
  )

  // If the currently selected auth method drops out of the visible list (e.g. PKCE was turned
  // off server-side after a record was created with it), correct the selection once config has
  // loaded. Gating on isCodeMieOAuthLoaded avoids clobbering an existing, enabled PKCE selection
  // during the brief window before the feature flag config has been fetched (isCodeMieOAuthEnabled
  // defaults to false until then).
  useEffect(() => {
    if (!isCodeMieOAuthLoaded) return
    if (visibleAuthMethodOptions.some((opt) => opt.value === authMethod)) return
    const fallback = visibleAuthMethodOptions[0]?.value
    if (!fallback) return
    onAuthMethodChange(authMethod, fallback)
    prevStoredAuthTypeRef.current = fallback
    setAuthMethod(fallback)
    setValue('sharepointAuthType', fallback)
  }, [authMethod, visibleAuthMethodOptions, isCodeMieOAuthLoaded, onAuthMethodChange, setValue])

  const handleMicrosoftSignIn = useCallback(() => {
    const customClientId =
      authMethod === OAUTH_CUSTOM ? watch('sharepointCustomClientId') ?? '' : undefined
    const tenantId = authMethod === OAUTH_CUSTOM ? watch('sharepointTenantId') ?? '' : undefined
    handleSignIn(customClientId || undefined, tenantId || undefined)
  }, [authMethod, watch, handleSignIn])

  return (
    <div data-onboarding="datasource-sharepoint-fields">
      <Controller
        name="siteUrl"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            id="siteUrl"
            name="siteUrl"
            className="w-full"
            rootClass="mb-3"
            label="SharePoint Site URL"
            placeholder="https://yourtenant.sharepoint.com/sites/YourSite"
            error={errors.siteUrl?.message}
          />
        )}
      />

      <SharePointContentTypesSection control={control} />

      <EmbeddingsModelField control={control} embeddingModels={embeddingModels} />

      <Controller
        name="sharepointReadOnly"
        control={control}
        render={({ field }) => (
          <Switch
            id="sharepointReadOnly"
            label="Read-only"
            hint="Limits this data source to read-only SharePoint access. Not enforced for integration credentials."
            value={!!field.value}
            error={errors.sharepointReadOnly?.message}
            onChange={(e) => {
              field.onChange(e.target.checked)
              // A token or a sign-in still in flight was issued for the previous scope
              resetSignIn()
            }}
            onBlur={field.onBlur}
            className="mb-2 mt-4"
          />
        )}
      />

      <div className="mb-4 mt-4">
        <p className="mb-2 text-xs text-text-tertiary">Authentication Method:</p>
        <RadioGroup
          name="sharepointAuthMethod"
          options={visibleAuthMethodOptions}
          value={authMethod}
          onChange={(v) => handleAuthMethodChange(String(v))}
        />
      </div>

      {authMethod === INTEGRATION && (
        <IntegrationSection
          hasNoSettings={hasNoSettings(value)}
          isDropdownShown={isDropdownShown(value)}
          datasourceType={value}
          projectName={projectName}
          control={control}
          errors={errors}
          filteredSettings={filteredSettings}
          showIntegrationPopup={showIntegrationPopup}
          onOpenIntegrationPopup={openIntegrationPopup}
          onIntegrationSuccess={handleIntegrationSuccess}
          onIntegrationCancel={handleIntegrationCancel}
          integrationLabel="Integration for SharePoint"
          integrationPlaceholder="Integration for SharePoint"
          credentialType="sharepoint"
        />
      )}

      {authMethod === OAUTH_CUSTOM && (
        <>
          <Controller
            name="sharepointCustomClientId"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                id="sharepointCustomClientId"
                name="sharepointCustomClientId"
                className="w-full"
                rootClass="mb-3"
                label="Azure Application (client) ID"
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                error={errors.sharepointCustomClientId?.message}
              />
            )}
          />
          <Controller
            name="sharepointTenantId"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                id="sharepointTenantId"
                name="sharepointTenantId"
                className="w-full"
                rootClass="mb-3"
                label="Azure Directory (tenant) ID"
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                error={errors.sharepointTenantId?.message}
              />
            )}
          />
        </>
      )}

      {isMicrosoftAuth && (
        <>
          <SharePointMicrosoftSignIn
            oauthStatus={oauthStatus}
            oauthUsername={oauthUsername}
            oauthError={oauthError}
            onSignIn={handleMicrosoftSignIn}
            isDark={isDark}
            validationError={errors.sharepointAccessToken?.message}
            hideWaitingMessage={authMethod === OAUTH_CUSTOM && oauthStatus === OAuthStatus.WAITING}
          />
          {authMethod === OAUTH_CUSTOM && oauthStatus === OAuthStatus.WAITING && deviceCode && (
            <SharePointDeviceCodeInstructions deviceCode={deviceCode} />
          )}
        </>
      )}
    </div>
  )
}

export default IndexTypeSharePoint
