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
import isEqual from 'lodash/isEqual'
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useMemo,
  type Ref,
} from 'react'
import { useForm, useWatch } from 'react-hook-form'
import * as Yup from 'yup'

import ExpandableTextarea from '@/components/form/ExpandableTextarea/ExpandableTextarea'
import Input from '@/components/form/Input'
import Select from '@/components/form/Select'
import Switch from '@/components/form/Switch'
import TooltipButton from '@/components/TooltipButton'
import {
  useWorkflowContractRuntimeChecksEnabled,
  useWorkflowContractsEnabled,
} from '@/hooks/useFeatureFlags'
import { NodeTypes } from '@/types/workflowEditor'
import { CommonStateConfiguration, RetryPolicy } from '@/types/workflowEditor/configuration'
import {
  DEFAULT_RETRY_MAX_ATTEMPTS,
  START_NODE_ID,
  END_NODE_ID,
} from '@/utils/workflowEditor/constants'
import { VALIDATION_MODES, ValidationMode } from '@/utils/workflowEditor/helpers/contractProtocol'

import ConfigAccordion from './components/ConfigAccordion'
import ContractFields from './components/ContractFields'
import FieldController from './components/FieldController'
import { hasRuntimeContractCheck, SKIP_WHEN_CONTRACTS_OFF } from './utils/contractModes'
import { normalizeRetryPolicy } from './utils/formUtils'
import { useWorkflowContext } from '../hooks/useWorkflowContext'
import { registerFields } from '../utils/visualEditorFieldRegistry'

const RESET_KEYS_HINT = `Comma-separated list of specific keys to remove from the context store during state transition.

When specified, only the listed keys will be removed from the context store, while all other keys remain preserved. This provides granular control over context cleanup without clearing the entire store.

Keys that don't exist in the context store are silently ignored. If a reset key is also present in the current state's output, it will be re-added with the new value.

Example:
    user_data,analysis_result

    # Only removes 'user_data' and 'analysis_result', keeps all other keys`

export interface ResetKeysInputProps {
  field: {
    value: string[] | undefined
    onChange: (...event: any[]) => void
    onBlur: () => void
    name: string
    ref: Ref<HTMLInputElement>
  }
  fieldState: { error?: { message?: string } }
}

export function ResetKeysInput({ field, fieldState }: Readonly<ResetKeysInputProps>) {
  const [raw, setRaw] = useState<string>(() =>
    Array.isArray(field.value) ? field.value.join(', ') : ''
  )
  const isFocused = useRef(false)

  const fieldValueKey = Array.isArray(field.value) ? field.value.join('\0') : ''
  useEffect(() => {
    if (!isFocused.current) {
      setRaw(Array.isArray(field.value) ? field.value.join(', ') : '')
    }
  }, [fieldValueKey])

  return (
    <Input
      label="Reset Context Keys"
      placeholder="e.g.: user_data,analysis_result"
      error={fieldState.error?.message}
      hint={RESET_KEYS_HINT}
      value={raw}
      onChange={(e) => setRaw(e.target.value)}
      onFocus={() => {
        isFocused.current = true
      }}
      onBlur={() => {
        isFocused.current = false
        const keys = raw
          .split(',')
          .map((k) => k.trim())
          .filter((k) => k.length > 0)
        field.onChange(keys.length > 0 ? keys : [])
        field.onBlur()
      }}
      name={field.name}
      ref={field.ref}
    />
  )
}

const CONTEXT_STORE_KEEP_CURRENT = 'keep_current'

registerFields(
  [
    'id',
    'task',
    'output_schema',
    'interrupt_before',
    'finish_iteration',
    'resolve_dynamic_values_in_prompt',
    'result_as_human_message',
    /^retry_policy\./,
  ],
  [NodeTypes.ASSISTANT, NodeTypes.CUSTOM, NodeTypes.TOOL, NodeTypes.TRANSFORM]
)

/**
 * Contract controls (ContractFields). No error-type restriction on purpose: an entry with no error types
 * matches every error type, contract_validation included, and restricting `output_schema` would make the
 * shared exact-path entry contract-only (see mergeTypes).
 */
