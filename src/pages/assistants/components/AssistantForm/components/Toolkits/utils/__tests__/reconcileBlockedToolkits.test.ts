// src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts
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

import {
  collectBlockedPolicyItems,
  reconcileBlockedToolkits,
  stripBlockedToolkits,
} from '../reconcileBlockedToolkits'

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

describe('reconcileBlockedToolkits', () => {
  it('returns the catalog unchanged when nothing selected is missing', () => {
    const catalog = [toolkit('Git', ['clone'])]
    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, [
      toolkit('Git', ['clone']),
    ])

    expect(toolkits).toEqual(catalog)
    expect(blockedReasons.size).toBe(0)
  })

  it('synthesizes a whole toolkit missing from the catalog and marks it blocked', () => {
    const catalog: AssistantToolkit[] = []
    const selected = [toolkit('Git', ['clone'])]

    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    expect(toolkits).toEqual(selected)
    expect(blockedReasons.get('Git')).toBe("Toolkit 'Git' is not approved by platform policy.")
  })

  it('merges a missing tool into its still-present toolkit and marks only that tool blocked', () => {
    const catalog = [toolkit('FileSystem', ['read_file'])]
    const selected = [toolkit('FileSystem', ['read_file', 'write_file'])]

    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    expect(toolkits).toEqual([toolkit('FileSystem', ['read_file', 'write_file'])])
    expect(blockedReasons.get('FileSystem::write_file')).toBe(
      "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy."
    )
    expect(blockedReasons.has('FileSystem')).toBe(false)
  })

  it('does not flag individually selected plugin tools missing from the catalog Plugin entry', () => {
    // Plugin tools come from getPluginTools per integration, never from the catalog.
    const catalog = [toolkit('Plugin', ['plugin'])]
    const selected = [toolkit('Plugin', ['jira_search', 'confluence_read'])]

    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    expect(toolkits).toEqual(catalog)
    expect(blockedReasons.size).toBe(0)
  })

  it('still blocks the Plugin toolkit itself when it is not in the catalog', () => {
    const selected = [toolkit('Plugin', ['jira_search'])]

    const { blockedReasons } = reconcileBlockedToolkits([], selected)

    expect(blockedReasons.get('Plugin')).toBe(
      "Toolkit 'Plugin' is not approved by platform policy."
    )
  })
})

describe('collectBlockedPolicyItems', () => {
  it('returns nothing when no reasons are recorded', () => {
    const selected = [toolkit('Git', ['clone'])]
    expect(collectBlockedPolicyItems(new Map(), selected)).toEqual([])
  })

  it('emits one item for a whole blocked toolkit, skipping its tools', () => {
    const catalog: AssistantToolkit[] = []
    const selected = [toolkit('Git', ['clone'])]
    const { blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    const items = collectBlockedPolicyItems(blockedReasons, selected)

    expect(items).toEqual([
      {
        toolkitId: 'Git',
        toolkitLabel: 'Git',
        reason: "Toolkit 'Git' is not approved by platform policy.",
      },
    ])
  })

  it('emits one item per blocked tool when the toolkit itself is still approved', () => {
    const catalog = [toolkit('FileSystem', ['read_file'])]
    const selected = [toolkit('FileSystem', ['read_file', 'write_file'])]
    const { blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    const items = collectBlockedPolicyItems(blockedReasons, selected)

    expect(items).toEqual([
      {
        toolkitId: 'FileSystem',
        toolkitLabel: 'FileSystem',
        toolName: 'write_file',
        toolLabel: 'write_file',
        reason: "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy.",
      },
    ])
  })
})

describe('stripBlockedToolkits', () => {
  it('returns the same array reference when nothing is blocked', () => {
    const toolkits = [toolkit('Git', ['clone'])]
    expect(stripBlockedToolkits(toolkits, [])).toBe(toolkits)
  })

  it('drops a whole toolkit named by a toolkit-level blocked item', () => {
    const toolkits = [toolkit('Git', ['clone']), toolkit('FileSystem', ['read_file'])]
    const result = stripBlockedToolkits(toolkits, [
      { toolkitId: 'Git', toolkitLabel: 'Git', reason: 'blocked' },
    ])

    expect(result).toEqual([toolkit('FileSystem', ['read_file'])])
  })

  it('removes only the named tool and drops the toolkit if nothing is left', () => {
    const toolkits = [toolkit('FileSystem', ['read_file', 'write_file'])]
    const result = stripBlockedToolkits(toolkits, [
      {
        toolkitId: 'FileSystem',
        toolkitLabel: 'FileSystem',
        toolName: 'write_file',
        toolLabel: 'write_file',
        reason: 'blocked',
      },
    ])

    expect(result).toEqual([toolkit('FileSystem', ['read_file'])])
  })

  it('drops the toolkit entirely when stripping leaves it with no tools', () => {
    const toolkits = [toolkit('FileSystem', ['write_file'])]
    const result = stripBlockedToolkits(toolkits, [
      {
        toolkitId: 'FileSystem',
        toolkitLabel: 'FileSystem',
        toolName: 'write_file',
        toolLabel: 'write_file',
        reason: 'blocked',
      },
    ])

    expect(result).toEqual([])
  })

  it('leaves external toolkits untouched since they are never policy-checked', () => {
    const external: AssistantToolkit = {
      toolkit: 'External' as never,
      label: 'External',
      settings_config: false,
      is_external: true,
      tools: [tool('run')],
    }
    const toolkits = [external]

    expect(stripBlockedToolkits(toolkits, [])).toBe(toolkits)
  })
})
