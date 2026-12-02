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

import { render, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, it, expect, vi } from 'vitest'

import { SKILL_AVAILABLE_TOOLS_DESCRIPTION } from '@/constants/skills'

import SkillForm from '../SkillForm'

const toolsConfigurationProps: { availableToolsDescription?: string } = {}

vi.mock(
  '@/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration',
  () => ({
    default: (props: { availableToolsDescription?: string }) => {
      toolsConfigurationProps.availableToolsDescription = props.availableToolsDescription
      return null
    },
  })
)

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    attemptFormClose: vi.fn(),
    unblockTransition: vi.fn(),
    blockTransition: vi.fn(),
  }),
}))

describe('SkillForm — Smart Tools copy', () => {
  it('hands the Smart Tools tool-step copy to the tools configuration', () => {
    const { result } = renderHook(() => useForm<any>({ defaultValues: { toolkits: [] } }))

    render(
      <SkillForm
        form={result.current}
        onSubmit={vi.fn()}
        companionFiles={[]}
        bundleFolders={[]}
        onCompanionFilesChange={vi.fn()}
        onBundleFoldersChange={vi.fn()}
        showNewIntegrationPopup={vi.fn()}
      />
    )

    expect(toolsConfigurationProps.availableToolsDescription).toBe(
      SKILL_AVAILABLE_TOOLS_DESCRIPTION
    )
  })

  it('does not say the assistant chooses tools from the manual selection', () => {
    expect(SKILL_AVAILABLE_TOOLS_DESCRIPTION).not.toContain('from your selection')
  })

  it('describes relevance narrowing without a tool-count condition', () => {
    expect(SKILL_AVAILABLE_TOOLS_DESCRIPTION).toContain('Smart Tools selection is enabled')
    expect(SKILL_AVAILABLE_TOOLS_DESCRIPTION).not.toContain('enough tools')
    expect(SKILL_AVAILABLE_TOOLS_DESCRIPTION).not.toContain('chooses the most appropriate')
  })
})
