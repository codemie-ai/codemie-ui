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
import { describe, expect, it } from 'vitest'

import { TOOLKITS } from '@/constants/assistants'
import { AssistantContext, AssistantToolkit, ContextType } from '@/types/entity/assistant'

import { getGitConfigurationHint, GitDatasourceHint } from '../GitDatasourceHint'

const toolkit = (
  name: string,
  toolCount: number,
  {
    toolkitSettingId,
    toolSettingIds,
  }: { toolkitSettingId?: string; toolSettingIds?: string[] } = {}
) =>
  ({
    toolkit: name,
    settings: toolkitSettingId ? { id: toolkitSettingId } : null,
    tools: Array.from({ length: toolCount }, (_, i) => ({
      name: `tool_${i}`,
      settings: toolSettingIds?.[i] ? { id: toolSettingIds[i] } : null,
    })),
  } as unknown as AssistantToolkit)

const context = (contextType: ContextType) =>
  ({ id: 'ds-1', name: 'ds', context_type: contextType } as AssistantContext)

describe('getGitConfigurationHint', () => {
  it('is "none" when Git tools are selected without an integration or a CODE datasource', () => {
    expect(getGitConfigurationHint([toolkit(TOOLKITS.Git, 2)], [])).toBe('none')
    expect(
      getGitConfigurationHint([toolkit(TOOLKITS.Git, 1)], [context(ContextType.KNOWLEDGE_BASE)])
    ).toBe('none')
  })

  it('is null when no Git tools are selected', () => {
    expect(getGitConfigurationHint([], [])).toBeNull()
    expect(getGitConfigurationHint([toolkit(TOOLKITS.Git, 0)], [])).toBeNull()
  })

  it('is null when one integration is selected on the toolkit or its tools', () => {
    expect(
      getGitConfigurationHint([toolkit(TOOLKITS.Git, 2, { toolkitSettingId: 'int-1' })], [])
    ).toBeNull()
    expect(
      getGitConfigurationHint([toolkit(TOOLKITS.Git, 2, { toolSettingIds: ['int-1'] })], [])
    ).toBeNull()
  })

  it('is "conflicting" when the Git tools select different integrations', () => {
    expect(
      getGitConfigurationHint(
        [toolkit(TOOLKITS.Git, 2, { toolSettingIds: ['int-1', 'int-2'] })],
        []
      )
    ).toBe('conflicting')
    expect(
      getGitConfigurationHint(
        [
          toolkit(TOOLKITS.Git, 1, { toolkitSettingId: 'int-1' }),
          toolkit(TOOLKITS.Git, 1, { toolkitSettingId: 'int-2' }),
        ],
        []
      )
    ).toBe('conflicting')
  })

  it('treats an empty integration id as no selection', () => {
    const emptyId = {
      toolkit: TOOLKITS.Git,
      settings: null,
      tools: [
        { name: 'create_branch', settings: { id: '' } },
        { name: 'create_file', settings: { id: 'int-1' } },
      ],
    } as unknown as AssistantToolkit
    expect(getGitConfigurationHint([emptyId], [])).toBeNull()
  })

  it('is null when a CODE datasource is attached', () => {
    expect(
      getGitConfigurationHint(
        [toolkit(TOOLKITS.Git, 2, { toolSettingIds: ['int-1', 'int-2'] })],
        [context(ContextType.CODE)]
      )
    ).toBeNull()
  })

  it('is null when the context is not loaded yet', () => {
    expect(
      getGitConfigurationHint(
        [toolkit(TOOLKITS.Git, 2, { toolSettingIds: ['int-1', 'int-2'] })],
        undefined
      )
    ).toBeNull()
  })
})

describe('GitDatasourceHint', () => {
  it('renders the warning badge without the state dot', () => {
    render(<GitDatasourceHint reason="conflicting" />)
    const badge = screen.getByRole('status')
    expect(badge).toHaveTextContent('Select one Git integration')
    expect(badge).toHaveClass('bg-aborted-tertiary', 'rounded-full', 'uppercase')
    expect(badge.querySelector('.bg-aborted-primary')).toBeNull()
  })

  it('asks for an integration when none is selected', () => {
    render(<GitDatasourceHint reason="none" />)
    expect(screen.getByRole('status')).toHaveTextContent('Select a Git integration')
  })
})
