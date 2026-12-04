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

import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'
import { WorkflowConfiguration } from '@/types/workflowEditor/configuration'

import { collectWorkflowBlockedItems, stripFixableBlockedItems } from '../reconcileWorkflowPolicy'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
  tool: undefined,
})

const toolkit = (id: string, tools: string[]): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: false,
  tools: tools.map(tool),
})

const catalog = [toolkit('Git', ['clone'])]

const providerToolkit: AssistantToolkit = {
  ...toolkit('MyProvider', ['provider_search']),
  is_external: true,
}
const fullCatalog = [...catalog, toolkit('Plugin', ['plugin']), providerToolkit]

describe('collectWorkflowBlockedItems', () => {
  it('returns nothing when no assistants or tools are blocked', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'clone', toolkit: 'Git' }] }],
      tools: [],
    }

    expect(collectWorkflowBlockedItems(config, catalog, {})).toEqual({
      fixable: [],
      unfixable: [],
    })
  })

  it('reports a blocked tool still inside an approved assistant toolkit as fixable', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    const { fixable, unfixable } = collectWorkflowBlockedItems(config, catalog, {})

    expect(unfixable).toEqual([])
    expect(fixable).toEqual([
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        toolName: 'push',
        toolLabel: 'push',
        reason: "Tool 'push' in toolkit 'Git' is not approved by platform policy.",
        fixable: true,
        assistantId: 'assistant-1',
      },
    ])
  })

  it('reports a blocked standalone tool node, dropped entirely from the catalog, as unfixable', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool', toolkit: 'Jira' }],
    }

    const { fixable, unfixable } = collectWorkflowBlockedItems(config, catalog, {})

    expect(fixable).toEqual([])
    expect(unfixable).toEqual([
      {
        toolkitId: 'Jira',
        toolkitLabel: 'Jira',
        reason: "Toolkit 'Jira' is not approved by platform policy.",
        fixable: false,
        toolId: 'tool-1',
      },
    ])
  })

  it('resolves the real toolkit via sibling meta when an assistant tool has no inline toolkit', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push' }] }],
      tools: [],
    }
    const meta = { assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }] }

    const { fixable } = collectWorkflowBlockedItems(config, catalog, {}, meta)

    expect(fixable).toEqual([
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        toolName: 'push',
        toolLabel: 'push',
        reason: "Tool 'push' in toolkit 'Git' is not approved by platform policy.",
        fixable: true,
        assistantId: 'assistant-1',
      },
    ])
  })

  it('resolves the real toolkit via sibling meta when a standalone tool node has no inline toolkit', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool' }],
    }
    const meta = { tools: [{ id: 'tool-1', toolkit: 'Jira' }] }

    const { unfixable } = collectWorkflowBlockedItems(config, catalog, {}, meta)

    expect(unfixable).toEqual([
      {
        toolkitId: 'Jira',
        toolkitLabel: 'Jira',
        reason: "Toolkit 'Jira' is not approved by platform policy.",
        fixable: false,
        toolId: 'tool-1',
      },
    ])
  })

  it('falls back to the generic Plugin bucket when neither inline toolkit nor meta resolves it', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool' }],
    }

    const { unfixable } = collectWorkflowBlockedItems(config, catalog, {})

    expect(unfixable).toEqual([
      {
        toolkitId: 'Plugin',
        toolkitLabel: 'Plugin',
        reason: "Toolkit 'Plugin' is not approved by platform policy.",
        fixable: false,
        toolId: 'tool-1',
      },
    ])
  })

  it('does not report provider tools, in an assistant step or as a tool node', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'provider_search' }] }],
      tools: [{ id: 'tool-1', tool: 'provider_search' }],
    }

    expect(collectWorkflowBlockedItems(config, fullCatalog, {})).toEqual({
      fixable: [],
      unfixable: [],
    })
  })

  it('does not report plugin tools selected in an assistant step', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'jira_search', toolkit: 'Plugin' }] }],
      tools: [],
    }

    expect(collectWorkflowBlockedItems(config, fullCatalog, {})).toEqual({
      fixable: [],
      unfixable: [],
    })
  })

  it('skips an MCP-backed tool node, which has no toolkit for policy to cover', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [],
      tools: [
        {
          id: 'tool-1',
          tool: 'generic_jira_tool',
          toolkit: 'Jira',
          mcp_server: {} as never,
        },
      ],
    }

    expect(collectWorkflowBlockedItems(config, catalog, {})).toEqual({
      fixable: [],
      unfixable: [],
    })
  })
})

describe('stripFixableBlockedItems', () => {
  it('returns the same config reference when nothing is fixable', () => {
    const config: WorkflowConfiguration = { states: [], assistants: [], tools: [] }
    expect(stripFixableBlockedItems(config, [], catalog, {})).toBe(config)
  })

  it('strips only the blocked tool from the assistant that owns it, leaving others untouched', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [
        {
          id: 'assistant-1',
          tools: [
            { name: 'push', toolkit: 'Git' },
            { name: 'clone', toolkit: 'Git' },
          ],
        },
        { id: 'assistant-2', tools: [{ name: 'clone', toolkit: 'Git' }] },
      ],
      tools: [{ id: 'tool-1', tool: 'generic_jira_tool', toolkit: 'Jira' }],
    }

    const fixableItems = [
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        toolName: 'push',
        toolLabel: 'push',
        reason: "Tool 'push' in toolkit 'Git' is not approved by platform policy.",
        assistantId: 'assistant-1',
      },
    ]

    const result = stripFixableBlockedItems(config, fixableItems, catalog, {})

    expect(result.assistants).toEqual([
      {
        id: 'assistant-1',
        tools: [{ name: 'clone', integration_alias: undefined, toolkit: 'Git' }],
      },
      { id: 'assistant-2', tools: [{ name: 'clone', toolkit: 'Git' }] },
    ])
    expect(result.tools).toBe(config.tools)
  })

  it('drops the toolkit entirely from the assistant when every tool in it is blocked', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [{ id: 'assistant-1', tools: [{ name: 'push', toolkit: 'Git' }] }],
      tools: [],
    }

    const fixableItems = [
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        toolName: 'push',
        toolLabel: 'push',
        reason: "Tool 'push' in toolkit 'Git' is not approved by platform policy.",
        assistantId: 'assistant-1',
      },
    ]

    const result = stripFixableBlockedItems(config, fixableItems, catalog, {})

    expect(result.assistants).toEqual([{ id: 'assistant-1', tools: [] }])
  })

  it('keeps provider and plugin tools when stripping a blocked tool from the same assistant', () => {
    const config: WorkflowConfiguration = {
      states: [],
      assistants: [
        {
          id: 'assistant-1',
          tools: [
            { name: 'push', toolkit: 'Git' },
            { name: 'provider_search' },
            { name: 'jira_search', toolkit: 'Plugin' },
          ],
        },
      ],
      tools: [],
    }

    const fixableItems = [
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        toolName: 'push',
        toolLabel: 'push',
        reason: "Tool 'push' in toolkit 'Git' is not approved by platform policy.",
        assistantId: 'assistant-1',
      },
    ]

    const result = stripFixableBlockedItems(config, fixableItems, fullCatalog, {})

    expect(result.assistants?.[0].tools).toEqual(
      expect.arrayContaining([
        { name: 'provider_search', integration_alias: undefined, toolkit: 'MyProvider' },
        { name: 'jira_search', integration_alias: undefined, toolkit: 'Plugin' },
      ])
    )
    expect(result.assistants?.[0].tools).toHaveLength(2)
  })
})
