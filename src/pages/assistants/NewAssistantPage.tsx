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

import { useEffect, useRef, useState } from 'react'

import AIGenerateSVG from '@/assets/icons/ai-generate.svg?react'
import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout'
import Sidebar from '@/components/Sidebar'
import { AssistantTab } from '@/constants'
import { AssistantType } from '@/constants/assistants'
import { NEW_CODEMINION } from '@/constants/routes'
import { useNewIntegrationPopup } from '@/hooks/useNewIntegrationPopup'
import { useVueRouter } from '@/hooks/useVueRouter'
import { goBackAssistants } from '@/pages/assistants/utils/goBackAssistants'
import { getAssistantFeatures } from '@/pages/chat/hooks/useAssistantFeatures'
import NewIntegrationPopup from '@/pages/integrations/components/NewIntegrationPopup'
import { assistantsStore } from '@/store/assistants'
import { settingsStore } from '@/store/settings'
import { userStore } from '@/store/user'
import { Assistant } from '@/types/entity/assistant'
import toaster from '@/utils/toaster'

import AssistantForm, { AssistantFormRef } from './components/AssistantForm/AssistantForm'
import FormGenAIPopup from './components/AssistantForm/components/FormGenAIPopup'
import AssistantsNavigation from './components/AssistantsNavigation'

const FROM_TEMPLATE_ROUTE = 'new-assistant-from-template'

