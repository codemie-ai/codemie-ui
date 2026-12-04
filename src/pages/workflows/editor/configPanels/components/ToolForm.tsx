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
import isEmpty from 'lodash/isEmpty'
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useEffect,
  useRef,
  useState,
  useMemo,
} from 'react'
import { useForm, Controller } from 'react-hook-form'
import { useSnapshot } from 'valtio'
import * as Yup from 'yup'

import FieldAnnouncer from '@/components/form/FieldAnnouncer'
import Input from '@/components/form/Input'
import Switch from '@/components/form/Switch'
import YamlEditor from '@/components/form/YamlEditor/YamlEditor'
import Spinner from '@/components/Spinner'
import { useWorkspaceScriptBridgeEnabled } from '@/hooks/useFeatureFlags'
import { useToolStepConfig } from '@/hooks/useToolStepConfig'
import { assistantsStore } from '@/store'
import { settingsStore } from '@/store/settings'
import { AssistantToolkit } from '@/types/entity/assistant'
import { MCPServerDetails } from '@/types/entity/mcp'
import { NodeTypes } from '@/types/workflowEditor/base'
import { TOOL_BASE_CONFIG_KEYS, ToolConfiguration } from '@/types/workflowEditor/configuration'
import { extractToolkitSettings } from '@/utils/toolkit'
import {
  getMCPServersFromConfiguration,
  getToolkitsFromConfiguration,
  normalizeToolkitSettingsForToolForm,
} from '@/utils/workflows'

import FieldController from './FieldController'
import ToolArgumentsForm from './ToolArgumentsForm'
import ToolSelector from './ToolSelector'
import ToolStepConfigFields from './ToolStepConfigFields'
import { useWorkflowContext } from '../../hooks/useWorkflowContext'
import { registerFields } from '../../utils/visualEditorFieldRegistry'
import { isRequiredValueMissing } from '../utils/formUtils'

registerFields(
  [
    'tool_result_json_pointer',
    'tool',
    'trace',
    'integration_alias',
    'resolve_dynamic_values_in_response',
    'input_key',
    'tool_access',
    /^tool_access\./,
    /^tool_args\./,
    /^mcp_server\./,
  ],
  NodeTypes.TOOL
)

const TOOL_ARGS_MODE = {
  FORM: 'form',
  YAML: 'yaml',
} as const

type ToolArgsMode = (typeof TOOL_ARGS_MODE)[keyof typeof TOOL_ARGS_MODE]

interface WorkflowToolMeta {
  id: string
  toolkit?: string
}

/** The argument a `tool_args.<key>` issue path names. */
const getToolArgKey = (path: string): string | undefined => /^tool_args\.([^.]+)/.exec(path)?.[1]

interface ToolFormProps {
  project: string
  isGlobal?: boolean
  isCreator?: boolean
  toolConfig: ToolConfiguration
  showNewIntegrationPopup: (project: string, credentialType: string) => void
  // Sibling tool metadata from GET /workflows/id/{id} (outside yaml_config) that resolves a
  // tool's real toolkit name even after that toolkit has been un-approved and dropped from
  // the catalog. Not part of the saved config, so it's kept separate from `toolConfig`.
  workflowTools?: WorkflowToolMeta[]
}

export interface ToolFormValues {
  toolkits: AssistantToolkit[]
  mcpServers: MCPServerDetails[]
  tool_args?: Record<string, unknown>
  trace?: boolean
  tool_result_json_pointer?: string
  resolve_dynamic_values_in_response?: boolean
  input_key?: string
  /** Step keys the tool's schema asked for (`step_config`), keyed by step field. */
  step_config_values?: Record<string, unknown>
}

export interface ToolFormRef {
  getValues: () => ToolFormValues
  validate: () => Promise<boolean>
  isDirty: () => boolean
  reset: () => void
}

