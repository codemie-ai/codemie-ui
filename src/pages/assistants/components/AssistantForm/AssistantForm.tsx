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
import uniq from 'lodash/uniq'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useSnapshot } from 'valtio'
import * as Yup from 'yup'

import Accordion from '@/components/Accordion'
import Button from '@/components/Button'
import InfoBox from '@/components/form/InfoBox'
import Switch from '@/components/form/Switch'
import GuardrailAssignmentPanel from '@/components/guardrails/GuardrailAssignmentPanel/GuardrailAssignmentPanel'
import { guardrailAssignmentsSchema } from '@/components/guardrails/GuardrailAssignmentPanel/schemas/guardrailAssignmentSchema'
import SkillSelector from '@/components/SkillSelector'
import ToolCallPolicyDropdown, {
  ToolCallPolicy,
} from '@/components/ToolCallPolicyDropdown/ToolCallPolicyDropdown'
import { SYSTEM_PROMPT_VARIABLES } from '@/constants'
import { ASSISTANT_INDEX_SCOPES, AssistantType } from '@/constants/assistants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { FormIDs } from '@/constants/formIds'
import { MAX_SKILLS_PER_ASSISTANT } from '@/constants/skills'
import {
  useFeatureFlag,
  useHeadroomEnabled,
  useRequestHedgingEnabled,
} from '@/hooks/useFeatureFlags'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useUnsavedChanges } from '@/hooks/useUnsavedChangesWarning'
import MissingIntegrationsModal from '@/pages/assistants/components/MissingIntegrationsModal'
import {
  useMissingIntegrationsModal,
  SubmitResponse,
} from '@/pages/assistants/hooks/useMissingIntegrationsModal'
import { buildEffortRule } from '@/pages/assistants/utils/effortConstraints'
import { buildTemperatureRule } from '@/pages/assistants/utils/temperatureConstraints'
import {
  AssistantFeatures,
  getAssistantFeatures,
  useCodeMinionsEnabled,
  withCodeMinionsFlag,
} from '@/pages/chat/hooks/useAssistantFeatures'
import { assistantsStore, userStore } from '@/store'
import { providersStore } from '@/store/providers'
import { settingsStore } from '@/store/settings'
import {
  CodeMinionFormValue,
  mergeCodeminion,
  toCodeminionFormValue,
} from '@/store/utils/assistants'
import {
  Assistant,
  AssistantAIGeneratedFields,
  AssistantAIRefineFields,
  AssistantAIFieldMarkers,
  AssistantToolkit,
  HeadroomConfig as HeadroomConfigType,
  AssistantContext,
  ContextType,
} from '@/types/entity/assistant'
import { CodeMinionConfig } from '@/types/entity/codeminion'
import { GuardrailEntity } from '@/types/entity/guardrail'
import { MCPServerDetails } from '@/types/entity/mcp'
import { Provider } from '@/types/entity/provider'
import { getCategoryIds } from '@/utils/assistants'
import { isFeatureEnabled } from '@/utils/featureFlags'
import { SETTING_TYPE_USER } from '@/utils/settings'
import toaster from '@/utils/toaster'
import { cn } from '@/utils/utils'

import { compareFormData } from '../../utils/compareFormData'
import { resolveInitialLlmModelType } from '../../utils/resolveInitialLlmModelType'
import AssistantSelector from '../AssistantSelector'
import { AssistantFormContext } from './AssistantFormContext'
import CodeMinionSection, {
  MAX_CODEMINION_PLUGINS,
  MAX_CODEMINION_REPOSITORIES,
} from './CodeMinion/CodeMinionSection'
import {
  classifyIntegrationIds,
  MAX_CODEMINION_INTEGRATIONS,
  OUT_OF_PROJECT_MESSAGE,
} from './CodeMinion/IntegrationsPicker'
import {
  CODEMINION_PUBLIC_HOSTS_ERROR,
  MAX_CODEMINION_PUBLIC_HOSTS,
  PUBLIC_HOSTS_SETUP_MAX_MESSAGE,
  PUBLIC_HOSTS_WORK_MAX_MESSAGE,
} from './CodeMinion/publicHostGroups'
import LLMSelector from './components/LLMSelector'
import RefineAssistantModal from '../RefineAssistantModal/RefineAssistantModal'
import { AssistantSetupSection } from './components/AssistantSetup'
import ModelSelectorField from './components/AssistantSetup/ModelSelectorField'
import SystemInstructionsField from './components/AssistantSetup/SystemInstructionsField'
import { isBackendFileUrl } from './components/AssistantSetup/utils/getFileNameFromUrl'
import ContextSelector from './components/ContextSelector'
import HeadroomConfigField, { DEFAULT_HEADROOM_CONFIG } from './components/HeadroomConfig'
import HedgingConfigField from './components/HedgingConfig'
import InteractiveFeaturesAccordion from './components/InteractiveFeaturesAccordion'
import RefineWithAIPromptPopup from './components/RefineWithAIPromptPopup'
import { getGitConfigurationHint, GitDatasourceHint } from './components/Toolkits/GitDatasourceHint'
import ToolsConfiguration from './components/Toolkits/ToolsConfiguration'
import ToolOutputVisibilitySection from './components/ToolOutputVisibilitySection'
import { TOOL_PERMISSIONS_LABEL } from './constants'
import { useRefineAIRecommendations } from './hooks/useRefineAIRecommendations'

export const MAX_CATEGORIES = 3
const PROMPT_VARIABLE_RE = /\{\{(.*?)\}\}/g

const systemPromptVariablesValidator = (value, { parent, createError }) => {
  const availableVariables = [
    ...SYSTEM_PROMPT_VARIABLES,
    ...(parent.prompt_variables?.map((item) => item.key) || []),
  ]
  const variables = [...value.matchAll(PROMPT_VARIABLE_RE)].map((match) => match[1].trim())

  const undefinedVariables = variables.filter((variable) => !availableVariables.includes(variable))

  if (undefinedVariables.length) {
    return createError({
      message: `Unknown prompt variables: ${uniq(undefinedVariables).join(', ')}`,
      path: 'system_prompt',
    })
  }

  return true
}