const NewAssistantPage = () => {
  const {
    showNewIntegration,
    selectedCredentialType,
    selectedProject,
    showNewIntegrationPopup,
    hideNewIntegrationPopup,
    onIntegrationSuccess,
  } = useNewIntegrationPopup(async () => {
    // Refresh settings when integration is created
    await settingsStore.indexSettings()
  })
  const router = useVueRouter()
  const {
    currentRoute: { value: route },
  } = router

  const { id, slug } = route.params
  const isCloning = !!id
  const isFromTemplate = route.name === FROM_TEMPLATE_ROUTE
  const isCodeMinion = route.name === NEW_CODEMINION
  // The route decides what is created: the features of the type it creates gate the page
  const features = getAssistantFeatures(isCodeMinion ? AssistantType.CODEMINION : undefined)
  const urlParams = {
    name: route.query.name || '',
    description: route.query.description || '',
    systemPrompt: route.query.systemPrompt || '',
  } as Record<string, string>

  const formRef = useRef<AssistantFormRef>(null)
  const [isLoading, setIsLoading] = useState(isCloning || isFromTemplate)
  const [assistantTemplate, setAssistantTemplate] = useState<Assistant | undefined>()
  const [isGenWithAIPopupVisible, setIsGenWithAIPopupVisible] = useState(
    features.aiGeneration &&
      assistantsStore.loadShowNewAssistantAIPopup() &&
      !isCloning &&
      !isFromTemplate
  )
  // The modal that opens by itself has no opener to return focus to, so closing it lands on "Back".
  const openedFromInitialState = useRef(isGenWithAIPopupVisible)

  let title: string
  const submitLabel = 'Save'

  if (isCloning) {
    title = 'Clone Assistant'
  } else if (isFromTemplate) {
    title = 'Create Assistant from Template'
  } else if (isCodeMinion) {
    title = 'Create CodeMinion'
  } else {
    title = 'Create Assistant'
  }

  const handleGenWithAIHide = () => {
    setIsGenWithAIPopupVisible(false)
  }

  // The dialog that opens by itself has no opener to return focus to. Once it has finished
  // closing and Popup has restored focus, move focus to "Back".
  const handleGenWithAIHidden = () => {
    if (!openedFromInitialState.current) return

    openedFromInitialState.current = false
    document.querySelector<HTMLElement>('[aria-label="Back"]')?.focus()
  }

  const handleGenWithAIClick = () => {
    openedFromInitialState.current = false
    setIsGenWithAIPopupVisible(true)
  }

  const handleBack = () => {
    goBackAssistants()
  }

  const buildTemplate = (assistant: Partial<Assistant>): Assistant => {
    return {
      shared: false,
      llm_model_type: '',
      enable_image_generation: false,
      image_generation_model: '',
      file_attachment_enabled: true,
      system_prompt: '',
      description: '',
      ...assistant,
      name: '',
      slug: '',
      created_at: '',
      updated_at: '',
      id: '',
      project: userStore.isUserVisibleProject(assistant.project) ? assistant.project : '',
      is_global: false,
      system_prompt_history: [],
      mcp_servers: assistant.mcp_servers ?? [],
      guardrail_assignments: assistant.guardrail_assignments ?? [],
      toolkits: assistant.toolkits?.map((toolkit) => ({
        ...toolkit,
        tools: toolkit.tools.map((tool) => ({
          ...tool,
          settings: null,
        })),
        settings: null,
      })),
    }
  }

  const handleSuccess = () => {
    toaster.info('Assistant has been created successfully!')
    router.push({ name: 'assistants', query: { tab: AssistantTab.ALL } })
  }

  const handleSubmit = async (values, skipValidation = false) => {
    return assistantsStore.createAssistant(values, skipValidation, isCloning ? id : undefined)
  }

  useEffect(() => {
    const fetchAssistantData = async () => {
      setIsLoading(true)
      try {
        let fetchedAssistantTemplate: Assistant | undefined

        if (isCloning && id) {
          fetchedAssistantTemplate = await assistantsStore.getAssistant(id as string)
          if (!getAssistantFeatures(fetchedAssistantTemplate?.type).clone) {
            toaster.error('This assistant cannot be cloned')
            router.replace({ name: 'assistants', query: { tab: AssistantTab.ALL } })
            return
          }
        } else if (isFromTemplate && slug) {
          fetchedAssistantTemplate = await assistantsStore.getAssistantTemplateBySlug(
            slug as string
          )
        }

        if (fetchedAssistantTemplate) setAssistantTemplate(buildTemplate(fetchedAssistantTemplate))
      } finally {
        setIsLoading(false)
      }
    }

    if (isCloning || isFromTemplate) fetchAssistantData()
  }, [id, slug])

  const finalAssistantTemplate =
    isCloning || isFromTemplate
      ? assistantTemplate
      : {
          ...buildTemplate({
            description: urlParams.description,
            system_prompt: urlParams.systemPrompt,
            ...(isCodeMinion && { type: AssistantType.CODEMINION }),
          }),
          name: urlParams.name,
        }

  return (
    <div className="flex h-full">
      <Sidebar title="Assistants" description="Browse and chat with available AI assistants">
        <AssistantsNavigation />
      </Sidebar>

      <PageLayout
        showBack
        limitWidth
        isLoading={isLoading}
        title={title}
        onBack={handleBack}
        rightContent={
          <div className="flex gap-4">
            {!isCloning && features.aiGeneration && (
              <Button
                type="magical"
                disabled={isLoading}
                onClick={handleGenWithAIClick}
                data-onboarding="assistant-generate-ai-btn"
              >
                <AIGenerateSVG /> Generate with AI
              </Button>
            )}
            <Button type="secondary" onClick={handleBack}>
              Cancel
            </Button>
            <Button
              type="primary"
              disabled={isLoading}
              onClick={() => formRef.current?.submit()}
              data-onboarding="assistant-save-btn"
            >
              {submitLabel}
            </Button>
          </div>
        }
      >
        <AssistantForm
          ref={formRef}
          isEditing={false}
          assistant={finalAssistantTemplate}
          onSubmit={handleSubmit}
          onSuccess={handleSuccess}
          showNewIntegrationPopup={showNewIntegrationPopup}
        />

        <FormGenAIPopup
          isVisible={isGenWithAIPopupVisible}
          onHide={handleGenWithAIHide}
          onHidden={handleGenWithAIHidden}
          onGenerated={(values) => formRef.current?.addAIGeneratedFields(values)}
        />

        <NewIntegrationPopup
          visible={showNewIntegration}
          onHide={hideNewIntegrationPopup}
          onSuccess={onIntegrationSuccess}
          project={selectedProject}
          credentialType={selectedCredentialType}
        />
      </PageLayout>
    </div>
  )
}

export default NewAssistantPage
