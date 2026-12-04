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

import { yupResolver } from '@hookform/resolvers/yup'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

import { MCPServerDetails } from '@/types/entity/mcp'

import { createFormSchema } from '../formSchema'
import { MCPFormValues } from '../formTypes'
import { formatJson } from '../validators'
import { useCatalogConfig } from './useCatalogConfig'

interface UseMCPFormParams {
  mcpServer?: MCPServerDetails
  mcpServerNames: string[]
  isCatalogRef?: boolean
}

const getInitialValues = (mcpServer?: MCPServerDetails): MCPFormValues => ({
  name: mcpServer?.name ?? '',
  description: mcpServer?.description ?? '',
  tokensSizeLimit: mcpServer?.tools_tokens_size_limit ?? null,
  connectUrl: mcpServer?.mcp_connect_url ?? '',
  configJson: mcpServer?.config ? JSON.stringify(mcpServer?.config) : '{}',
  command: mcpServer?.command ?? '',
  arguments: mcpServer?.arguments ?? '',
  useCustomConfig: mcpServer?.use_custom_config ?? false,
})

const CATALOG_LOAD_ERROR = 'Failed to load global configuration'

const isBlankConfig = (configJson?: string): boolean =>
  !configJson || configJson.trim() === '' || configJson.trim() === '{}'

const checkConfigHasEnv = (configJson: string): boolean => {
  try {
    const config = JSON.parse(configJson ?? '')
    return !!config.env
  } catch (error) {
    if (error instanceof SyntaxError) return false
    throw error
  }
}

export const useMCPForm = ({ mcpServer, mcpServerNames, isCatalogRef }: UseMCPFormParams) => {
  const nameUniqueValidator = (value: string) => {
    if (mcpServer) return true
    return !mcpServerNames.includes(value)
  }

  const formSchema = useMemo(
    () => createFormSchema({ nameUniqueValidator, isCatalogRef }),
    [mcpServerNames, mcpServer, isCatalogRef]
  )

  const form = useForm<MCPFormValues>({
    mode: 'all',
    resolver: yupResolver(formSchema) as any,
    defaultValues: getInitialValues(mcpServer),
  })

  const { setValue, reset } = form
  const configJson = form.watch('configJson')
  const useCustomConfig = form.watch('useCustomConfig')
  const configHasEnv = useMemo(() => checkConfigHasEnv(configJson), [configJson])

  const mcpConfigId = mcpServer?.mcp_config_id
  const { catalogConfig, status } = useCatalogConfig(mcpConfigId)
  const hasCatalogReference = !!mcpConfigId
  const isGlobalMode = hasCatalogReference && (!!isCatalogRef || !useCustomConfig)
  const seededCatalogJson = JSON.stringify(catalogConfig ?? {}, null, 2)
  const customConfigRef = useRef('')
  const wasGlobalRef = useRef(false)
  // This hook stays mounted while the selected server changes. In the render where mcpServer has
  // changed but the reset below has not applied, the form still holds the previous server, so the
  // effects that read the form must wait for the reset.
  const [syncedServer, setSyncedServer] = useState(mcpServer)
  const isFormSynced = syncedServer === mcpServer

  useEffect(() => {
    const initValues = getInitialValues(mcpServer)
    customConfigRef.current = ''
    wasGlobalRef.current = false
    reset(initValues)
    formatJson(initValues.configJson, setValue)
    setSyncedServer(mcpServer)
  }, [mcpServer, reset, setValue])

  // Declared after the reset above and keyed on mcpServer, so a reset never leaves '{}' behind.
  // In Global mode the form value is the catalog entry itself, so validation and the read-only
  // field read the same value.
  useEffect(() => {
    if (!isFormSynced || !isGlobalMode || status !== 'loaded') return
    setValue('configJson', seededCatalogJson, { shouldValidate: true })
  }, [mcpServer, isFormSynced, isGlobalMode, status, seededCatalogJson, setValue])

  // Until the entry has loaded, the read-only field must not show stale Custom or saved text.
  useEffect(() => {
    if (!isFormSynced || !isGlobalMode || status === 'loaded' || isBlankConfig(configJson)) return
    setValue('configJson', '{}')
  }, [mcpServer, isFormSynced, isGlobalMode, status, configJson, setValue])

  // Global mode overwrites configJson with the catalog entry, so the author's Custom text is kept
  // aside while in Custom mode and restored when the author switches back to Custom.
  useEffect(() => {
    if (!isFormSynced) return
    if (isGlobalMode) {
      wasGlobalRef.current = true
      return
    }
    if (!wasGlobalRef.current) {
      customConfigRef.current = configJson
      return
    }
    wasGlobalRef.current = false
    if (!isBlankConfig(customConfigRef.current)) {
      setValue('configJson', customConfigRef.current, { shouldValidate: true })
    }
  }, [isFormSynced, isGlobalMode, configJson, setValue])

  // Custom mode starts from a copy of the catalog entry when the field is empty.
  useEffect(() => {
    if (!isFormSynced || !hasCatalogReference || isGlobalMode || status !== 'loaded') return
    if (isBlankConfig(configJson))
      setValue('configJson', seededCatalogJson, { shouldValidate: true })
  }, [
    mcpServer,
    isFormSynced,
    hasCatalogReference,
    isGlobalMode,
    status,
    seededCatalogJson,
    configJson,
    setValue,
  ])

  return {
    form,
    configHasEnv,
    catalogConfigLoading: status === 'loading',
    catalogConfigError: status === 'error' ? CATALOG_LOAD_ERROR : null,
    // Restricted mode never validates command/url, so it does not wait for the entry.
    nextBlocked: isGlobalMode && !isCatalogRef && (status === 'loading' || status === 'error'),
    isEditing: !!mcpServer,
  }
}
