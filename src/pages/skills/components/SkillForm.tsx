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

import {
  ChangeEvent,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react'
import { Controller, UseFormReturn } from 'react-hook-form'
import { useSnapshot } from 'valtio'

import AIFieldSvg from '@/assets/icons/ai-field.svg?react'
import Input from '@/components/form/Input'
import Switch from '@/components/form/Switch'
import Textarea from '@/components/form/Textarea'
import PolicyErrorsModal from '@/components/PolicyErrorsModal/PolicyErrorsModal'
import ProjectSelector from '@/components/ProjectSelector'
import BuiltinSubagentToggle from '@/components/subagents/BuiltinSubagentToggle'
import TooltipButton from '@/components/TooltipButton'
import {
  MAX_CONTENT_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  SKILL_AVAILABLE_TOOLS_DESCRIPTION,
} from '@/constants/skills'
import { useToolkitGovernanceEnabled } from '@/hooks/useFeatureFlags'
import { usePolicyErrorsModal } from '@/hooks/usePolicyErrorsModal'
import { AssistantFormContext } from '@/pages/assistants/components/AssistantForm/AssistantForm'
import FormSection from '@/pages/assistants/components/AssistantForm/components/FormSection'
import ToolsConfiguration from '@/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration'
import { useRefineSkillRecommendations } from '@/pages/skills/hooks/useRefineSkillRecommendations'
import { SkillFormData } from '@/pages/skills/hooks/useSkillForm'
import { assistantsStore } from '@/store/assistants'
import { skillsStore } from '@/store/skills'
import { AssistantToolkit } from '@/types/entity/assistant'
import { MCPServerDetails } from '@/types/entity/mcp'
import {
  Skill,
  SkillAIFieldMarkers,
  SkillAIGeneratedFields,
  SkillAIRefineFields,
  SkillVisibility,
  SkillCompanionFile,
} from '@/types/entity/skill'
import toaster from '@/utils/toaster'

import RefineSkillModal from './RefineSkillModal'
import RefineWithAIPromptPopup from './RefineWithAIPromptPopup'
import SkillBundleFilesSection from './SkillBundleFilesSection'
import SkillCategories from './SkillCategories'
import SkillInstructions from './SkillInstructions'

export interface SkillFormRef {
  submit: () => void
  addAIGeneratedFields: (values: SkillAIGeneratedFields) => void
  handleRefineWithAI: () => void
}

interface SkillFormProps {
  form: UseFormReturn<SkillFormData>
  onSubmit: (data: SkillFormData) => Promise<Skill>
  companionFiles: SkillCompanionFile[]
  bundleFolders: string[]
  isCompanionFilesLoading?: boolean
  savedBundleWarning?: string | null
  onCompanionFilesChange: (files: SkillCompanionFile[]) => void
  onBundleFoldersChange: (folders: string[]) => void
  onSuccess?: () => void
  showNewIntegrationPopup: (project: string, credentialType: string) => void
  isCompactView?: boolean
  skillId?: string
}

const SkillForm = forwardRef<SkillFormRef, SkillFormProps>(
  (
    {
      form,
      onSubmit,
      companionFiles,
      bundleFolders,
      isCompanionFilesLoading = false,
      savedBundleWarning,
      onCompanionFilesChange,
      onBundleFoldersChange,
      onSuccess,
      showNewIntegrationPopup,
      isCompactView = false,
      skillId,
    },
    ref
  ) => {
    const { control, watch, setValue, handleSubmit, getValues } = form

    const { builtinSubagentsCatalog, getBuiltinSubagentsCatalog, availableToolkits } =
      useSnapshot(assistantsStore)
    const [isToolkitGovernanceFeatureEnabled] = useToolkitGovernanceEnabled()
    const { skillConfig } = useSnapshot(skillsStore)
    const maxContentLength = skillConfig?.max_content_length ?? MAX_CONTENT_LENGTH

    const descriptionValue = watch('description') ?? ''
    const visibility = watch('visibility')
    const toolkits = watch('toolkits') ?? []
    const mcpServers = watch('mcp_servers') ?? []
    const project = watch('project') ?? ''

    // Load built-in subagents catalog once
    useEffect(() => {
      getBuiltinSubagentsCatalog?.()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const [showRefinePromptPopup, setShowRefinePromptPopup] = useState(false)
    const [showRefineModal, setShowRefineModal] = useState(false)
    const [refineFields, setRefineFields] = useState<SkillAIRefineFields>({})
    const [aiGeneratedFieldMarkers, setAiGeneratedFieldMarkers] = useState<SkillAIFieldMarkers>({
      name: false,
      description: false,
      categories: false,
      instructions: false,
      toolkits: false,
    })

    const {
      applyFieldRecommendations,
      applyToolRecommendations,
      getRefineFieldValue,
      getRefineFieldRecommendation,
    } = useRefineSkillRecommendations({
      toolkits,
      setValue,
      setAiGeneratedFieldMarkers,
    })

    // Derive shared state from visibility
    const isShared = visibility === SkillVisibility.PROJECT || visibility === SkillVisibility.PUBLIC

    const assistantFormContextValue = useMemo(
      () => ({ project, isChatConfig: isCompactView, skillId }),
      [project, isCompactView, skillId]
    )

    const handleToolkitsChange = useCallback(
      (updated: AssistantToolkit[]) => setValue('toolkits', updated, { shouldDirty: true }),
      [setValue]
    )

    const handleMcpServersChange = useCallback(
      (updated: MCPServerDetails[]) => setValue('mcp_servers', updated, { shouldDirty: true }),
      [setValue]
    )

    const internalToolkitCatalog = useMemo(
      () => (availableToolkits as AssistantToolkit[]).filter((toolkit) => !toolkit.is_external),
      [availableToolkits]
    )

    const {
      policyErrorsState,
      resolvePolicyErrors,
      handleCancelPolicyErrors,
      handleRemoveBlockedAndSave,
    } = usePolicyErrorsModal<SkillFormData>({
      internalCatalog: internalToolkitCatalog,
      enabled: isToolkitGovernanceFeatureEnabled,
    })

    const handleSharedChange = (e: ChangeEvent<HTMLInputElement>) => {
      setValue('visibility', e.target.checked ? SkillVisibility.PROJECT : SkillVisibility.PRIVATE, {
        shouldValidate: true,
        shouldDirty: true,
      })
    }

    const handleFormSubmit = handleSubmit(
      async (data) => {
        const resolvedData = await resolvePolicyErrors(data)
        if (resolvedData === null) return
        if (resolvedData.toolkits !== data.toolkits) {
          handleToolkitsChange(resolvedData.toolkits)
        }

        try {
          await onSubmit(resolvedData)
          onSuccess?.()
        } catch (error) {
          console.error('Error submitting skill:', error)
          toaster.error(error instanceof Error ? error.message : 'Failed to save skill')
        }
      },
      (errors) => {
        console.error('Form validation errors:', errors)
      }
    )

    const addAIGeneratedFields = (fields: SkillAIGeneratedFields) => {
      setValue('name', fields.name, { shouldValidate: true, shouldDirty: true })
      setValue('description', fields.description, { shouldValidate: true, shouldDirty: true })
      setValue('content', fields.instructions, { shouldValidate: true, shouldDirty: true })
      if (fields.categories?.length > 0) {
        setValue('categories', fields.categories, { shouldValidate: true, shouldDirty: true })
      }
      if (fields.toolkits?.length > 0) {
        setValue('toolkits', fields.toolkits as AssistantToolkit[], { shouldDirty: true })
      }
      setAiGeneratedFieldMarkers({
        name: true,
        description: true,
        instructions: true,
        categories: !!fields.categories?.length,
        toolkits: !!fields.toolkits?.length,
      })
    }

    const handleRefineWithAI = () => {
      setShowRefinePromptPopup(true)
    }

    const handleRefineWithPrompt = (refinePrompt: string) => {
      const values = getValues()
      const fields: SkillAIRefineFields = {
        name: values.name,
        description: values.description,
        instructions: values.content,
        categories: values.categories,
        toolkits: toolkits.map((tk) => ({
          toolkit: tk.toolkit,
          tools: tk.tools.map((t) => ({ name: t.name, label: t.label })),
        })),
      }
      if (refinePrompt.trim()) {
        fields.refine_prompt = refinePrompt.trim()
      }
      setRefineFields(fields)
      setShowRefinePromptPopup(false)
      setShowRefineModal(true)
    }

    useImperativeHandle(ref, () => ({
      submit: handleFormSubmit,
      addAIGeneratedFields,
      handleRefineWithAI,
    }))

    return (
      <>
        <form
          onSubmit={handleFormSubmit}
          className="relative flex flex-col gap-y-6 p-6 pb-10 max-lg:px-0"
        >
          <FormSection title="Skill Setup">
            <div className="flex gap-4 items-end max-lg:flex-wrap">
              <Controller
                name="project"
                control={control}
                render={({ field }) => (
                  <ProjectSelector
                    label="Project name"
                    className="grow"
                    value={field.value ?? ''}
                    onChange={(value) =>
                      setValue('project', Array.isArray(value) ? value[0] : value, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />
                )}
              />
              <Switch
                label="Shared with project"
                className="mb-2"
                value={isShared}
                onChange={handleSharedChange}
              />
            </div>

            <div>
              <Controller
                name="name"
                control={control}
                render={({ field, fieldState }) => (
                  <Input
                    label="Name"
                    placeholder="my-skill-name*"
                    rightIcon={aiGeneratedFieldMarkers.name && <AIFieldSvg />}
                    error={fieldState.error?.message}
                    {...field}
                  />
                )}
              />
              <p className="text-xs text-text-secondary mt-1">
                Must be kebab-case (lowercase letters, numbers, and hyphens only)
              </p>
            </div>

            <Controller
              name="description"
              control={control}
              render={({ field, fieldState }) => (
                <Textarea
                  label={`Description (${descriptionValue.length}/${MAX_DESCRIPTION_LENGTH})`}
                  placeholder="Brief description of when to use this skill...*"
                  rows={3}
                  className={aiGeneratedFieldMarkers.description ? '!pr-9' : ''}
                  error={fieldState.error?.message}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  {...field}
                >
                  {aiGeneratedFieldMarkers.description && (
                    <div className="absolute top-10 right-4">
                      <AIFieldSvg />
                    </div>
                  )}
                </Textarea>
              )}
            />

            <Controller
              name="categories"
              control={control}
              render={({ field, fieldState }) => (
                <SkillCategories
                  value={field.value ?? []}
                  error={fieldState.error?.message}
                  isAIGenerated={aiGeneratedFieldMarkers.categories}
                  onChange={(value) => {
                    field.onChange(value)
                  }}
                />
              )}
            />
          </FormSection>

          <FormSection
            title="Instructions"
            description="Define the skill content that will be provided to assistants."
          >
            <Controller
              name="content"
              control={control}
              render={({ field, fieldState }) => (
                <SkillInstructions
                  value={field.value ?? ''}
                  maxContentLength={maxContentLength}
                  error={fieldState.error?.message}
                  isAIGenerated={aiGeneratedFieldMarkers.instructions}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
            />
          </FormSection>

          <FormSection
            title="Bundle Files"
            description="Attach supporting files under relative folders such as references/ or assets/. To import a whole bundle from a .zip archive, use the Import action in the page header."
          >
            <SkillBundleFilesSection
              companionFiles={companionFiles}
              folders={bundleFolders}
              isLoading={isCompanionFilesLoading}
              savedBundleWarning={savedBundleWarning}
              onCompanionFilesChange={onCompanionFilesChange}
              onFoldersChange={onBundleFoldersChange}
            />
          </FormSection>

          <FormSection title="Subagents">
            <Controller
              name="enabled_builtin_subagents"
              control={control}
              render={({ field }) => (
                <BuiltinSubagentToggle
                  catalog={builtinSubagentsCatalog ?? []}
                  value={field.value ?? []}
                  onChange={(next) =>
                    setValue('enabled_builtin_subagents', next, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                />
              )}
            />
          </FormSection>

          <AssistantFormContext.Provider value={assistantFormContextValue}>
            <ToolsConfiguration
              toolkits={toolkits}
              mcpServers={mcpServers}
              onToolkitsChange={handleToolkitsChange}
              onMcpServersChange={handleMcpServersChange}
              showMcpServers={true}
              showNewIntegrationPopup={showNewIntegrationPopup}
              description="Select tools this skill needs to function. These tools are automatically applied to any assistant that uses this skill."
              availableToolsDescription={SKILL_AVAILABLE_TOOLS_DESCRIPTION}
              renderHint={() => (
                <TooltipButton content="Some skills depend on specific tools to work correctly. For example, a business analysis skill that interacts with Jira must have the Jira tool selected here. Tools selected here are automatically enabled for any assistant using this skill, so the skill will work even if the assistant does not have those tools configured directly." />
              )}
            />
          </AssistantFormContext.Provider>
        </form>

        <RefineWithAIPromptPopup
          isVisible={showRefinePromptPopup}
          onHide={() => setShowRefinePromptPopup(false)}
          onRefine={handleRefineWithPrompt}
        />

        <RefineSkillModal
          visible={showRefineModal}
          refineFields={refineFields}
          onHide={() => setShowRefineModal(false)}
          onApplyFieldSuggestions={applyFieldRecommendations}
          onApplyToolSuggestions={applyToolRecommendations}
          getRefineFieldValue={getRefineFieldValue}
          getRefineFieldRecommendation={getRefineFieldRecommendation}
        />

        <PolicyErrorsModal
          visible={policyErrorsState.isModalVisible}
          blockedItems={policyErrorsState.blockedItems}
          onCancel={handleCancelPolicyErrors}
          onConfirm={handleRemoveBlockedAndSave}
        />
      </>
    )
  }
)

SkillForm.displayName = 'SkillForm'

export default SkillForm