registerFields(
  ['input_schema', 'save_validation', 'runtime_validation', 'output_schema'],
  [
    NodeTypes.ASSISTANT,
    NodeTypes.TOOL,
    NodeTypes.CUSTOM,
    NodeTypes.SUB_WORKFLOW,
    NodeTypes.TRANSFORM,
  ]
)

/** Normalize clear_context_store value to valid option */
const normalizeClearContextStore = (val: any): boolean | 'keep_current' =>
  val === CONTEXT_STORE_KEEP_CURRENT ? CONTEXT_STORE_KEEP_CURRENT : val === true || val === 'true'

export interface CommonNodeFieldValues {
  id: string
  task?: string
  input_schema?: string
  output_schema?: string
  /** Empty string means "use the workflow default"; the key is then omitted on save. */
  save_validation?: ValidationMode | ''
  /** Same as `save_validation`, for runtime checks. */
  runtime_validation?: ValidationMode | ''
  interrupt_before?: boolean
  finish_iteration?: boolean
  resolve_dynamic_values_in_prompt?: boolean
  result_as_human_message?: boolean
  /** A cleared field holds null (RHF re-reads the mount default for undefined). */
  retry_policy?: { [K in keyof RetryPolicy]?: RetryPolicy[K] | null }
  next?: {
    output_key?: string
    append_to_context?: boolean
    include_in_llm_history?: boolean
    override_task?: boolean
    store_in_context?: boolean
    clear_prior_messages?: boolean
    clear_context_store?: boolean | 'keep_current'
    reset_keys_in_context_store?: string[]
  }
}

interface CommonNodeFieldsProps {
  state: CommonStateConfiguration
  idDisabled?: boolean
  showAllFields?: boolean
  showTask?: boolean
  /**
   * Renders the contract section: `full` is input contract, output contract and mode; `input`
   * drops the output contract (transform).
   */
  contractFields?: 'full' | 'input'
  /** Applied workflow retry max attempts; display-only placeholder for the node Attempts field. */
  workflowMaxAttempts?: number | null
}

const getDefaultValues = (state: CommonStateConfiguration): CommonNodeFieldValues => {
  return {
    id: state?.id || '',
    task: state?.task || '',
    input_schema: state?.input_schema || '',
    output_schema: state?.output_schema || '',
    save_validation: state?.save_validation || '',
    runtime_validation: state?.runtime_validation || '',
    interrupt_before: state?.interrupt_before || false,
    finish_iteration: state?.finish_iteration || false,
    resolve_dynamic_values_in_prompt: state?.resolve_dynamic_values_in_prompt || false,
    result_as_human_message: state?.result_as_human_message || false,
    retry_policy: state?.retry_policy || undefined,
    next: {
      output_key: state?.next?.output_key || '',
      append_to_context: state?.next?.append_to_context || false,
      // These fields default to true in UI when undefined (undefined means true in backend)
      include_in_llm_history:
        state?.next?.include_in_llm_history === undefined
          ? true
          : state.next.include_in_llm_history,
      store_in_context:
        state?.next?.store_in_context === undefined ? true : state.next.store_in_context,
      // These fields default to false
      override_task: state?.next?.override_task || false,
      clear_prior_messages: state?.next?.clear_prior_messages || false,
      clear_context_store: normalizeClearContextStore(state?.next?.clear_context_store) || false,
      reset_keys_in_context_store: state?.next?.reset_keys_in_context_store || [],
    },
  }
}

export interface CommonStateFieldsRef {
  getValues: () => CommonNodeFieldValues
  validate: () => Promise<boolean>
  isDirty: () => boolean
  reset: () => void
}

