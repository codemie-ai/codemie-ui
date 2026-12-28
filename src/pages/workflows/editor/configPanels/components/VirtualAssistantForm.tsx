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
import isNumber from 'lodash/isNumber'
import isString from 'lodash/isString'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Resolver, useForm } from 'react-hook-form'
import { useSnapshot } from 'valtio'

import AIFieldSvg from '@/assets/icons/ai-field.svg?react'
import Button from '@/components/Button'
import ExpandableTextarea from '@/components/form/ExpandableTextarea/ExpandableTextarea'
import Input from '@/components/form/Input'
import SkillSelector from '@/components/SkillSelector'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { AssistantFormContext } from '@/pages/assistants/components/AssistantForm/AssistantFormContext'
import ContextSelector from '@/pages/assistants/components/AssistantForm/components/ContextSelector'
import EffortSelect, {
  EffortWarning,
} from '@/pages/assistants/components/AssistantForm/components/EffortSelect'
import LLMSelector from '@/pages/assistants/components/AssistantForm/components/LLMSelector'
import SystemPromptGenAIPopup from '@/pages/assistants/components/AssistantForm/components/SystemPrompt/SystemPromptGenAIPopup'
import ToolsConfiguration, {
  ToolkitSection,
} from '@/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration'
import { useModelParamsFields } from '@/pages/assistants/hooks/useModelParamsFields'
import { assistantsStore } from '@/store/assistants'
import { projectsStore } from '@/store/projects'
import { settingsStore } from '@/store/settings'
import { isWorkflowAssistantMcpIssue, isWorkflowAssistantToolIssue } from '@/types/entity'
import {
  AssistantAIGeneratedFields,
  AssistantContext,
  AssistantToolkit,
} from '@/types/entity/assistant'
import { MCPServerDetails } from '@/types/entity/mcp'
import { Setting } from '@/types/entity/setting'
import { NodeTypes } from '@/types/workflowEditor/base'
import { AssistantConfiguration } from '@/types/workflowEditor/configuration'
import toaster from '@/utils/toaster'
import { getMCPServersFromConfiguration, getToolkitsFromConfiguration } from '@/utils/workflows'
import { useWorkflowContext } from '../../hooks/useWorkflowContext'
import { registerFields } from '../../utils/visualEditorFieldRegistry'
import FieldController from './FieldController'
import { virtualAssistantValidationSchema } from './virtualAssistantValidationSchema'

registerFields(
  ['system_prompt', 'model', 'temperature', 'effort', 'datasource_ids', 'skill_ids'],
  NodeTypes.ASSISTANT
)

export interface VirtualAssistantFormValues {
  system_prompt: string
  llm_model_type?: string
  temperature?: number
  effort?: string
  top_p?: number
  toolkits: AssistantToolkit[]
  mcp_servers: MCPServerDetails[]
  context: Array<AssistantContext>
  skill_ids: string[]
  disabled_context_tools: string[]
}

interface VirtualAssistantFormProps {
  project: string
  isGlobal?: boolean
  assistantConfig?: AssistantConfiguration
  showNewIntegrationPopup: (project: string, credentialType: string) => void
  onContentChange?: (isEmpty: boolean) => void
}

export interface VirtualAssistantFormRef {
  getValues: () => VirtualAssistantFormValues
  validate: () => Promise<boolean>
  setAIGeneratedFields: (fields: AssistantAIGeneratedFields) => void
  isDirty: () => boolean
  reset: () => void
}

const getDefaultValues = (config?: AssistantConfiguration): VirtualAssistantFormValues => ({
  system_prompt: config?.system_prompt || '',
  llm_model_type: config?.model || '',
  temperature: config?.temperature,
  effort: config?.effort,
  top_p: undefined,
  toolkits: [],
  mcp_servers: [],
  context: [],
  skill_ids: config?.skill_ids ?? [],
  disabled_context_tools: config?.disabled_context_tools ?? [],
})