// A CodeMinion save refusal the form can point at, matched by the field path the backend names
const CODEMINION_ROW_ERROR_RE = /\bcodeminion\.(plugins|repositories)(\[\d+\]|\.\d+)/
const CODEMINION_PUBLIC_HOSTS_ERROR_RE = /\bcodeminion\.public_hosts/
const INSTRUCTIONS_ERROR_RE = /\b(system_prompt|instructions)\s*:/
const HTTP_UNPROCESSABLE = 422
// Blank rows are dropped before the save, so the position the backend names may not be the row shown
export const CODEMINION_ROW_ERROR =
  'The server refused a plugin or repository row. Check the Claude Code plugins and repositories, then save again.'

// Read from the form context: the CodeMinion rules apply only to a CodeMinion
const IS_CODEMINION = '$codeminion'

const hasUserInfo = (url: string) => /^https?:\/\/[^/?#]*@/i.test(url)

// Leading "-" would be read as a git option
const notOption = (label: string) =>
  Yup.string()
    .optional()
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s.test(
          'not-option',
          `${label} must not start with "-"`,
          (value) => !value?.startsWith('-')
        ),
    })

const codeminionRepositorySchema = Yup.object({
  url: Yup.string()
    .default('')
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s
          .trim()
          .required('Repository URL is required')
          .matches(/^https?:\/\//i, 'Repository URL must start with http:// or https://')
          .test(
            'no-user-info',
            'Repository URL must not contain a user name or password',
            (value) => !value || !hasUserInfo(value)
          ),
    }),
  branch: notOption('Branch'),
  name: notOption('Name'),
})

const integrationIds = (label: string) =>
  Yup.array()
    .of(Yup.string().required())
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s
          .max(
            MAX_CODEMINION_INTEGRATIONS,
            `At most ${MAX_CODEMINION_INTEGRATIONS} ${label} allowed`
          )
          // The ids held by another project, worked out by the form from the loaded settings
          .test('in-project', OUT_OF_PROJECT_MESSAGE, function check(ids) {
            const held = this.options.context?.outOfProject as Set<string> | undefined
            return !held || !ids?.some((id) => held.has(id))
          }),
    })

// The backend's rules for a plugin row (CodeMinionPlugin), matched in full
const PLUGIN_MARKETPLACE_RE = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/[A-Za-z0-9._~/-]+$/
const PLUGIN_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const pluginRow = (path: string) => Number(/plugins\[(\d+)\]/.exec(path)?.[1] ?? 0) + 1

// A new row with both fields blank is dropped on save; a half-filled row, or a saved row with a
// blank field, is an error so clearing fields never silently deletes a saved plugin
const pluginField = (field: string, pattern: RegExp, describe: string) =>
  Yup.string()
    .default('')
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s.test('plugin-field', function check(value) {
          const { marketplace, plugin, saved } = this.parent as {
            marketplace?: string
            plugin?: string
            saved?: boolean
          }
          const blank = !value?.trim()
          if (blank && !saved && !marketplace?.trim() && !plugin?.trim()) return true
          // Names the row and the field, never the value
          if (blank)
            return this.createError({
              message: `Plugin ${pluginRow(this.path)}: ${field} is required`,
            })
          return (
            pattern.test(value) ||
            this.createError({ message: `Plugin ${pluginRow(this.path)}: ${describe}` })
          )
        }),
    })

const codeminionPluginSchema = Yup.object({
  marketplace: pluginField(
    'marketplace',
    PLUGIN_MARKETPLACE_RE,
    'the marketplace must be an https URL with a path, without a user name'
  ),
  plugin: pluginField(
    'plugin',
    PLUGIN_NAME_RE,
    'the plugin name must use lower-case letters, digits, ".", "_" or "-", at most 64 characters'
  ),
})

const publicHostsPhase = (message: string) =>
  Yup.array()
    .of(Yup.string().required())
    .default([])
    .when(IS_CODEMINION, {
      is: true,
      then: (s) => s.max(MAX_CODEMINION_PUBLIC_HOSTS, message),
    })

const codeminionSchema = Yup.object({
  agent: Yup.string<CodeMinionFormValue['agent']>().default('claude-code'),
  repositories: Yup.array()
    .of(codeminionRepositorySchema)
    .default([])
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s.max(
          MAX_CODEMINION_REPOSITORIES,
          `At most ${MAX_CODEMINION_REPOSITORIES} repositories are allowed`
        ),
    }),
  integrations: integrationIds('integrations are').default([]),
  setup_integrations: integrationIds('setup integrations are').nullable().default(null),
  setup_script: Yup.string().default(''),
  plugins: Yup.array()
    .of(codeminionPluginSchema)
    .default([])
    .when(IS_CODEMINION, {
      is: true,
      then: (s) =>
        s.max(MAX_CODEMINION_PLUGINS, `At most ${MAX_CODEMINION_PLUGINS} plugins are allowed`),
    }),
  public_hosts: Yup.object({
    setup: publicHostsPhase(PUBLIC_HOSTS_SETUP_MAX_MESSAGE),
    work: publicHostsPhase(PUBLIC_HOSTS_WORK_MAX_MESSAGE),
  }),
})