const validationSchema = Yup.object().shape({
  id: Yup.string()
    .required('State ID is required')
    .matches(
      /^[a-zA-Z0-9_-]+$/,
      'State ID can only contain letters, numbers, hyphens, and underscores'
    )
    .test('forbidden-state-ids', 'This value is not allowed', (value) => {
      if (!value) return true
      const forbidden = [START_NODE_ID, END_NODE_ID]
      return !forbidden.includes(value.toLowerCase())
    }),
  task: Yup.string().optional(),
  input_schema: Yup.string().optional().when('$contractsEnabled', SKIP_WHEN_CONTRACTS_OFF),
  output_schema: Yup.string().optional(),
  save_validation: Yup.string()
    .oneOf(['', ...VALIDATION_MODES])
    .optional()
    .when('$contractsEnabled', SKIP_WHEN_CONTRACTS_OFF),
  // Checked only where its control is shown: runtime checks on and the node has a runtime check.
  runtime_validation: Yup.string()
    .oneOf(['', ...VALIDATION_MODES])
    .optional()
    .when(
      ['$runtimeChecksEnabled', 'input_schema', 'output_schema'],
      ([runtimeChecksEnabled, inputSchema, outputSchema], rule) =>
        runtimeChecksEnabled && hasRuntimeContractCheck(inputSchema, outputSchema)
          ? rule
          : Yup.mixed().optional()
    ),
  interrupt_before: Yup.boolean().optional(),
  finish_iteration: Yup.boolean().optional(),
  resolve_dynamic_values_in_prompt: Yup.boolean().optional(),
  result_as_human_message: Yup.boolean().optional(),
  retry_policy: Yup.object()
    .shape({
      initial_interval: Yup.number().min(0, 'Must be >= 0').nullable().optional(),
      backoff_factor: Yup.number().min(1, 'Must be >= 1').nullable().optional(),
      max_interval: Yup.number().min(0, 'Must be >= 0').nullable().optional(),
      max_attempts: Yup.number().min(1, 'Must be >= 1').nullable().optional(),
    })
    .optional(),
  next: Yup.object()
    .shape({
      output_key: Yup.string().optional(),
      append_to_context: Yup.boolean().optional(),
      include_in_llm_history: Yup.boolean().optional(),
      override_task: Yup.boolean().optional(),
      store_in_context: Yup.boolean().optional(),
      clear_prior_messages: Yup.boolean().optional(),
      clear_context_store: Yup.mixed().oneOf([true, false, 'keep_current']).optional(),
      reset_keys_in_context_store: Yup.array().of(Yup.string()).optional(),
    })
    .optional(),
})