const VirtualAssistantForm = forwardRef<VirtualAssistantFormRef, VirtualAssistantFormProps>(
  ({ assistantConfig, showNewIntegrationPopup, project, isGlobal, onContentChange }, ref) => {
    const { availableContext, availableToolkits } = useSnapshot(assistantsStore)
    const { activeIssue } = useWorkflowContext()
    const { settings } = useSnapshot(settingsStore)
    const [isSkillsEnabled] = useFeatureFlag('skills')
    const [projectDefaultModelId, setProjectDefaultModelId] = useState<string | null>(null)
    const notifiedModelIdRef = useRef<string | null>(null)
    const modelProject = isGlobal ? null : project
    const {
      control,
      getValues,
      trigger,
      setValue,
      watch,
      formState: { isDirty },
      reset,
    } = useForm<VirtualAssistantFormValues>({
      resolver: yupResolver(
        virtualAssistantValidationSchema
      ) as unknown as Resolver<VirtualAssistantFormValues>,
      context: { modelProject },
      mode: 'onChange',
      defaultValues: getDefaultValues(assistantConfig),
    })

    const [showRefinePromptPopup, setShowRefinePromptPopup] = useState(false)
    const [isSystemPromptAIGenerated, setIsSystemPromptAIGenerated] = useState(false)
    const toolkits = watch('toolkits')
    const mcpServers = watch('mcp_servers')
    const systemPrompt = watch('system_prompt')
    const selectedModel = watch('llm_model_type')
    const {
      temperaturePlaceholder,
      effortLevels,
      showEffortWarning,
      showTemperature,
      resetModelParams,
      clearTemperature,
    } = useModelParamsFields({
      selectedModel,
      project: modelProject,
      temperature: watch('temperature'),
      effort: watch('effort'),
      clearField: (name) => setValue(name, undefined),
      validateField: trigger,
    })

    // Goes through the field's onChange so the form turns dirty and the workflow issue resolves.
    const handleModelChange = (newModel: string, onChange: (value: string) => void) => {
      const previousModel = getValues('llm_model_type')
      if (newModel === previousModel) return

      onChange(newModel)
      // The select fills in the default model when none is set yet; only a real switch clears saved params.
      if (previousModel) resetModelParams()
    }

    // Fetch project default model on initial load
    useEffect(() => {
      if (!project || isGlobal) return
      const fetchDefaultModel = async () => {
        try {
          const projectData = await projectsStore.getProject(project)
          setProjectDefaultModelId(projectData.default_model ?? null)
        } catch (error) {
          console.error('Failed to fetch project default model:', error)
        }
      }
      fetchDefaultModel()
    }, [project, isGlobal])

    const handleLLMDropdownOpen = async () => {
      if (!project || isGlobal) return
      try {
        const projectData = await projectsStore.getProject(project)
        const newDefaultId = projectData.default_model ?? null

        if (newDefaultId !== projectDefaultModelId && notifiedModelIdRef.current !== newDefaultId) {
          notifiedModelIdRef.current = newDefaultId
          toaster.success(`Default model updated. Default has been updated.`)
        }

        setProjectDefaultModelId(newDefaultId)
      } catch (error) {
        console.error('Failed to sync project default model:', error)
      }
    }

    // biome-ignore lint/nursery/noMixedReturns: undefined means no section is opened
    const defaultOpenToolkitSection = useMemo(() => {
      if (activeIssue && isWorkflowAssistantMcpIssue(activeIssue)) {
        return 'mcp' as ToolkitSection
      }

      if (activeIssue && isWorkflowAssistantToolIssue(activeIssue)) {
        const toolkit = availableToolkits?.find((tk) => tk.toolkit === activeIssue.meta.toolkitName)
        if (!toolkit) return 'tools' as ToolkitSection
        return 'tools' as ToolkitSection
      }
    }, [activeIssue, availableToolkits])

    const handleAIGenerated = (fields: AssistantAIGeneratedFields) => {
      setIsSystemPromptAIGenerated(true)
      setValue('system_prompt', fields.system_prompt, { shouldValidate: true })

      if (fields.toolkits?.length > 0) {
        setValue('toolkits', fields.toolkits as AssistantToolkit[], { shouldValidate: true })
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        getValues: () => {
          const values = getValues()
          if (
            (isString(values.temperature) && !isEmpty(values.temperature)) ||
            isNumber(values.temperature)
          )
            values.temperature = Number(values.temperature)
          else delete values.temperature

          if (!values.effort) delete values.effort

          return values
        },
        validate: async () => {
          return trigger()
        },
        setAIGeneratedFields: (fields: AssistantAIGeneratedFields) => {
          handleAIGenerated(fields)
        },
        isDirty: () => isDirty,
        reset: () => reset(getValues()),
      }),
      [getValues, trigger, isDirty, setValue, setIsSystemPromptAIGenerated, reset]
    )

    const handleToolkitsChange = useCallback(
      (newToolkits: AssistantToolkit[]) => {
        setValue('toolkits', newToolkits, { shouldValidate: true })
      },
      [setValue]
    )

    const handleDisabledContextToolsChange = useCallback(
      (next: string[]) => {
        setValue('disabled_context_tools', next, { shouldValidate: true })
      },
      [setValue]
    )

    const handleMcpServersChange = useCallback(
      (newMcpServers: MCPServerDetails[]) => {
        setValue('mcp_servers', newMcpServers, { shouldValidate: true })
      },
      [setValue]
    )

    const handlePromptRefined = (refinedPrompt: string) => {
      setValue('system_prompt', refinedPrompt, { shouldValidate: true })
      setIsSystemPromptAIGenerated(true)
    }

    const settingsRef = useRef(settings)
    settingsRef.current = settings

    useEffect(() => {
      if (!availableContext?.length || !assistantConfig?.datasource_ids?.length) return

      const selectedContext = availableContext.filter((context) =>
        assistantConfig.datasource_ids?.includes(context.id)
      )

      setValue('context', selectedContext, { shouldValidate: true, shouldDirty: false })
    }, [availableContext, assistantConfig?.datasource_ids, setValue])

    useEffect(() => {
      if (!availableToolkits?.length) return

      const typedSettings = settingsRef.current as Record<string, Setting[]>

      if (assistantConfig?.tools?.length) {
        setValue(
          'toolkits',
          getToolkitsFromConfiguration(
            assistantConfig.tools,
            availableToolkits as AssistantToolkit[],
            typedSettings
          ),
          { shouldValidate: true, shouldDirty: false }
        )
      }

      if (assistantConfig?.mcp_servers?.length) {
        setValue(
          'mcp_servers',
          getMCPServersFromConfiguration(assistantConfig.mcp_servers, typedSettings),
          { shouldValidate: true, shouldDirty: false }
        )
      }
    }, [availableToolkits?.length, assistantConfig?.tools])

    useEffect(() => {
      const isEmpty = !systemPrompt && (!toolkits || toolkits.length === 0)
      onContentChange?.(isEmpty)
    }, [systemPrompt, toolkits, onContentChange])

    useEffect(() => {
      reset(getValues()) // reset so form is not dirty
    }, [])

    return (
      <>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            {systemPrompt && (
              <div className="flex justify-start">
                <Button
                  variant="magical"
                  size="small"
                  onClick={() => setShowRefinePromptPopup(true)}
                >
                  Refine with AI
                </Button>
              </div>
            )}

            <FieldController
              name="system_prompt"
              control={control}
              render={({ field, fieldState }) => (
                <div className="relative">
                  <ExpandableTextarea
                    label="System Instructions"
                    placeholder="Enter system instructions for the assistant"
                    rows={8}
                    error={fieldState.error?.message}
                    {...field}
                    onChange={(e) => {
                      setIsSystemPromptAIGenerated(false)
                      field.onChange(e)
                    }}
                  />
                  {isSystemPromptAIGenerated && (
                    <div className="absolute top-10 right-4">
                      <AIFieldSvg />
                    </div>
                  )}
                </div>
              )}
            />
          </div>

          <div className="flex gap-x-4 gap-y-4 flex-wrap">
            <FieldController
              name="llm_model_type"
              configPath="model"
              control={control}
              render={({ field, fieldState }) => (
                <LLMSelector
                  label="LLM model"
                  placeholder="Select model"
                  className="grow max-w-sm"
                  project={modelProject}
                  error={fieldState.error?.message}
                  preserveUnavailableSelection
                  onDropdownOpen={handleLLMDropdownOpen}
                  {...field}
                  onChange={(newModel: string) => handleModelChange(newModel, field.onChange)}
                />
              )}
            />

            {showTemperature && (
              <FieldController
                name="temperature"
                control={control}
                render={({ field, fieldState }) => (
                  <Input
                    label="Temperature"
                    placeholder={temperaturePlaceholder}
                    rootClass="w-24"
                    error={fieldState.error?.message}
                    data-testid="virtual-assistant-temperature-input"
                    {...field}
                  />
                )}
              />
            )}

            {effortLevels.length > 0 && (
              <FieldController
                name="effort"
                control={control}
                render={({ field, fieldState }) => (
                  <EffortSelect
                    levels={effortLevels}
                    value={field.value}
                    error={fieldState.error?.message}
                    onChange={(value) => {
                      field.onChange(value)
                      clearTemperature()
                    }}
                  />
                )}
              />
            )}
          </div>

          {showEffortWarning && <EffortWarning />}

          <FieldController
            name="context"
            configPath="datasource_ids"
            control={control}
            render={({ field, fieldState }) => (
              <ContextSelector
                {...field}
                error={fieldState.error?.message}
                project={project}
                withID
              />
            )}
          />

          {isSkillsEnabled && (
            <FieldController
              name="skill_ids"
              control={control}
              render={({ field, fieldState }) => (
                <SkillSelector {...field} project={project} error={fieldState.error?.message} />
              )}
            />
          )}

          <AssistantFormContext.Provider value={{ project, isChatConfig: true }}>
            <ToolsConfiguration
              toolkits={toolkits || []}
              mcpServers={mcpServers || []}
              onToolkitsChange={handleToolkitsChange}
              onMcpServersChange={handleMcpServersChange}
              showNewIntegrationPopup={showNewIntegrationPopup}
              defaultOpenSection={defaultOpenToolkitSection}
              context={watch('context')}
              disabledContextTools={watch('disabled_context_tools') ?? []}
              onDisabledContextToolsChange={handleDisabledContextToolsChange}
            />
          </AssistantFormContext.Provider>
        </div>

        <SystemPromptGenAIPopup
          isVisible={showRefinePromptPopup}
          existingPrompt={systemPrompt}
          onHide={() => setShowRefinePromptPopup(false)}
          onSuggestedPrompt={handlePromptRefined}
        />
      </>
    )
  }
)

export default VirtualAssistantForm
