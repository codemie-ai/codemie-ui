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

import { render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, onTestFinished } from 'vitest'

import type { AssistantFormSchema } from '@/pages/assistants/components/AssistantForm/AssistantForm'
import { getSectionVisibility } from '@/pages/assistants/components/AssistantForm/sectionVisibility'
import { getAssistantFeatures } from '@/pages/chat/hooks/useAssistantFeatures'
import { AssistantAIFieldMarkers } from '@/types/entity/assistant'

import AssistantSetupSection from '../AssistantSetupSection'

const markers: AssistantAIFieldMarkers = {
  name: false,
  description: false,
  conversation_starters: false,
  system_prompt: false,
  toolkits: false,
  categories: false,
  context: false,
}

const Harness = ({ type }: { type?: string }) => {
  const { control, formState, setValue, trigger, getValues } = useForm<AssistantFormSchema>({
    defaultValues: {
      project: 'demo',
      name: 'Minion',
      description: 'Codes',
      system_prompt: '',
      conversation_starters: [''],
      categories: [],
      llm_model_type: '',
      icon_url: '',
      slug: 'minion',
    },
  })
  return (
    <AssistantSetupSection
      control={control}
      errors={formState.errors}
      setValue={setValue}
      trigger={trigger}
      getValues={getValues}
      hasUserSettings={false}
      aiGeneratedFieldMarkers={markers}
      setAiGeneratedFieldMarkers={() => {}}
      promptVariables={[]}
      onNameChange={() => {}}
      visibility={getSectionVisibility(getAssistantFeatures(type))}
    />
  )
}

const renderSection = (type?: string) => {
  const router = createMemoryRouter([{ path: '/', element: <Harness type={type} /> }])
  onTestFinished(() => router.dispose())
  return render(<RouterProvider router={router} />)
}

const onboarding = (name: string) => document.querySelector(`[data-onboarding="${name}"]`)

describe('AssistantSetupSection', () => {
  it('codeminion shows only its fields and the conversation starters', () => {
    renderSection('codeminion')

    expect(screen.getByPlaceholderText('https://example.com/logo.jpg')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    expect(screen.getByText('Description')).toBeInTheDocument()
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(screen.getByText('Shared with project')).toBeInTheDocument()
    expect(onboarding('assistant-categories-field')).toBeInTheDocument()
    // Instructions sit with the CodeMinion's agent, not in this section
    expect(screen.queryByText('System Instructions')).not.toBeInTheDocument()
    // The model sits next to the agent, in the CodeMinion's own section
    expect(screen.queryByText('LLM model')).not.toBeInTheDocument()

    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    expect(onboarding('assistant-conversation-starters-field')).toBeInTheDocument()
    expect(onboarding('assistant-extra-config-accordion')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('30000')).not.toBeInTheDocument()
  })

  it('an assistant keeps slug, starters and the model inside Extra configuration', () => {
    renderSection('codemie')

    expect(screen.getByLabelText('Slug')).toBeInTheDocument()
    expect(onboarding('assistant-conversation-starters-field')).toBeInTheDocument()
    expect(onboarding('assistant-extra-config-accordion')).toBeInTheDocument()
    expect(onboarding('assistant-model-field')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('System Instructions*')).toBeInTheDocument()
  })

  it('codeminion hides Generate/Refine with AI in System Instructions', () => {
    renderSection('codeminion')

    expect(screen.queryByRole('button', { name: /(Generate|Refine) with AI/ })).toBeNull()
  })

  it('an assistant keeps Generate with AI in System Instructions', () => {
    renderSection('codemie')

    expect(screen.getByRole('button', { name: 'Generate with AI' })).toBeInTheDocument()
  })
})
