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

import { MultiSelect as PrimeMultiSelect } from 'primereact/multiselect'
import {
  FC,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Link } from 'react-router'
import { useSnapshot } from 'valtio'

import MultiSelect from '@/components/form/MultiSelect'
import InfoWarning from '@/components/InfoWarning'
import ModelMetaLine from '@/components/ModelMetaLine'
import { PREMIUM_MODEL_TOOLTIP } from '@/components/PremiumModelBadge'
import TooltipButton from '@/components/TooltipButton'
import { InfoWarningType } from '@/constants'
import { useIsTruncated } from '@/hooks/useIsTruncated'
import { useProjectLLMModels } from '@/hooks/useProjectLLMModels'
import { HELP_MODELS_ROUTE } from '@/pages/help/ModelsCatalog'
import { appInfoStore } from '@/store/appInfo'
import { ModelOption, ModelStatus } from '@/types/entity/configuration'
import { composeRowTooltip } from '@/utils/tooltipContent'

import { AssistantFormContext } from '../AssistantFormContext'

// Premium reads on a second line under the model name instead of a badge beside
// it, so the name keeps the row's full width. The row is the single tooltip
// anchor of its subtree, and its one content string says whatever the row cannot
// show: the full name while this narrow field truncates it, the rate sentence
// when the model is premium, both when both — the same composition the chat
// selector's rows use, so hovering a row behaves the same in either dropdown.
// Router gets the identical meta-line treatment, in blue rather than Premium's
// amber, joined on the same line when a router also happens to be premium.
const LlmOptionRow: FC<{
  label: string
  isPremium: boolean
  isRouter?: boolean
  status?: ModelStatus
}> = ({ label, isPremium, isRouter = false, status }) => {
  const labelRef = useRef<HTMLSpanElement>(null)
  const isTruncated = useIsTruncated(labelRef)
  const content = composeRowTooltip([isTruncated && label, isPremium && PREMIUM_MODEL_TOOLTIP])

  return (
    <span
      data-testid="llm-option-row"
      className="flex w-full min-w-0 flex-col text-left"
      {...(content ? { 'data-tooltip-id': 'react-tooltip', 'data-tooltip-content': content } : {})}
    >
      <span ref={labelRef} className="min-w-0 truncate">
        {label}
      </span>
      <ModelMetaLine
        isRouter={isRouter}
        isPremium={isPremium}
        isDeprecated={status === 'deprecated'}
        isRetired={status === 'retired'}
        testId="llm-option-meta"
      />
    </span>
  )
}

interface SelectableModel {
  value: string
  deploymentName?: string
  label: string
  isDefault: boolean
  isPremium?: boolean
  isRouter?: boolean
  status?: ModelStatus
}

interface LLMSelectorProps {
  label?: string
  placeholder?: string
  className?: string
  value?: string
  hint?: string
  error?: string
  defaultOptionLabelPrefix?: string
  allowEmpty?: boolean
  modelType?: 'llm' | 'imageGeneration'
  /**
   * Project whose model settings narrow the LLM list. Defaults to the enclosing assistant
   * form's project; without either the full platform list is shown. `null` means no project, so
   * the form's project is not used either. `projectId` is accepted as an alias so existing
   * callers keep working.
   */
  project?: string | null
  projectId?: string | null
  filteredModels?: ModelOption[]
  preserveUnavailableSelection?: boolean
  onDropdownOpen?: () => void
  onChange: (value: string) => void
}

const LLMSelector = forwardRef<
  { focus: () => void; scrollIntoView: (options: ScrollIntoViewOptions) => void },
  LLMSelectorProps
