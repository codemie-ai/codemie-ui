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

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import React, { createRef } from 'react'
import { beforeEach, describe, it, expect, vi } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import type { Assistant } from '@/types/entity/assistant'

import AssistantForm, { AssistantFormRef } from '../../AssistantForm'

const enabledFlags = vi.hoisted(() => new Set<string>())

vi.mock('@/hooks/useFeatureFlags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useFeatureFlags')>()),
  useRequestHedgingEnabled: () => [false],
  useFeatureFlag: (name: string) => [enabledFlags.has(name)],
}))

vi.mock('@/hooks/useUnsavedChangesWarning', () => ({
  useUnsavedChanges: () => ({
    attemptFormClose: vi.fn(),
    unblockTransition: vi.fn(),
    blockTransition: vi.fn(),
  }),
}))

const toolsConfigurationProps: { smartToolsEnabled?: boolean } = {}

vi.mock('../Toolkits/ToolsConfiguration', () => ({
  default: (props: { smartToolsEnabled?: boolean }) => {
    toolsConfigurationProps.smartToolsEnabled = props.smartToolsEnabled
    return null
  },
}))

vi.mock('../LLMSelector', () => ({
  default: () => null,
}))

const baseAssistant = {
  id: 'a1',
  name: 'Test assistant',
  description: 'desc',
  system_prompt: 'prompt',
  system_prompt_history: [],
  llm_model_type: 'gpt-4o',
  toolkits: [],
  mcp_servers: [],
  context: [],
  conversation_starters: [],
  categories: [],
  project: 'proj',
  shared: false,
  is_react: false,
} as unknown as Assistant

interface RenderFormOptions {
  onSubmit?: React.ComponentProps<typeof AssistantForm>['onSubmit']
  ref?: React.Ref<AssistantFormRef>
}

const renderForm = (
  assistant?: Assistant,
  { onSubmit = vi.fn().mockResolvedValue({}), ref }: RenderFormOptions = {}
) =>
  render(
    <AssistantForm
      ref={ref}
      isEditing={!!assistant}
      assistant={assistant}
      onSubmit={onSubmit}
      showNewIntegrationPopup={vi.fn()}
    />
  )

describe('AssistantForm Smart Tools toggle', () => {
  beforeEach(() => {
    enabledFlags.clear()
    enabledFlags.add(FEATURE_FLAGS.SMART_TOOL_SELECTION)
  })

  it('renders the Smart Tools switch checked when the assistant has smart_tool_selection_enabled true', () => {
    renderForm({ ...baseAssistant, smart_tool_selection_enabled: true } as Assistant)

    expect(screen.getByRole('switch', { name: /Enable Smart Tools selection/i })).toBeChecked()
  })

  it('renders the Smart Tools switch unchecked when the field is undefined', () => {
    renderForm({ ...baseAssistant } as Assistant)

    expect(screen.getByRole('switch', { name: /Enable Smart Tools selection/i })).not.toBeChecked()
  })

  it('describes narrowing without claiming picks are ignored', () => {
    renderForm({ ...baseAssistant } as Assistant)

    expect(screen.getByText(/narrows to the tools it finds relevant/i)).toBeInTheDocument()
    expect(screen.queryByText(/are ignored while Smart Tools is on/i)).toBeNull()
  })

  it('passes the switch state to ToolsConfiguration as smartToolsEnabled (CR-002)', () => {
    renderForm({ ...baseAssistant } as Assistant)
    expect(toolsConfigurationProps.smartToolsEnabled).toBe(false)

    fireEvent.click(screen.getByRole('switch', { name: /Enable Smart Tools selection/i }))

    expect(toolsConfigurationProps.smartToolsEnabled).toBe(true)
  })

  it('saves smart_tool_selection_enabled as a boolean even when the field was never set (CR-002)', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    renderForm({ ...baseAssistant } as Assistant, { onSubmit, ref })

    await act(async () => {
      ref.current?.submit()
    })

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].smart_tool_selection_enabled).toBe(false)
  })

  it('saves smart_tool_selection_enabled as true after the switch is turned on (CR-002)', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    renderForm({ ...baseAssistant } as Assistant, { onSubmit, ref })

    fireEvent.click(screen.getByRole('switch', { name: /Enable Smart Tools selection/i }))
    await act(async () => {
      ref.current?.submit()
    })

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].smart_tool_selection_enabled).toBe(true)
  })
})

describe('AssistantForm Smart Tools when the platform flag is off', () => {
  beforeEach(() => {
    enabledFlags.clear()
  })

  it('hides the Smart Tools switch and its info text', () => {
    renderForm({ ...baseAssistant, smart_tool_selection_enabled: true } as Assistant)

    expect(screen.queryByRole('switch', { name: /Enable Smart Tools selection/i })).toBeNull()
    expect(screen.queryByText(/narrows to the tools it finds relevant/i)).toBeNull()
  })

  it('does not freeze tools even when the saved value is on', () => {
    renderForm({ ...baseAssistant, smart_tool_selection_enabled: true } as Assistant)

    expect(toolsConfigurationProps.smartToolsEnabled).toBe(false)
  })

  it('keeps the saved value on submit so nothing is lost while the flag is off', async () => {
    const onSubmit = vi.fn().mockResolvedValue({})
    const ref = createRef<AssistantFormRef>()
    renderForm({ ...baseAssistant, smart_tool_selection_enabled: true } as Assistant, {
      onSubmit,
      ref,
    })

    await act(async () => {
      ref.current?.submit()
    })

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].smart_tool_selection_enabled).toBe(true)
  })
})