export const getValidationSchema = (requiredFields: string[]) => {
  const toolArgsValidation =
    requiredFields.length > 0
      ? Yup.mixed<Record<string, unknown>>().test(
          'required-fields',
          'Required fields are missing',
          function (value) {
            if (!value) return requiredFields.length === 0

            const argsObj = value as Record<string, unknown>
            const missingFields = requiredFields.filter((fieldName) =>
              isRequiredValueMissing(argsObj[fieldName])
            )

            if (missingFields.length > 0) {
              return this.createError({
                message: `Required fields: ${missingFields.join(', ')}`,
                path: 'tool_args',
              })
            }

            return true
          }
        )
      : Yup.mixed<Record<string, unknown>>().optional()

  return Yup.object().shape({
    toolkits: Yup.array().of(Yup.object()).default([]),
    mcpServers: Yup.array().of(Yup.object()).default([]),
    tool_args: toolArgsValidation,
    trace: Yup.boolean().optional(),
    tool_result_json_pointer: Yup.string().optional(),
    resolve_dynamic_values_in_response: Yup.boolean().optional(),
    input_key: Yup.string().optional(),
    step_config_values: Yup.object().optional(),
  })
}

const getDefaultValues = (config?: ToolConfiguration): ToolFormValues => {
  return {
    toolkits: [],
    mcpServers: [],
    tool_args: config?.tool_args || {},
    trace: config?.trace || false,
    tool_result_json_pointer: config?.tool_result_json_pointer || '',
    resolve_dynamic_values_in_response: config?.resolve_dynamic_values_in_response || false,
    input_key: config?.input_key || '',
    step_config_values: Object.fromEntries(
      Object.entries(config ?? {}).filter(([key]) => !TOOL_BASE_CONFIG_KEYS.includes(key))
    ),
  }
}