>(
  (
    {
      label,
      placeholder,
      className,
      value,
      onChange,
      allowEmpty,
      defaultOptionLabelPrefix = 'Default',
      modelType = 'llm',
      hint,
      error,
      project,
      projectId,
      filteredModels,
      preserveUnavailableSelection = false,
      onDropdownOpen,
    },
    ref
  ) => {
    const { imageGenerationModels, getImageGenerationModels } = useSnapshot(appInfoStore)
    const { project: formProject } = useContext(AssistantFormContext)
    const isProjectOmitted = project === undefined && projectId === undefined
    const requestedProject = isProjectOmitted ? formProject || null : project ?? projectId ?? null
    const scopedProject = modelType === 'llm' ? requestedProject : null
    // Project-scoped when a project is known; routers arrive flagged `isRouter` in the same list.
    const llmModels = useProjectLLMModels(scopedProject)
    const [invalidModel, setInvalidModel] = useState<string | null>(null)
    const selectRef = useRef<PrimeMultiSelect>(null)

    // Routers only apply to the 'llm' model type — image generation has no router concept.
    const globalModels = useMemo<SelectableModel[]>(() => {
      const source = modelType === 'imageGeneration' ? imageGenerationModels : llmModels
      return source.map(
        ({ value, deploymentName, label, isDefault, isPremium, isRouter, status }) => ({
          value,
          deploymentName,
          label,
          isDefault,
          isPremium,
          isRouter: modelType === 'llm' && !!isRouter,
          status,
        })
      )
    }, [modelType, imageGenerationModels, llmModels])

    // Explicit filteredModels (passed down from ChatConfigLlmSelector, its one caller) wins
    // over the project-scoped list whenever the caller gives an opinion at all. undefined means
    // "no override, use your own project/global list"; an empty array is the caller's own
    // authoritative "nothing available right now" and must not be replaced by a second,
    // independent fetch — see docs/superpowers/plans/2026-10-22-epmcdme-15676-single-model-pipeline.md.
    const hasFilteredModels = filteredModels !== undefined
    const models = hasFilteredModels ? (filteredModels as SelectableModel[]) : globalModels

    useImperativeHandle(
      ref,
      () => ({
        focus: () => selectRef.current?.getElement()?.focus(),
        scrollIntoView: (options: ScrollIntoViewOptions) => {
          selectRef.current?.getElement()?.scrollIntoView(options)
        },
      }),
      []
    )

    const defaultLlmModel = useMemo(() => {
      const selectableModels = models.filter(
        (model) => model.status !== 'deprecated' && model.status !== 'retired'
      )
      const defaultModel = selectableModels.find((model) => model.isDefault)
      const fallbackModel = selectableModels[0]
      return defaultModel ?? fallbackModel ?? {}
    }, [models])

    // Gates both the synthetic row and the regular-list filter below so they can
    // never diverge: a falsy-but-valid defaultLlmModel.value (e.g. '') must not
    // show the row AND still filter the model out, which would make it vanish
    // from the dropdown entirely (CR-001).
    const showDefaultRow = !allowEmpty && !!defaultLlmModel?.value

    const options = useMemo(() => {
      const remainingModels = models
        .filter((model) => !showDefaultRow || model.value !== defaultLlmModel?.value)
        .map(({ label, value, isPremium, isRouter, status }) => ({
          label,
          value,
          isPremium,
          isRouter,
          status,
          disabled: status === 'deprecated' || status === 'retired',
        }))

      // Mirrors MultiSelect's own sort (alphabetical, selected value floated to
      // top) for the remaining rows: `preserveOptionOrder` below disables that
      // sort globally so the synthetic default row can be pinned first even
      // when a different model is selected, which MultiSelect's own logic
      // cannot express (it floats whichever row is currently selected).
      const sortedModels = [...remainingModels].sort((a, b) => a.label.localeCompare(b.label))
      const selectedIndex = value ? sortedModels.findIndex((model) => model.value === value) : -1
      const orderedModels =
        selectedIndex > 0
          ? [
              sortedModels[selectedIndex],
              ...sortedModels.slice(0, selectedIndex),
              ...sortedModels.slice(selectedIndex + 1),
            ]
          : sortedModels

      return [
        ...(allowEmpty ? [{ label: placeholder, value: '' }] : []),
        ...(showDefaultRow
          ? [
              {
                label: `${defaultOptionLabelPrefix}: ${defaultLlmModel?.label}`,
                value: defaultLlmModel?.value,
                isPremium: defaultLlmModel?.isPremium,
                isRouter: defaultLlmModel?.isRouter,
                status: defaultLlmModel?.status,
                disabled:
                  defaultLlmModel?.status === 'deprecated' || defaultLlmModel?.status === 'retired',
              },
            ]
          : []),
        ...orderedModels,
      ]
    }, [
      allowEmpty,
      defaultLlmModel?.isPremium,
      defaultLlmModel?.isRouter,
      defaultLlmModel?.label,
      defaultLlmModel?.status,
      defaultLlmModel?.value,
      defaultOptionLabelPrefix,
      models,
      placeholder,
      showDefaultRow,
      value,
    ])

    useEffect(() => {
      if (modelType === 'imageGeneration') getImageGenerationModels()
    }, [getImageGenerationModels, modelType])

    useEffect(() => {
      // While the model list has not loaded yet every stored model looks invalid, and the branch
      // below would wipe the form value via onChange(undefined). That write uses shouldDirty: false
      // and does not repaint the field, so the UI kept showing the model while the form no longer
      // had it, and saving the assistant failed with 422 "llm_model_type is required".
      if (!models.length) return
      if (value) {
        // Only raise the warning here; the effect below clears it. Clearing on a valid value
        // would hide it the moment the reset value arrives, i.e. before anyone could read it.
        const isValidModel = models.some(
          (model) => model.value === value || model.deploymentName === value
        )
        if (!isValidModel && !preserveUnavailableSelection) {
          onChange(allowEmpty ? '' : defaultLlmModel?.value)
          setInvalidModel(value)
        } else if (!isValidModel && preserveUnavailableSelection) {
          setInvalidModel(null)
        }
      } else if (!allowEmpty && defaultLlmModel?.value) {
        onChange(defaultLlmModel.value)
      }
    }, [allowEmpty, defaultLlmModel?.value, models, onChange, preserveUnavailableSelection, value])

    // The warning stays while the field holds the reset value and goes once the user picks another.
    const resetValue = (allowEmpty ? '' : defaultLlmModel?.value) || ''
    useEffect(() => {
      if (invalidModel && (value || '') !== resetValue) setInvalidModel(null)
    }, [invalidModel, resetValue, value])

    const renderOption = (
      option:
        | { label: string; isPremium?: boolean; isRouter?: boolean; status?: ModelStatus }
        | undefined
    ) => {
      if (!option) return null
      return (
        <LlmOptionRow
          label={option.label}
          isPremium={option.isPremium ?? false}
          isRouter={option.isRouter ?? false}
          status={option.status}
        />
      )
    }

    // The trigger no longer says "Premium" inline: in a ~380px panel that pill
    // cost ~130px and truncated the model name. Premium reads as a note under the
    // field instead, so the value keeps the trigger's full width. The badge is
    // gone, and with it the `selectedItemTemplate` that existed to place it;
    // PrimeReact's default value rendering already handles both the selected
    // label and the empty/placeholder case.
    //
    // The note is deliberately quiet: an amber ring on the control read as a
    // validation error and a bare amber "Premium" beneath it read as its error
    // message. Naming the state and hanging the explanation off the same
    // TooltipButton the form uses for field hints says the same thing without
    // borrowing the error vocabulary.
    const isPremiumSelected = value
      ? models.find((model) => model.value === value)?.isPremium ?? false
      : false

    // Falls back to the raw value (rather than its label) when preserveUnavailableSelection
    // keeps a value that isn't in `models` — see the invalid-model warning below for that case.
    const getSelectedItemLabel = (selectedValue?: string) => {
      if (!selectedValue) return placeholder
      const match = models.find(
        (model) => model.value === selectedValue || model.deploymentName === selectedValue
      )
      return match?.label ?? selectedValue
    }

    return (
      <div className="flex flex-col gap-2 grow">
        <MultiSelect
          singleValue
          label={label}
          hint={hint}
          error={error}
          placeholder={placeholder}
          className={className}
          value={value}
          options={options}
          onChange={(e) => onChange(e.target.value ?? '')}
          onFilter={() => {}}
          onShow={onDropdownOpen}
          renderOption={renderOption}
          preserveOptionOrder={showDefaultRow}
          selectedItemTemplate={preserveUnavailableSelection ? getSelectedItemLabel : undefined}
          ref={selectRef}
        />
        {isPremiumSelected && (
          // The info button is the surface's single premium tooltip anchor (Task 5):
          // the note text beside it must not anchor as well, or the two nest.
          <div className="flex items-center self-start text-xs text-text-quaternary">
            <span data-testid="llm-selector-premium-note">Premium model</span>
            <TooltipButton className="ml-1" content={PREMIUM_MODEL_TOOLTIP} iconClassName="h-4" />
            {/* Visible text, not tooltip-only content: a link that only appears on
                hover cannot be tabbed to, and tooltips now close on scroll. The
                styling matches `ChatPremiumModelTip` so both premium surfaces read
                the same. It anchors nothing — the info button above stays the one
                premium tooltip anchor on this surface. */}
            <span className="ml-1">·</span>
            <Link
              to={HELP_MODELS_ROUTE}
              className="ml-1 text-aborted-primary hover:text-aborted-primary/80 underline transition-colors"
            >
              View models and rates
            </Link>
          </div>
        )}
        {invalidModel && (
          <InfoWarning
            type={InfoWarningType.WARNING}
            message={
              scopedProject
                ? `Model ${invalidModel} is not available in project ${scopedProject} and was reset to default`
                : `Model ${invalidModel} is not valid and was reset to default`
            }
          />
        )}
      </div>
    )
  }
)

export default LLMSelector