const CommonStateFields = forwardRef<CommonStateFieldsRef, CommonNodeFieldsProps>(
  (
    {
      state,
      idDisabled = false,
      showAllFields = true,
      showTask = true,
      contractFields,
      workflowMaxAttempts,
    },
    ref
  ) => {
    const { setActiveIssue, activeIssue } = useWorkflowContext()
    const [contractsEnabled] = useWorkflowContractsEnabled()
    const [runtimeChecksEnabled] = useWorkflowContractRuntimeChecksEnabled()
    const {
      control,
      getValues,
      trigger,
      formState: { isDirty: formIsDirty, dirtyFields },
      reset,
      resetField,
    } = useForm<CommonNodeFieldValues>({
      resolver: yupResolver(validationSchema) as any,
      mode: 'onChange',
      defaultValues: getDefaultValues(state),
      context: { contractsEnabled, runtimeChecksEnabled },
    })

    // Set-then-clear on an empty retry field leaves a null where the default was undefined, which
    // RHF reports as dirty; compare the normalized block instead.
    const retryDefaultsRef = useRef(normalizeRetryPolicy(state?.retry_policy))
    useEffect(() => {
      const next = normalizeRetryPolicy(state?.retry_policy)
      if (isEqual(retryDefaultsRef.current, next)) return
      retryDefaultsRef.current = next
      resetField('retry_policy', { defaultValue: getDefaultValues(state).retry_policy })
    }, [state?.retry_policy])

    const retryValues = useWatch({ control, name: 'retry_policy' })
    const retryChanged = !isEqual(retryDefaultsRef.current, normalizeRetryPolicy(retryValues))
    const otherFieldsDirty = Object.keys(dirtyFields).some((key) => key !== 'retry_policy')
    const isDirty = formIsDirty && (otherFieldsDirty || retryChanged)

    // On transform `output_schema` here is the state-level one, which the runtime check reads too.
    const [inputSchema, outputSchema] = useWatch({
      control,
      name: ['input_schema', 'output_schema'],
    })
    const showRuntime = runtimeChecksEnabled && hasRuntimeContractCheck(inputSchema, outputSchema)
    const [transitionExpanded, setTransitionExpanded] = useState(false)
    const [retryExpanded, setRetryExpanded] = useState(false)

    const activeIssueAccordion = useMemo(() => {
      if (!activeIssue?.path) return null

      const { path } = activeIssue
      if (path.startsWith('next.')) return 'transition'
      if (path.startsWith('retry_policy.')) return 'retry'
      return 'state'
    }, [activeIssue?.path])

    useEffect(() => {
      if (activeIssueAccordion === 'transition' && !transitionExpanded) {
        setTransitionExpanded(true)
      } else if (activeIssueAccordion === 'retry' && !retryExpanded) {
        setRetryExpanded(true)
      }
    }, [activeIssueAccordion, transitionExpanded, retryExpanded])

    useImperativeHandle(
      ref,
      () => ({
        getValues,
        validate: async () => {
          return trigger()
        },
        isDirty: () => isDirty,
        reset: () => {
          retryDefaultsRef.current = normalizeRetryPolicy(getValues('retry_policy'))
          reset(getValues())
        },
      }),
      [getValues, trigger, isDirty, reset]
    )

    useEffect(() => {
      return () => setActiveIssue(null)
    }, [])

    return (
      <>
        <ConfigAccordion title="State Settings" defaultExpanded={true}>
          <div className="flex flex-col gap-4">
            <FieldController
              name="id"
              control={control}
              render={({ field, fieldState }) => (
                <Input
                  {...field}
                  label="State ID"
                  placeholder="e.g., analyze_code"
                  error={fieldState.error?.message}
                  disabled={idDisabled}
                  required
                />
              )}
            />

            {showAllFields && (
              <>
                {showTask && (
                  <FieldController
                    name="task"
                    control={control}
                    render={({ field, fieldState }) => (
                      <ExpandableTextarea
                        {...field}
                        label="Task"
                        placeholder="Describe the task for this node"
                        rows={4}
                        error={fieldState.error?.message}
                        warning={fieldState.warning}
                      />
                    )}
                  />
                )}

                <FieldController
                  name="interrupt_before"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Interrupt Before"
                      value={field.value}
                      hint="Pause workflow execution before specified nodes to allow manual review or intervention."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="finish_iteration"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Finish Iteration"
                      value={field.value}
                      hint="Complete the current workflow iteration fully before stopping, ensuring the workflow reaches a logical completion point."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="resolve_dynamic_values_in_prompt"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Resolve Dynamic Values in Prompt"
                      value={field.value}
                      hint="Automatically resolve variables, placeholders, and dynamic expressions (e.g., {{variable_name}}) in prompts before sending to the LLM."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="result_as_human_message"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Result as Human Message"
                      value={field.value}
                      hint="Format workflow results as human messages in the conversation history instead of system messages."
                      error={fieldState.error?.message}
                    />
                  )}
                />
              </>
            )}
          </div>
        </ConfigAccordion>

        {contractFields && (contractsEnabled || showRuntime || contractFields === 'full') && (
          <ConfigAccordion title="Contracts" defaultExpanded={true}>
            <ContractFields
              control={control}
              showOutput={contractFields === 'full'}
              showLinking={contractsEnabled}
              showRuntime={showRuntime}
            />
          </ConfigAccordion>
        )}

        {showAllFields && (
          <>
            <ConfigAccordion
              title="Transition Settings"
              defaultExpanded={false}
              expanded={transitionExpanded}
              onExpandedChange={setTransitionExpanded}
            >
              <div className="flex flex-col gap-4">
                <FieldController
                  name="next.output_key"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      label="Output Key"
                      placeholder="e.g.: analysis_result"
                      error={fieldState.error?.message}
                      hint="Key to store the output of this state in the workflow context"
                    />
                  )}
                />

                <FieldController
                  name="next.append_to_context"
                  control={control}
                  render={({ field }) => (
                    <Switch
                      {...field}
                      label="Append to Context"
                      value={field.value}
                      hint="When enabled, the output of this state is accumulated into an array in the context store on each iteration, instead of overwriting the previous value."
                    />
                  )}
                />

                <FieldController
                  name="next.include_in_llm_history"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Keep History"
                      value={field.value}
                      hint="If true, the state outcome from context store will be included in the message history sent to the LLM.

                            When false, the outcome is stored in context but not sent to LLM."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="next.override_task"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Override Task"
                      value={field.value}
                      hint="Override the task definition for the next state"
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="next.store_in_context"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Store in Context"
                      value={field.value}
                      hint="If true, the state outcome will be stored in the context store.

                            When false, the state outcome will not be added to context_store, but may still be added to message history if Keep History is true."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="next.clear_prior_messages"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Switch
                      {...field}
                      label="Clear Prior Messages"
                      value={field.value}
                      hint="If true, all prior messages in the message history will be excluded from the message history sent to the LLM starting from this state.

                            This effectively creates a 'fresh start' for LLM context while preserving the full context_store for dynamic expression resolution."
                      error={fieldState.error?.message}
                    />
                  )}
                />

                <FieldController
                  name="next.clear_context_store"
                  control={control}
                  render={({ field, fieldState }) => {
                    const displayValue = String(normalizeClearContextStore(field.value))

                    return (
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor="clear_context_store_select"
                            className="text-xs font-medium text-text-quaternary"
                          >
                            Clear Context Store
                          </label>
                          <TooltipButton
                            content="Controls context store clearing behavior after this state executes.

                              Supported values:
                              - No: Don't clear context store, merge new values with existing context
                              - Yes: Clear entire context store (all keys removed, including new values from this state)
                              - keep_current: Keep only new values from this state, discard all previous context
                            "
                          />
                        </div>
                        <Select
                          id="clear_context_store_select"
                          value={displayValue}
                          inputRef={field.ref}
                          error={fieldState.error?.message}
                          onChange={(e) => {
                            const { value } = e
                            const computedValue =
                              value === CONTEXT_STORE_KEEP_CURRENT
                                ? CONTEXT_STORE_KEEP_CURRENT
                                : value === 'true'
                            field.onChange(computedValue)
                          }}
                          options={[
                            { label: 'No', value: 'false' },
                            { label: 'Yes', value: 'true' },
                            { label: 'Keep Current', value: CONTEXT_STORE_KEEP_CURRENT },
                          ]}
                        />
                      </div>
                    )
                  }}
                />

                <FieldController
                  name="next.reset_keys_in_context_store"
                  control={control}
                  render={({ field, fieldState }) => (
                    <ResetKeysInput field={field} fieldState={fieldState} />
                  )}
                />
              </div>
            </ConfigAccordion>

            <ConfigAccordion
              title="Retry Policy"
              defaultExpanded={false}
              expanded={retryExpanded}
              onExpandedChange={setRetryExpanded}
            >
              <div className="flex flex-col gap-3">
                <FieldController
                  name="retry_policy.initial_interval"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      placeholder="1"
                      type="number"
                      label="Initial (s)"
                      orientation="horizontal"
                      error={fieldState.error?.message}
                      onChange={(e) =>
                        field.onChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="flex-1"
                    />
                  )}
                />

                <FieldController
                  name="retry_policy.backoff_factor"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      placeholder="2"
                      type="number"
                      label="Backoff"
                      orientation="horizontal"
                      error={fieldState.error?.message}
                      onChange={(e) =>
                        field.onChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="flex-1"
                    />
                  )}
                />

                <FieldController
                  name="retry_policy.max_interval"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      placeholder="60"
                      type="number"
                      label="Max (s)"
                      orientation="horizontal"
                      error={fieldState.error?.message}
                      onChange={(e) =>
                        field.onChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="flex-1"
                    />
                  )}
                />

                <FieldController
                  name="retry_policy.max_attempts"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Input
                      {...field}
                      placeholder={String(
                        typeof workflowMaxAttempts === 'number' &&
                          Number.isInteger(workflowMaxAttempts) &&
                          workflowMaxAttempts > 0
                          ? workflowMaxAttempts
                          : DEFAULT_RETRY_MAX_ATTEMPTS
                      )}
                      hint={`Total number of attempts, including the first execution (not the number of retries). 1 means run once with no retries. Leave empty to inherit the workflow retry policy, or the server default (${DEFAULT_RETRY_MAX_ATTEMPTS}) if none is set.`}
                      type="number"
                      label="Attempts"
                      orientation="horizontal"
                      error={fieldState.error?.message}
                      onChange={(e) =>
                        field.onChange(e.target.value ? Number(e.target.value) : null)
                      }
                      className="flex-1"
                    />
                  )}
                />
              </div>
            </ConfigAccordion>
          </>
        )}
      </>
    )
  }
)

export default CommonStateFields