const ToolForm = forwardRef<ToolFormRef, ToolFormProps>(
  ({ toolConfig, project, isGlobal, isCreator, showNewIntegrationPopup, workflowTools }, ref) => {
    const { availableToolkits, getAssistantToolkits } = useSnapshot(assistantsStore)
    const { settings, indexSettings } = useSnapshot(settingsStore)
    const { tempIssues, markIssueDirty, getIssueField, selectedStateId, activeIssue } =
      useWorkflowContext()
    const [dynamicSchema, setDynamicSchema] = useState(() => getValidationSchema([]))

    const {
      control,
      getValues,
      trigger,
      setValue,
      watch,
      formState: { isDirty },
      reset,
      setError,
      clearErrors,
    } = useForm<ToolFormValues>({
      resolver: yupResolver(dynamicSchema) as any,
      mode: 'onChange',
      defaultValues: getDefaultValues(toolConfig),
    })

    const toolkits = watch('toolkits')
    const mcpServers = watch('mcpServers')
    const toolArgs = watch('tool_args')
    const stepConfigValues = watch('step_config_values')
    const [scriptBridgeEnabled] = useWorkspaceScriptBridgeEnabled()
    const selectedToolName = toolkits?.[0]?.tools?.[0]?.name
    const stepConfig = useToolStepConfig(selectedToolName)
    const hasInitialized = useRef(false)
    const yamlHasError = useRef(false)
    const yamlWasEdited = useRef(false)
    const [argsMode, setArgsMode] = useState<ToolArgsMode>(TOOL_ARGS_MODE.YAML)
    const [schemaRequiredFields, setSchemaRequiredFields] = useState<string[]>([])
    // Arguments the loaded schema renders a control for; null until the schema has loaded.
    const [schemaFieldNames, setSchemaFieldNames] = useState<string[] | null>(null)
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

    useImperativeHandle(
      ref,
      () => ({
        getValues: () => {
          const values = getValues()
          if (!stepConfig) return values

          // Only keys the current tool's schema declares are saved; a switched tool drops the rest.
          const fields = new Set(stepConfig.map((item) => item.field))
          return {
            ...values,
            step_config_values: Object.fromEntries(
              Object.entries(values.step_config_values ?? {}).filter(([key]) => fields.has(key))
            ),
          }
        },
        validate: async () => {
          const isValid = await trigger()
          const errors: Record<string, string> = {}

          if (schemaRequiredFields.length > 0 && toolArgs) {
            const argsObj = toolArgs as Record<string, unknown>
            schemaRequiredFields.forEach((fieldName) => {
              if (isRequiredValueMissing(argsObj[fieldName]))
                errors[fieldName] = 'Field is required'
            })
          }

          setValidationErrors(errors)

          return isValid && !yamlHasError.current && Object.keys(errors).length === 0
        },
        isDirty: () => isDirty || yamlWasEdited.current,
        reset: () => {
          reset(getValues())
          yamlWasEdited.current = false
        },
      }),
      [getValues, trigger, isDirty, reset, schemaRequiredFields, toolArgs, stepConfig]
    )

    const resolveToolArgsIssues = () => {
      const toolArgsIssues = tempIssues?.filter(
        (issue) =>
          (issue.stateId === selectedStateId || !issue.stateId) &&
          issue.path.startsWith('tool_args.')
      )

      toolArgsIssues?.forEach((issue) => markIssueDirty(issue))
    }

    const resetToolArgs = () => {
      setValue('tool_args', {}, { shouldValidate: true, shouldDirty: true })
      setSchemaRequiredFields([])
      setSchemaFieldNames(null)
      resolveToolArgsIssues()
    }

    const handleToolkitsChange = (newToolkits: AssistantToolkit[]) => {
      const toolChanged =
        toolkits?.[0]?.toolkit !== newToolkits?.[0]?.toolkit ||
        toolkits?.[0]?.tools?.[0]?.name !== newToolkits?.[0]?.tools?.[0]?.name

      setValue('toolkits', newToolkits, { shouldValidate: true, shouldDirty: true })
      if (toolChanged) {
        resetToolArgs()
        setValue('step_config_values', {}, { shouldDirty: true })
      }
      setArgsMode(TOOL_ARGS_MODE.FORM)
    }

    const handleMcpServersChange = (newMcpServers: MCPServerDetails[]) => {
      const toolChanged =
        mcpServers?.[0]?.name !== newMcpServers?.[0]?.name ||
        mcpServers?.[0]?.tools?.[0] !== newMcpServers?.[0]?.tools?.[0]

      setValue('mcpServers', newMcpServers, { shouldValidate: true, shouldDirty: true })
      if (toolChanged) {
        resetToolArgs()
        setValue('step_config_values', {}, { shouldDirty: true })
      }
      setArgsMode(TOOL_ARGS_MODE.FORM)
    }

    const handleToolArgsChange = (value: Record<string, any>) => {
      setValue('tool_args', value, { shouldValidate: true, shouldDirty: true })
      yamlHasError.current = false
      clearErrors('tool_args')
    }

    const handleYamlError = (hasError: boolean) => {
      yamlHasError.current = hasError
      yamlWasEdited.current = true
      if (hasError) {
        setError('tool_args', { type: 'manual', message: 'Invalid YAML' })
      } else {
        clearErrors('tool_args')
      }
    }

    const handleDynamicFormChange = (value: Record<string, unknown>) => {
      setValue('tool_args', value, { shouldValidate: true, shouldDirty: true })
      setValidationErrors({})
    }

    const handleSchemaEmpty = () => {
      setArgsMode(TOOL_ARGS_MODE.YAML)
      setSchemaRequiredFields([])
    }

    const handleSchemaLoaded = useCallback((requiredFields: string[], fieldNames: string[]) => {
      setSchemaRequiredFields(requiredFields)
      setSchemaFieldNames(fieldNames)
    }, [])

    /**
     * A `tool_args.<key>` issue on this state that no schema control can receive: the schema has no
     * such argument, or the arguments are edited as YAML. It binds to the arguments YAML editor.
     */
    const isUnmatchedArgIssue = (issue: { path: string; stateId?: string }) => {
      const key = getToolArgKey(issue.path)
      if (!key || issue.stateId !== selectedStateId) return false
      if (argsMode === TOOL_ARGS_MODE.YAML) return true
      return schemaFieldNames !== null && !schemaFieldNames.includes(key)
    }
    const unmatchedArgIssuePath = tempIssues?.find(isUnmatchedArgIssue)?.path
    const unmatchedArgField = unmatchedArgIssuePath
      ? getIssueField<HTMLDivElement>(unmatchedArgIssuePath, { stateOnly: true })
      : null

    // Go to Issue on an argument the form cannot show switches to YAML, where the key can be edited.
    const activeIssueIsUnmatchedArg =
      !!activeIssue && argsMode === TOOL_ARGS_MODE.FORM && isUnmatchedArgIssue(activeIssue)
    useEffect(() => {
      if (activeIssueIsUnmatchedArg) setArgsMode(TOOL_ARGS_MODE.YAML)
    }, [activeIssueIsUnmatchedArg])

    const getSelectedToolName = (): string | null => {
      if (mcpServers?.length && mcpServers[0]?.tools?.length) {
        return mcpServers[0].tools?.[0] ?? null
      }
      if (toolkits?.length && toolkits[0]?.tools?.length) {
        return toolkits[0].tools?.[0]?.name ?? null
      }
      return null
    }

    const selectedToolSettingId = useMemo((): string | undefined => {
      let settingId: string | undefined
      if (toolkits?.length) {
        const toolkit = toolkits[0]
        const firstTool = toolkit?.tools?.[0]

        const { id } = extractToolkitSettings(toolkit, firstTool)
        settingId = id
      }
      return settingId
    }, [toolkits])

    useEffect(() => {
      hasInitialized.current = false
      setArgsMode(TOOL_ARGS_MODE.FORM)
      setSchemaRequiredFields([])
      setSchemaFieldNames(null)
    }, [toolConfig?.id])

    useEffect(() => {
      setDynamicSchema(getValidationSchema(schemaRequiredFields))
    }, [schemaRequiredFields])

    useEffect(() => {
      if (!availableToolkits?.length) return
      if (hasInitialized.current) return

      hasInitialized.current = true

      if (toolConfig?.tool && !toolConfig?.mcp_server) {
        const resolvedToolkit =
          toolConfig.toolkit ?? workflowTools?.find((t) => t.id === toolConfig.id)?.toolkit

        const tools = [
          {
            name: toolConfig.tool,
            integration_alias: toolConfig.integration_alias,
            toolkit: resolvedToolkit,
          },
        ]

        const settingsObj = Object.fromEntries(
          Object.entries(settings).map(([key, value]) => [key, value as any])
        )

        const toolkitsFromConfig = getToolkitsFromConfiguration(
          tools,
          availableToolkits as AssistantToolkit[],
          settingsObj
        )

        const normalizedToolkits = normalizeToolkitSettingsForToolForm(toolkitsFromConfig)

        setValue('toolkits', normalizedToolkits, { shouldValidate: true, shouldDirty: false })
      }

      if (toolConfig?.mcp_server) {
        const mcpServers = getMCPServersFromConfiguration([toolConfig.mcp_server], settings as any)

        if (mcpServers.length > 0 && toolConfig.tool) {
          mcpServers[0].tools = [toolConfig.tool]
        }

        setValue('mcpServers', mcpServers, { shouldValidate: true, shouldDirty: false })
      }
    }, [availableToolkits?.length])

    useEffect(() => {
      if (!availableToolkits.length) {
        getAssistantToolkits()
      }
      if (isEmpty(settings)) {
        indexSettings()
      }
    }, [])

    if (!toolConfig || !availableToolkits.length) {
      return <Spinner inline rootClassName="pt-0" />
    }

    // The editors the tool's schema asks for are shown when the script bridge is on; otherwise an
    // issue on those fields goes to the summary. 'tool_access' is kept for steps whose tool
    // no longer declares it (the backend still rejects the key there).
    const shownStepConfig = scriptBridgeEnabled ? stepConfig ?? [] : []
    const shownFields = shownStepConfig.map((item) => item.field)
    const summaryStepFields = Array.from(
      new Set([...(stepConfig ?? []).map((item) => item.field), 'tool_access'])
    ).filter((field) => !shownFields.includes(field))
    const baseToolField = getIssueField('tool')
    const toolFieldCandidates = [
      baseToolField,
      getIssueField('integration_alias'),
      getIssueField('mcp_server.name'),
      getIssueField('mcp_server.description'),
      ...summaryStepFields.map((field) => getIssueField(field)),
    ]
    const toolField =
      toolFieldCandidates.find((field) => field.issue || field.fieldError) ?? baseToolField

    return (
      <div className="flex flex-col gap-4">
        <ToolSelector
          toolkits={toolkits || []}
          project={project}
          mcpServers={mcpServers || []}
          onToolkitsChange={(toolkits) => {
            handleToolkitsChange(toolkits)
            toolField.onChange()
          }}
          onMcpServersChange={(servers) => {
            handleMcpServersChange(servers)
            toolField.onChange()
          }}
          showNewIntegrationPopup={(project, credentialType) => {
            showNewIntegrationPopup(project, credentialType)
            toolField.onChange()
          }}
        />

        {toolField?.fieldError && <p className="text-text-error text-sm">{toolField.fieldError}</p>}

        {shownStepConfig.length > 0 && (
          <ToolStepConfigFields
            stepConfig={shownStepConfig}
            values={stepConfigValues ?? {}}
            onChange={(field, value) =>
              setValue(
                'step_config_values',
                { ...(getValues('step_config_values') ?? {}), [field]: value },
                { shouldValidate: true, shouldDirty: true }
              )
            }
            toolkits={availableToolkits as AssistantToolkit[]}
            settings={settings}
            getIssueField={getIssueField}
            project={project}
            showNewIntegrationPopup={showNewIntegrationPopup}
            isGlobal={isGlobal}
            isCreator={isCreator}
          />
        )}

        <FieldController
          name="input_key"
          control={control}
          render={({ field, fieldState }) => (
            <Input
              label="Input Key"
              placeholder="e.g. tool1_args or api_response.tool_input"
              error={fieldState.error?.message}
              {...field}
            />
          )}
        />

        {getSelectedToolName() && (
          <div className="flex flex-col gap-4">
            <div className="text-sm text-text-primary">Tool Arguments:</div>

            <Controller
              name="tool_args"
              control={control}
              render={({ field }) => (
                <>
                  {argsMode === TOOL_ARGS_MODE.FORM && (
                    <ToolArgumentsForm
                      toolName={getSelectedToolName()}
                      settingId={selectedToolSettingId}
                      value={field.value as Record<string, unknown>}
                      onChange={handleDynamicFormChange}
                      onSchemaEmpty={handleSchemaEmpty}
                      onSchemaLoaded={handleSchemaLoaded}
                      errors={validationErrors}
                    />
                  )}

                  {argsMode === TOOL_ARGS_MODE.YAML && (
                    <FieldAnnouncer
                      error={unmatchedArgField?.fieldError}
                      warning={unmatchedArgField?.fieldWarning}
                      errorClassName="text-sm text-failed-secondary"
                    >
                      {({ ariaDescribedBy }) => (
                        <div
                          ref={unmatchedArgField?.ref}
                          tabIndex={-1}
                          aria-describedby={ariaDescribedBy}
                          className="outline-none"
                        >
                          <YamlEditor
                            value={field.value as Record<string, any>}
                            onChange={(value) => {
                              handleToolArgsChange(value)
                              unmatchedArgField?.onChange()
                            }}
                            onValidationChange={handleYamlError}
                            helperText="Enter tool arguments as YAML key-value pairs."
                            placeholder={`some_option: "value"`}
                          />
                        </div>
                      )}
                    </FieldAnnouncer>
                  )}
                </>
              )}
            />
          </div>
        )}

        <FieldController
          name="tool_result_json_pointer"
          control={control}
          render={({ field, fieldState }) => (
            <Input
              label="Tool Result JSON Pointer"
              placeholder="path"
              error={fieldState.error?.message}
              {...field}
            />
          )}
        />

        <FieldController
          name="trace"
          control={control}
          render={({ field, fieldState }) => (
            <Switch
              {...field}
              label="Enable Tracing"
              value={field.value}
              error={fieldState.error?.message}
            />
          )}
        />

        <FieldController
          name="resolve_dynamic_values_in_response"
          control={control}
          render={({ field, fieldState }) => (
            <Switch
              {...field}
              label="Resolve Dynamic Values in Response"
              value={field.value}
              error={fieldState.error?.message}
            />
          )}
        />
      </div>
    )
  }
)

export default ToolForm