const formSchema = Yup.object()
  .shape({
    project: Yup.string().required(),
    name: Yup.string().trim().required('Name is required'),
    shared: Yup.boolean().default(false),
    is_global: Yup.boolean().default(false),
    slug: Yup.string(),
    description: Yup.string().required('Description is required'),
    // A CodeMinion may run without instructions
    system_prompt: Yup.string()
      .default('')
      .when(IS_CODEMINION, {
        is: true,
        otherwise: (s) => s.required('System instructions are required'),
      })
      .test('format', systemPromptVariablesValidator),
    icon_url: Yup.string()
      .nullable()
      .optional()
      .test('url', 'Please enter a valid URL', (value) => {
        if (!value || isBackendFileUrl(value)) return true
        return /^https?:\/\/.+/.test(value)
      }),
    llm_model_type: Yup.string().when(IS_CODEMINION, {
      is: true,
      then: (s) => s.required('LLM model is required'),
    }),
    enable_image_generation: Yup.boolean().default(false),
    image_generation_model: Yup.string().nullable().optional(),
    file_attachment_enabled: Yup.boolean().default(true),
    categories: Yup.array().of(Yup.string().required()),
    conversation_starters: Yup.array()
      .of(Yup.string().max(200, 'Each starter must be at most 200 characters long').default(''))
      .required(),
    nestedAssistants: Yup.array().of(
      Yup.object().shape({ id: Yup.string().required(), name: Yup.string().required() })
    ),
    temperature: buildTemperatureRule().nullable(),
    effort: buildEffortRule().nullable(),
    top_p: Yup.number()
      .nullable()
      .min(0, 'Top P must be at least 0')
      .max(1, 'Top P must be at most 1')
      .transform((value, originalValue) => (originalValue === '' ? undefined : value))
      .typeError('Top P must be a number'),
    tools_tokens_size_limit: Yup.number()
      .nullable()
      .integer('Limit Tool Output Tokens must be an integer')
      .positive('Limit Tool Output Tokens must be a positive number')
      .transform((value, originalValue) => (originalValue === '' ? undefined : value))
      .typeError('Limit Tool Output Tokens must be a number'),
    context: Yup.array().of(
      Yup.object().shape({ name: Yup.string().required(), context_type: Yup.string().required() })
    ),
    toolkits: Yup.array().of(Yup.object()),
    is_react: Yup.boolean(),
    mcp_servers: Yup.array().of(Yup.object()),
    prompt_variables: Yup.array().default([]),
    smart_tool_selection_enabled: Yup.boolean().default(false),
    hedging_config: Yup.object({
      tool: Yup.object({
        name: Yup.string(),
      })
        .nullable()
        .optional(),
      provider_tool: Yup.object({
        provider_name: Yup.string(),
        toolkit_name: Yup.string(),
        tool_name: Yup.string(),
        datasource_name: Yup.string().nullable().optional(),
        result_condition: Yup.string().nullable().optional(),
      })
        .nullable()
        .optional(),
      timeout_ms: Yup.number().min(1, 'Must be at least 1').default(200),
      input_mapping: Yup.object().default({}),
      output_field: Yup.string().nullable().optional(),
    })
      .nullable()
      .default(null),
    headroom_config: Yup.object({
      enabled: Yup.boolean().required(),
      compress_user_messages: Yup.boolean().required(),
      compress_tool_outputs: Yup.boolean().required(),
      strategy: Yup.string().oneOf(['lossless', 'balanced', 'aggressive']).required(),
    })
      .nullable()
      .optional()
      .default(undefined),
    interactive_enabled: Yup.boolean().default(false),
    hide_tool_outputs: Yup.boolean().default(false),
    skill_ids: Yup.array()
      .of(Yup.string())
      .max(MAX_SKILLS_PER_ASSISTANT, `Maximum ${MAX_SKILLS_PER_ASSISTANT} skills allowed`)
      .default([]),

    enabled_builtin_subagents: Yup.array().of(Yup.string()).default([]),
    tool_call_policy: Yup.string().default(ToolCallPolicy.AUTO_APPROVE),
    allow_override: Yup.boolean().default(false),
    codeminion: codeminionSchema,
  })
  .shape(guardrailAssignmentsSchema)

/** Which form sections an assistant type shows; every section of the form reads this one map. */
export const getSectionVisibility = (features: AssistantFeatures) => ({
  /** Slug, conversation starters and the Extra configuration accordion */
  assistantFields: features.assistantConfig,
  /** The model next to the CodeMinion's agent instead of inside Extra configuration */
  modelInline: features.codeminionConfig,
  interactiveFeatures: features.assistantConfig,
  context: features.assistantConfig,
  // Chat-side keys turn these off for other types (AgentCore) too; the form hides them only here
  imageGeneration: features.assistantConfig,
  fileAttachments: features.assistantConfig,
  skills: features.assistantConfig,
  tools: features.assistantConfig,
  hedging: features.assistantConfig,
  codeminion: features.codeminionConfig,
  aiGeneration: features.aiGeneration,
})

export type SectionVisibility = ReturnType<typeof getSectionVisibility>

export { AssistantFormContext }

export type AssistantFormSchema = Yup.InferType<typeof formSchema>

/** What the form submits: the form values with `codeminion` as the config to store */
export type AssistantFormValues = Omit<AssistantFormSchema, 'codeminion'> & {
  codeminion?: CodeMinionConfig
}

export interface AssistantFormRef {
  submit: () => void
  getValues: () => AssistantFormValues
  addAIGeneratedFields: (values: AssistantAIGeneratedFields) => void
  handleRefineWithAI: () => void
  unblockTransition: () => void
  /** Open the missing-integrations modal for a validation result obtained outside the form. */
  showMissingIntegrations: (
    validation: NonNullable<SubmitResponse['validation']>,
    values: AssistantFormValues
  ) => void
}

interface AssistantFormProps {
  isEditing?: boolean
  isChatConfig?: boolean
  assistant?: Assistant
  onSubmit: (values: AssistantFormValues, skipValidation?: boolean) => Promise<SubmitResponse>
  onSuccess?: () => void
  onCancel?: () => void
  showNewIntegrationPopup: (project: string, credentialType: string) => void
}

const AssistantForm = forwardRef<AssistantFormRef, AssistantFormProps>(
  (
    { isEditing, isChatConfig, assistant, onSubmit, onSuccess, onCancel, showNewIntegrationPopup },
    ref
  ) => {
    const [isRequestHedgingEnabled] = useRequestHedgingEnabled()
    const isHeadroomEnabled = useHeadroomEnabled()
    const isMobileLayout = useIsMobileLayout()
    const isCodemieAssistant = !assistant?.type || assistant.type === AssistantType.CODEMIE
    const { builtinSubagentsCatalog, getBuiltinSubagentsCatalog } = useSnapshot(assistantsStore)
    const toolPermissionsEnabled = isFeatureEnabled(FEATURE_FLAGS.TOOL_PERMISSIONS)
    const codeMinionsEnabled = useCodeMinionsEnabled()
    const SECTION_VISIBILITY = getSectionVisibility(
      withCodeMinionsFlag(
        getAssistantFeatures(assistant?.type),
        assistant?.type,
        codeMinionsEnabled
      )
    )
    const [toolkits, setToolkits] = useState<AssistantToolkit[]>(assistant?.toolkits ?? [])
    const [disabledContextTools, setDisabledContextTools] = useState<string[]>(
      assistant?.disabled_context_tools ?? []
    )
    const [mcpServers, setMcpServers] = useState<MCPServerDetails[]>(assistant?.mcp_servers ?? [])
    const [hedgeableToolkits, setHedgeableToolkits] = useState<AssistantToolkit[]>([])
    const [providers, setProviders] = useState<Provider[]>([])
    const [providerDatasources, setProviderDatasources] = useState<AssistantContext[]>([])
    const [showRefinePromptPopup, setShowRefinePromptPopup] = useState(false)
    const [showRefineModal, setShowRefineModal] = useState(false)
    const [refineFields, setRefineFields] = useState<AssistantAIRefineFields>({})
    const [isSkillsEnabled] = useFeatureFlag('skills')
    const [isKnowledgeBasesEnabled] = useFeatureFlag(FEATURE_FLAGS.KNOWLEDGE_BASES)
    const [isDatasourcesEnabled] = useFeatureFlag(FEATURE_FLAGS.DATASOURCES)
    const [isCodeIndexingEnabled] = useFeatureFlag(FEATURE_FLAGS.CODE_INDEXING)
    const [formSubmitError, setFormSubmitError] = useState<string | null>(null)
    const [isSmartToolSelectionAvailable] = useFeatureFlag(FEATURE_FLAGS.SMART_TOOL_SELECTION)
    const isDataSourcesSurfaceEnabled =
      isKnowledgeBasesEnabled || isDatasourcesEnabled || isCodeIndexingEnabled
    const [aiGeneratedFieldMarkers, setAiGeneratedFieldMarkers] = useState<AssistantAIFieldMarkers>(
      {
        name: false,
        description: false,
        conversation_starters: false,
        system_prompt: false,
        toolkits: false,
        categories: false,
        context: false,
      }
    )

    useEffect(() => {
      // Load catalog once so built-in subagents can be shown in the dropdown
      getBuiltinSubagentsCatalog?.()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Mirror of the backend slugify (codemie.core.utils.slugify) so UI and server agree.
    const getSlugFromName = (name = '') =>
      name
        .toLowerCase()
        .replace(/[\s_]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/(?:^-)|(?:-$)/g, '')

    // The schema reads this at validation; the ids held by another project are set below, once the
    // form values and the loaded settings are known
    const resolverContext = useRef({
      codeminion: SECTION_VISIBILITY.codeminion,
      outOfProject: new Set<string>(),
    })
    const [settingsLoaded, setSettingsLoaded] = useState(false)
    const {
      control,
      formState,
      watch,
      handleSubmit,
      setValue,
      getValues,
      trigger,
      setError,
      clearErrors,
    } = useForm<AssistantFormSchema>({
      mode: 'all',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      resolver: yupResolver(formSchema) as any,
      // The resolver hands this to the schema as its context (`$codeminion`)
      context: resolverContext.current,
      defaultValues: {
        project: assistant?.project ?? '',
        name: assistant?.name ?? '',
        description: assistant?.description ?? '',
        categories: getCategoryIds(assistant?.categories),
        conversation_starters: assistant?.conversation_starters ?? [''],
        system_prompt: assistant?.system_prompt ?? '',
        icon_url: assistant?.icon_url ?? '',
        shared: assistant?.shared ?? false,
        is_global: assistant?.is_global ?? false,
        llm_model_type: resolveInitialLlmModelType(assistant),
        enable_image_generation: assistant?.enable_image_generation ?? false,
        image_generation_model: assistant?.image_generation_model ?? '',
        file_attachment_enabled: assistant?.file_attachment_enabled ?? true,
        slug: assistant?.slug?.length ? assistant.slug : getSlugFromName(assistant?.name),
        temperature: assistant?.temperature ?? undefined,
        effort: assistant?.effort ?? undefined,
        top_p: assistant?.top_p ?? undefined,
        tools_tokens_size_limit: assistant?.tools_tokens_size_limit ?? undefined,
        context: assistant?.context ?? [],
        nestedAssistants: assistant?.nestedAssistants ?? [],
        prompt_variables: assistant?.prompt_variables ?? [],
        smart_tool_selection_enabled: assistant?.smart_tool_selection_enabled ?? false,
        hedging_config: assistant?.hedging_config ?? null,
        headroom_config: assistant?.headroom_config
          ? { ...DEFAULT_HEADROOM_CONFIG, ...assistant.headroom_config }
          : undefined,
        interactive_enabled: assistant?.interactive_enabled ?? false,
        hide_tool_outputs: assistant?.hide_tool_outputs ?? false,
        guardrail_assignments: assistant?.guardrail_assignments ?? [],
        skill_ids: assistant?.skills?.map((s) => s.id) ?? [],
        enabled_builtin_subagents: assistant?.enabled_builtin_subagents ?? [],
        tool_call_policy:
          assistant?.tool_permissions?.tool_call_policy ??
          (SECTION_VISIBILITY.codeminion
            ? ToolCallPolicy.APPROVE_FOR_ME
            : ToolCallPolicy.AUTO_APPROVE),
        allow_override: assistant?.tool_permissions?.allow_override ?? false,
        codeminion: toCodeminionFormValue(assistant?.codeminion),
      },
    })
    const { errors } = formState
    // List-level CodeMinion errors have no field of their own to show them
    // A CodeMinion has no model params fields: a model switch clears what was tuned for the old one
    const clearModelParams = () => {
      setValue('temperature', undefined)
      setValue('top_p', undefined)
      setValue('effort', undefined)
    }

    const codeminionListErrors = [
      errors.codeminion?.repositories?.message ?? errors.codeminion?.repositories?.root?.message,
      errors.codeminion?.integrations?.message,
      errors.codeminion?.setup_integrations?.message,
      errors.codeminion?.plugins?.message ?? errors.codeminion?.plugins?.root?.message,
      errors.codeminion?.public_hosts?.setup?.message ??
        errors.codeminion?.public_hosts?.setup?.root?.message,
      errors.codeminion?.public_hosts?.work?.message ??
        errors.codeminion?.public_hosts?.work?.root?.message,
    ].filter((message): message is string => !!message)

    const formId = FormIDs.ASSISTANT_FORM

    const prepareFormData = () => {
      const values = getValues()
      const preparedValues = {
        ...values,
        toolkits,
        disabled_context_tools: disabledContextTools,
        mcp_servers: mcpServers,
        conversation_starters: values.conversation_starters?.filter(Boolean) ?? [],
      }

      preparedValues.enable_image_generation = !!values.enable_image_generation
      preparedValues.image_generation_model = values.enable_image_generation
        ? values.image_generation_model || null
        : null
      preparedValues.file_attachment_enabled = values.file_attachment_enabled !== false

      preparedValues.is_react = !!assistant?.is_react
      preparedValues.slug ??= getSlugFromName(preparedValues.name)

      // On edit, a cleared optional numeric param must be sent as explicit null: omitting the
      // key makes the backend keep the previously stored value. On create there is no stored
      // value to clear, so an untouched field stays omitted and the backend/model default applies.
      const toNumberOrNull = (value: unknown): number | null | undefined => {
        if (value != null && value !== '') return Number(value)
        return isEditing ? null : undefined
      }
      // Same clear-on-edit contract as the numeric params above.
      const toEffortOrNull = (value: string | null | undefined): string | null | undefined => {
        if (value) return value
        return isEditing ? null : undefined
      }

      return {
        ...preparedValues,
        temperature: toNumberOrNull(values.temperature),
        top_p: toNumberOrNull(values.top_p),
        effort: toEffortOrNull(values.effort),
        tools_tokens_size_limit: toNumberOrNull(values.tools_tokens_size_limit),
        // A CodeMinion always has a policy: the section shows it whatever the feature flag says
        tool_permissions:
          (isCodemieAssistant && toolPermissionsEnabled) || SECTION_VISIBILITY.codeminion
            ? {
                tool_call_policy: values.tool_call_policy,
                allow_override: !!values.allow_override,
              }
            : assistant?.tool_permissions,
        codeminion: SECTION_VISIBILITY.codeminion
          ? mergeCodeminion(assistant?.codeminion, values.codeminion)
          : undefined,
      }
    }

    const { attemptFormClose, unblockTransition, blockTransition } = useUnsavedChanges({
      formId,
      getCurrentValues: prepareFormData,
      comparator: compareFormData,
    })

    const handleToolkitsChange = useCallback(
      (newToolkits: AssistantToolkit[] | ((prev: AssistantToolkit[]) => AssistantToolkit[])) => {
        setToolkits(newToolkits)
      },
      [] // stable: only wraps the setState setter, which never changes
    )

    /** Toasts a refused save and shows it inline, under the field a CodeMinion refusal names. */
    const showSaveError = (error: string, message?: string, status?: number) => {
      const text = message ?? error
      // Only a validation refusal (422) points at a field; every other refusal keeps the toast
      const isFieldRefusal = SECTION_VISIBILITY.codeminion && status === HTTP_UNPROCESSABLE
      if (isFieldRefusal && CODEMINION_ROW_ERROR_RE.test(text)) {
        setFormSubmitError(CODEMINION_ROW_ERROR)
        return
      }
      if (isFieldRefusal && CODEMINION_PUBLIC_HOSTS_ERROR_RE.test(text)) {
        setFormSubmitError(CODEMINION_PUBLIC_HOSTS_ERROR)
        return
      }
      if (isFieldRefusal && INSTRUCTIONS_ERROR_RE.test(text)) {
        // Cleared by the field's own validation on the next edit
        setError('system_prompt', { type: 'server', message: text })
        return
      }
      toaster.error(error)
      setFormSubmitError(text)
    }

    const {
      isSubmitting,
      missingIntegrationsState,
      handleSubmit: handleMissingIntegrationsSubmit,
      handleSaveWithValidation,
      handleSkipValidation,
      handleCancelValidationModal,
      openMissingIntegrations,
    } = useMissingIntegrationsModal({
      onSubmit,
      onSuccess,
      unblockTransition,
      onToolkitsUpdate: handleToolkitsChange,
      // The modal's own submit paths bypass handleFormSubmit, so surface their failures here.
      onError: (error, message, status) => {
        showSaveError(error, message, status)
        blockTransition()
      },
    })

    const handleDisabledContextToolsChange = useCallback(
      (next: string[]) => setDisabledContextTools(next),
      [] // stable: only wraps the setState setter, which never changes
    )

    const handleMcpServersChange = useCallback(
      (newMcpServers: MCPServerDetails[] | ((prev: MCPServerDetails[]) => MCPServerDetails[])) => {
        setMcpServers(newMcpServers)
      },
      []
    )

    const {
      applyFieldRecommendations,
      applyToolRecommendations,
      applyContextRecommendations,
      getRefineFieldValue,
      getRefineFieldRecommendation,
    } = useRefineAIRecommendations({
      toolkits,
      setToolkits: handleToolkitsChange,
      context: watch('context') as AssistantContext[],
      setValue,
      setAiGeneratedFieldMarkers,
    })

    const handleNameChange = (newName: string, oldName: string) => {
      if (getValues('slug') === getSlugFromName(oldName)) {
        setValue('slug', getSlugFromName(newName))
      }
    }

    const handleFormSubmit = handleSubmit(async () => {
      unblockTransition()
      setFormSubmitError(null)

      const values = prepareFormData()
      const result = await handleMissingIntegrationsSubmit(values)
      if (result?.fieldErrors?.['headroom_config.strategy']) {
        setError('headroom_config.strategy', {
          type: 'server',
          message: result.fieldErrors['headroom_config.strategy'],
        })
      }
      if (result?.error) showSaveError(result.error, result.message, result.status)
      if (result && !result.success) {
        blockTransition()
      }
    })

    const hasUserSettings = useMemo(() => {
      const isCreatedByCurrentUser = assistant?.created_by?.id === userStore.user?.userId || true

      if (!isCreatedByCurrentUser && (toolkits?.length || mcpServers.length)) return false
      if (mcpServers.some((ms) => ms.enabled && ms.settings?.setting_type === SETTING_TYPE_USER))
        return true

      if (toolkits.some((toolkit) => toolkit.settings?.setting_type === SETTING_TYPE_USER))
        return true

      return toolkits.some((toolkit) =>
        toolkit.tools?.some((tool) => tool.settings?.setting_type === SETTING_TYPE_USER)
      )
    }, [toolkits, mcpServers, assistant])

    const project = watch('project')
    const { settings: availableSettings } = useSnapshot(settingsStore)
    const agentIntegrationIds = watch('codeminion.integrations')
    const setupIntegrationIds = watch('codeminion.setup_integrations')
    resolverContext.current.outOfProject = new Set(
      SECTION_VISIBILITY.codeminion
        ? classifyIntegrationIds(
            [...(agentIntegrationIds ?? []), ...(setupIntegrationIds ?? [])],
            availableSettings,
            project,
            settingsLoaded
          ).outOfProject
        : []
    )
    // The backend ignores the stored value unless the platform flag is on, so the form must too.
    const smartToolsEnabled =
      isSmartToolSelectionAvailable && (watch('smart_tool_selection_enabled') ?? false)
    const promptVariables = watch('prompt_variables')
    const enabledBuiltinSubagents = watch('enabled_builtin_subagents') as string[]

    const builtinSubagentOptions = useMemo(() => {
      // For now backend provides a catalog but assistant configuration stores ids.
      // Show built-ins as "virtual" assistants at the top of the selector list.
      return (builtinSubagentsCatalog ?? []).map((item) => ({
        id: item.id,
        name: item.display_name,
        iconUrl: '',
        is_builtin_subagent: true,
      }))
    }, [builtinSubagentsCatalog])

    const handleCancel = useCallback(() => {
      if (onCancel) {
        attemptFormClose(onCancel)
      }
    }, [onCancel, attemptFormClose])

    const contextValue = useMemo(
      () => ({ isEditing, isChatConfig, assistant, project, goBack: handleCancel }),
      [isEditing, isChatConfig, assistant, project, handleCancel]
    )

    const addAIGeneratedFields = (fields: AssistantAIGeneratedFields) => {
      if (!SECTION_VISIBILITY.aiGeneration) return
      setValue('name', fields.name, { shouldValidate: true, shouldDirty: true })
      setValue('slug', getSlugFromName(fields.name), { shouldDirty: true })
      setValue('description', fields.description, { shouldValidate: true, shouldDirty: true })
      setValue('conversation_starters', fields.conversation_starters, { shouldDirty: true })
      setValue('system_prompt', fields.system_prompt, { shouldValidate: true, shouldDirty: true })
      if (toolkits.length === 0) handleToolkitsChange([...(fields.toolkits as AssistantToolkit[])])
      if (fields.categories && fields.categories.length > 0) {
        setValue('categories', fields.categories, { shouldValidate: true, shouldDirty: true })
      }

      setAiGeneratedFieldMarkers({
        name: true,
        description: true,
        conversation_starters: true,
        system_prompt: true,
        toolkits: !!toolkits.length,
        categories: !!(fields.categories && fields.categories.length > 0),
        context: false,
      })
    }

    const renderToolsHeaderExtra = () => (
      // role="none" removes implicit div semantics; onClick/onKeyDown only stop
      // propagation to the parent accordion item, not for user interaction.
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions
      <div
        role="none"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="flex flex-wrap items-center gap-x-8 gap-y-2 mt-2"
      >
        {isCodemieAssistant && toolPermissionsEnabled && (
          <>
            <Controller
              name="tool_call_policy"
              control={control}
              render={({ field }) => (
                <div className="flex flex-nowrap items-center gap-2 max-lg:flex-wrap">
                  <span className="text-sm text-text-tertiary shrink-0">
                    {TOOL_PERMISSIONS_LABEL}
                  </span>
                  <ToolCallPolicyDropdown
                    value={field.value as ToolCallPolicy}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                </div>
              )}
            />
            <Controller
              name="allow_override"
              control={control}
              render={({ field }) => (
                <Switch
                  label="Allow to override"
                  hint="When enabled, users can change the tool call policy for this assistant in their chat session."
                  value={!!field.value}
                  onChange={(e) => field.onChange(e.target.checked)}
                  onBlur={field.onBlur}
                  labelClassName="text-sm"
                />
              )}
            />
          </>
        )}
        <Controller
          name="hide_tool_outputs"
          control={control}
          render={({ field }) => (
            <ToolOutputVisibilitySection
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </div>
    )

    const handleRefineWithAI = () => {
      if (!SECTION_VISIBILITY.aiGeneration) return
      setShowRefinePromptPopup(true)
    }

    const handleRefineWithPrompt = (refinePrompt: string) => {
      const values = getValues()
      const context = watch('context') as AssistantContext[]

      const fields: AssistantAIRefineFields = {
        name: values.name,
        description: values.description,
        conversation_starters: values.conversation_starters?.filter(Boolean),
        system_prompt: values.system_prompt,
        toolkits: toolkits.map((tk) => ({
          toolkit: tk.toolkit,
          tools: tk.tools.map((t) => ({ name: t.name, label: t.label })),
        })),
        context,
        llm_model: values.llm_model_type,
        include_context: !!context?.length,
        include_tools: !!toolkits.length,
        categories: values.categories,
        project: values.project,
      }

      // Only add refine_prompt if it's not empty
      if (refinePrompt.trim()) {
        fields.refine_prompt = refinePrompt.trim()
      }

      setRefineFields(fields)
      setShowRefinePromptPopup(false)
      setShowRefineModal(true)
    }

    useImperativeHandle(ref, () => ({
      submit: handleFormSubmit,
      getValues: prepareFormData,
      addAIGeneratedFields,
      handleRefineWithAI,
      unblockTransition,
      showMissingIntegrations: openMissingIntegrations,
    }))

    useEffect(() => {
      if (isRequestHedgingEnabled) {
        assistantsStore
          .getHedgeableToolkits()
          .then(setHedgeableToolkits)
          .catch(() => {})
      }
      providersStore
        .indexProviders()
        .then(setProviders)
        .catch(() => {})
    }, [isRequestHedgingEnabled])

    useEffect(() => {
      if (!isRequestHedgingEnabled || !project) return
      assistantsStore
        .getAssistantContext(project)
        .then((ctx) =>
          setProviderDatasources(ctx.filter((c) => c.context_type === ContextType.PROVIDER))
        )
        .catch(() => {})
    }, [isRequestHedgingEnabled, project])

    useEffect(() => {
      if (hasUserSettings) {
        setValue('shared', false, { shouldDirty: false })
      }
    }, [hasUserSettings, setValue])

    useEffect(() => {
      if (!promptVariables?.length) return
      const systemPrompt = getValues('system_prompt')
      if (!systemPrompt) return
      trigger('system_prompt')
    }, [promptVariables, trigger, getValues])

    const gitConfigurationHint = getGitConfigurationHint(
      toolkits,
      watch('context') as AssistantContext[] | undefined
    )

    return (
      <AssistantFormContext.Provider value={contextValue}>
        <form
          onSubmit={handleFormSubmit}
          className={cn(
            'relative flex flex-col gap-y-6 p-6 pb-10 w-full',
            isChatConfig ? 'pl-4 pr-2 pt-0 max-w-full' : 'max-lg:px-0'
          )}
        >
          {formSubmitError && <p className="text-xs text-red-500">{formSubmitError}</p>}

          {isChatConfig && (
            <div className="sticky top-0 bg-surface-base-sidebar z-30 pb-2 pt-4 flex justify-between items-center w-full -mb-6">
              <h2 className="font-semibold text-sm">Configure & Test</h2>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={handleCancel}>
                  Cancel
                </Button>
                {SECTION_VISIBILITY.aiGeneration && (
                  <Button variant="magical" onClick={handleRefineWithAI}>
                    Refine
                  </Button>
                )}
                <Button onClick={handleFormSubmit}>Save</Button>
              </div>
            </div>
          )}

          <AssistantSetupSection
            control={control}
            errors={errors}
            setValue={setValue}
            trigger={trigger}
            getValues={getValues}
            hasUserSettings={hasUserSettings}
            aiGeneratedFieldMarkers={aiGeneratedFieldMarkers}
            setAiGeneratedFieldMarkers={setAiGeneratedFieldMarkers}
            promptVariables={promptVariables}
            onNameChange={handleNameChange}
            isCompactView={isChatConfig || isMobileLayout}
            visibility={SECTION_VISIBILITY}
          />

          {SECTION_VISIBILITY.codeminion && (
            <>
              <CodeMinionSection
                control={control}
                project={project}
                assistantId={isEditing ? assistant?.id : undefined}
                onSettingsLoaded={() => setSettingsLoaded(true)}
                // The popup opens for the type of the row it was asked from
                onAddIntegration={(type) => showNewIntegrationPopup(project, type)}
                modelField={
                  <ModelSelectorField
                    control={control}
                    getValues={getValues}
                    setValue={setValue}
                    onModelSwitch={clearModelParams}
                  />
                }
                instructionsField={
                  <SystemInstructionsField
                    control={control}
                    setValue={setValue}
                    promptVariables={promptVariables}
                    // A CodeMinion may run without instructions
                    required={false}
                    showAIGeneration={SECTION_VISIBILITY.aiGeneration}
                    aiGeneratedFieldMarkers={aiGeneratedFieldMarkers}
                    setAiGeneratedFieldMarkers={setAiGeneratedFieldMarkers}
                  />
                }
              />
              {codeminionListErrors.map((message) => (
                <p key={message} role="alert" className="text-xs text-text-error">
                  {message}
                </p>
              ))}
            </>
          )}

          {SECTION_VISIBILITY.interactiveFeatures && (
            <InteractiveFeaturesAccordion control={control} />
          )}

          {SECTION_VISIBILITY.context && (
            <div data-onboarding="assistant-context-datasources-accordion">
              <Accordion
                title={isDataSourcesSurfaceEnabled ? 'Context & Data Sources' : 'Context'}
                description={
                  isDataSourcesSurfaceEnabled
                    ? 'Connect your assistant to relevant data, documents, or supporting agents.'
                    : 'Connect your assistant to supporting agents.'
                }
                defaultOpen={false}
                forceOpen={!!errors.headroom_config}
              >
                <div className="px-4 pb-4 flex flex-col gap-6">
                  <div data-onboarding="assistant-datasource-context-field">
                    <Controller
                      name="context"
                      control={control}
                      render={({ field }) => (
                        <ContextSelector
                          {...field}
                          isAIGenerated={aiGeneratedFieldMarkers.context}
                          enlargedLabel
                          display="chip"
                        />
                      )}
                    />
                  </div>
                  <div data-onboarding="assistant-sub-assistants-field">
                    <div className="flex flex-col gap-4">
                      <Controller
                        name="nestedAssistants"
                        control={control}
                        render={({ field }) => (
                          <AssistantSelector
                            {...field}
                            project={project}
                            scope={ASSISTANT_INDEX_SCOPES.PROJECT_WITH_MARKETPLACE}
                            enlargedLabel
                            extraOptionsTop={builtinSubagentOptions}
                            onChange={(next) => {
                              // Split selection into:
                              // - regular assistants (nestedAssistants)
                              // - built-in subagents (enabled_builtin_subagents)
                              // Important: builtinSubagentOptions may still be loading; in that case,
                              // preserve the "old approach" by also treating currently enabled ids
                              // (and any option flagged as built-in) as built-ins.
                              const builtinIds = new Set([
                                ...builtinSubagentOptions.map((o) => o.id),
                                ...(enabledBuiltinSubagents ?? []),
                              ])
                              const isBuiltin = (o: any) =>
                                !!o?.is_builtin_subagent || builtinIds.has(o.id)

                              const selectedBuiltinIds = next.filter(isBuiltin).map((o) => o.id)
                              const selectedAssistants = next.filter((o) => !isBuiltin(o))

                              field.onChange(selectedAssistants)
                              setValue('enabled_builtin_subagents', selectedBuiltinIds, {
                                shouldDirty: true,
                                shouldValidate: true,
                              })
                            }}
                            value={[
                              ...(field.value ?? []),
                              ...(enabledBuiltinSubagents ?? []).map((id) => {
                                const found = builtinSubagentOptions.find((o) => o.id === id)
                                return (
                                  found ?? {
                                    id,
                                    name: id,
                                    iconUrl: '',
                                    is_builtin_subagent: true,
                                  }
                                )
                              }),
                            ]}
                          />
                        )}
                      />
                    </div>
                  </div>
                  {isHeadroomEnabled && (
                    <div className="flex flex-col gap-4">
                      <div className="text-sm leading-6 text-text-primary">
                        Context compression (Headroom)
                      </div>
                      <Controller
                        name="headroom_config"
                        control={control}
                        render={({ field }) => (
                          <HeadroomConfigField
                            value={field.value as HeadroomConfigType | null | undefined}
                            onChange={(next) => {
                              clearErrors('headroom_config')
                              field.onChange(next)
                            }}
                            error={(errors.headroom_config as any)?.strategy?.message}
                          />
                        )}
                      />
                    </div>
                  )}
                  <GuardrailAssignmentPanel
                    project={project}
                    entityType={GuardrailEntity.ASSISTANT}
                    isEmbedded={isChatConfig}
                    control={control}
                    formState={formState}
                    trigger={trigger}
                    getValues={getValues}
                  />
                </div>
              </Accordion>
            </div>
          )}

          {SECTION_VISIBILITY.imageGeneration && (
            <div data-onboarding="assistant-image-generation-accordion">
              <Accordion
                title="Image generation"
                description="Enable optional image generation for this assistant."
                defaultOpen={false}
              >
                <div className="px-4 pb-4 flex flex-col gap-6">
                  <Controller
                    name="enable_image_generation"
                    control={control}
                    render={({ field }) => (
                      <Switch
                        label="Enable image generation"
                        labelClassName="font-ui-mono text-sm leading-6"
                        value={!!field.value}
                        onChange={(e) => {
                          const isEnabled = e.target.checked
                          setValue('enable_image_generation', isEnabled, { shouldDirty: false })
                          if (!isEnabled) {
                            setValue('image_generation_model', '', { shouldDirty: false })
                          }
                        }}
                      />
                    )}
                  />

                  <Controller
                    name="enable_image_generation"
                    control={control}
                    render={({ field: enableField }) =>
                      enableField.value ? (
                        <Controller
                          name="image_generation_model"
                          control={control}
                          render={({ field }) => (
                            <LLMSelector
                              label="Image generation model:"
                              placeholder="Use system default"
                              className="w-full"
                              value={field.value ?? ''}
                              modelType="imageGeneration"
                              allowEmpty
                              onChange={(value) =>
                                setValue('image_generation_model', value, {
                                  shouldDirty: false,
                                })
                              }
                            />
                          )}
                        />
                      ) : (
                        <></>
                      )
                    }
                  />
                </div>
              </Accordion>
            </div>
          )}

          {SECTION_VISIBILITY.fileAttachments && (
            <div data-onboarding="assistant-file-attachments-accordion">
              <Accordion
                title="File attachments"
                description="Allow users to attach files in chat with this assistant."
                defaultOpen={false}
              >
                <div className="px-4 pb-4 flex flex-col gap-6">
                  <Controller
                    name="file_attachment_enabled"
                    control={control}
                    render={({ field }) => (
                      <Switch
                        label="Enable file attachments"
                        labelClassName="font-ui-mono text-sm leading-6"
                        value={field.value !== false}
                        onChange={(e) => {
                          setValue('file_attachment_enabled', e.target.checked, {
                            shouldDirty: false,
                          })
                        }}
                      />
                    )}
                  />
                </div>
              </Accordion>
            </div>
          )}

          {SECTION_VISIBILITY.skills && isSkillsEnabled && (
            <div data-onboarding="assistant-skills-accordion">
              <Accordion
                title="Skills"
                description="Add specialized knowledge and expertise to your assistant."
                defaultOpen={false}
              >
                <div className="px-4 pb-4 flex flex-col gap-6">
                  <Controller
                    name="skill_ids"
                    control={control}
                    render={({ field, fieldState }) => (
                      <SkillSelector
                        {...field}
                        project={project}
                        knownSkills={assistant?.skills}
                        error={fieldState.error?.message}
                      />
                    )}
                  />
                </div>
              </Accordion>
            </div>
          )}

          {isSmartToolSelectionAvailable && (
            <Controller
              name="smart_tool_selection_enabled"
              control={control}
              render={({ field }) => (
                <div className="flex flex-col gap-2">
                  <Switch
                    label="Enable Smart Tools selection"
                    value={field.value ?? false}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                  <InfoBox>
                    When enabled, the assistant narrows to the tools it finds relevant for each
                    request, from the available tools and skills. Core and Git tool picks made here
                    are not used to choose tools. MCP tool picks still apply: only the tools you
                    pick from an MCP server can run, and your credentials are never used for the
                    others. If no relevant tools are found, the configured tools are used. If too
                    many tools are available, some may be left out of a request, and you are told.
                  </InfoBox>
                </div>
              )}
            />
          )}

          {SECTION_VISIBILITY.tools && (
            <ToolsConfiguration
              toolkits={toolkits}
              smartToolsEnabled={smartToolsEnabled}
              mcpServers={mcpServers}
              onToolkitsChange={handleToolkitsChange}
              onMcpServersChange={handleMcpServersChange}
              showNewIntegrationPopup={showNewIntegrationPopup}
              isAIGenerated={aiGeneratedFieldMarkers.toolkits}
              renderTitleExtra={renderToolsHeaderExtra}
              renderHint={
                gitConfigurationHint
                  ? () => <GitDatasourceHint reason={gitConfigurationHint} />
                  : undefined
              }
              context={watch('context') as AssistantContext[]}
              disabledContextTools={disabledContextTools}
              onDisabledContextToolsChange={handleDisabledContextToolsChange}
            />
          )}

          {SECTION_VISIBILITY.hedging && isRequestHedgingEnabled && (
            <div>
              <Accordion
                title="Request Hedging"
                description="Race a fast-path tool in parallel with the agent pipeline for accelerated responses."
                defaultOpen={false}
              >
                <div className="px-4 pb-4 flex flex-col gap-4">
                  <Controller
                    name="hedging_config"
                    control={control}
                    render={({ field }) => (
                      <HedgingConfigField
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        hedgeableToolkits={hedgeableToolkits}
                        providers={providers}
                        providerDatasources={providerDatasources}
                        toolError={(errors.hedging_config as any)?.tool?.name?.message}
                        timeoutError={(errors.hedging_config as any)?.timeout_ms?.message}
                      />
                    )}
                  />
                </div>
              </Accordion>
            </div>
          )}
        </form>

        <RefineWithAIPromptPopup
          isVisible={showRefinePromptPopup}
          onHide={() => setShowRefinePromptPopup(false)}
          onRefine={handleRefineWithPrompt}
        />

        <RefineAssistantModal
          visible={showRefineModal}
          onHide={() => setShowRefineModal(false)}
          refineFields={refineFields}
          onApplyFieldSuggestions={applyFieldRecommendations}
          onApplyToolSuggestions={applyToolRecommendations}
          onApplyContextSuggestions={applyContextRecommendations}
          getRefineFieldValue={getRefineFieldValue}
          getRefineFieldRecommendation={getRefineFieldRecommendation}
        />

        <MissingIntegrationsModal
          state={missingIntegrationsState}
          project={project}
          onCancel={handleCancelValidationModal}
          onSaveWithValidation={handleSaveWithValidation}
          onSkipValidation={handleSkipValidation}
          onConfigureIntegration={showNewIntegrationPopup}
          isSubmitting={isSubmitting}
        />
      </AssistantFormContext.Provider>
    )
  }
)

export default AssistantForm
