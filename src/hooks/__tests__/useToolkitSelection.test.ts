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

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest'

import type { AssistantToolkit, Tool } from '@/types/entity/assistant'

import { useToolkitSelection } from '../useToolkitSelection'

const makeTool = (name: string): Tool => ({
  name,
  label: name,
  settings_config: false,
  tool: null,
})

const makeToolkit = (
  toolkit: string,
  tools: Tool[] = [],
  extraTools: Tool[] = []
): AssistantToolkit => ({
  toolkit: toolkit as any,
  label: toolkit,
  tools: [...tools, ...extraTools],
  settings_config: false,
  is_external: false,
})

describe('useToolkitSelection', () => {
  let onToolkitsChange: Mock

  beforeEach(() => {
    onToolkitsChange = vi.fn()
  })

  describe('updateSelectedToolkits', () => {
    it('should remove toolkit from the list when updatedTools is empty', () => {
      const toolkit = makeToolkit('search', [makeTool('search_tool')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateSelectedToolkits(toolkit, [])
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([])
    })

    it('should update tools of an existing toolkit', () => {
      const tool1 = makeTool('tool1')
      const tool2 = makeTool('tool2')
      const toolkit = makeToolkit('search', [tool1])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateSelectedToolkits(toolkit, [tool1, tool2])
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', tools: [tool1, tool2] }),
      ])
    })

    it('should add a new toolkit when it does not exist in selectedToolkits', () => {
      const toolkit = makeToolkit('code', [makeTool('run_code')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.updateSelectedToolkits(toolkit, [makeTool('run_code')])
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'code', settings: undefined }),
      ])
    })
  })

  describe('toggleSingleTool', () => {
    it('should deselect all toolkits when the tool is already selected', () => {
      const tool = makeTool('my_tool')
      const toolkit = makeToolkit('search', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleSingleTool(toolkit, tool)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([])
    })

    it('should select only the single tool when the tool is not yet selected', () => {
      const tool = makeTool('my_tool')
      const toolkit = makeToolkit('search', [])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.toggleSingleTool(toolkit, tool)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', tools: [tool], settings: undefined }),
      ])
    })

    it('should replace any previous toolkit selection with the single tool', () => {
      const otherTool = makeTool('other_tool')
      const tool = makeTool('my_tool')
      const existingToolkit = makeToolkit('search', [otherTool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [existingToolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleSingleTool(existingToolkit, tool)
      })

      // tool is not found in existingToolkit.tools → sets only [tool]
      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ tools: [tool], settings: undefined }),
      ])
    })

    // EPMCDME-10653 — regression: toggling a different tool inside a toolkit that
    // already has an integration selected must preserve that integration. Without
    // this guard the workflow Tool popup silently drops the integration on Save.
    it('should preserve existing toolkit settings when toggling a different tool', () => {
      const firstTool = makeTool('first_tool')
      const secondTool = makeTool('second_tool')
      const integration = { id: 'int-1', alias: 'my-git-integration' } as any
      const existingToolkit: AssistantToolkit = {
        ...makeToolkit('git', [firstTool]),
        settings: integration,
      }
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [existingToolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleSingleTool(existingToolkit, secondTool)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          toolkit: 'git',
          tools: [secondTool],
          settings: integration,
        }),
      ])
    })

    // EPMCDME-10653 — when the newly picked tool uses per-tool integrations
    // (settings_config: true), extractToolkitSettings on save reads tool.settings
    // and ignores toolkit.settings. Preserving a stale toolkit-level integration
    // would leave the toolkit dropdown showing an integration that the save path
    // then discards, so it must be cleared.
    it('should NOT preserve toolkit settings when the new tool uses per-tool integrations', () => {
      const firstTool = makeTool('first_tool') // settings_config: false
      const secondTool: Tool = { ...makeTool('second_tool'), settings_config: true }
      const integration = { id: 'int-1', alias: 'my-git-integration' } as any
      const existingToolkit: AssistantToolkit = {
        ...makeToolkit('git', [firstTool]),
        settings: integration,
      }
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [existingToolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleSingleTool(existingToolkit, secondTool)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          toolkit: 'git',
          tools: [secondTool],
          settings: undefined,
        }),
      ])
    })
  })

  describe('toggleMultiTool', () => {
    it('should add a tool to an existing toolkit when it is not yet selected', () => {
      const tool1 = makeTool('tool1')
      const tool2 = makeTool('tool2')
      const toolkit = makeToolkit('search', [tool1])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleMultiTool(toolkit, tool2)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', tools: [tool1, tool2] }),
      ])
    })

    it('should remove a tool from an existing toolkit when it is already selected', () => {
      const tool1 = makeTool('tool1')
      const tool2 = makeTool('tool2')
      const toolkit = makeToolkit('search', [tool1, tool2])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleMultiTool(toolkit, tool1)
      })

      // tool1 is removed, toolkit with only [tool2] remains
      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', tools: [tool2] }),
      ])
    })

    it('should add a new toolkit with the tool when the toolkit does not exist', () => {
      const tool = makeTool('new_tool')
      const toolkit = makeToolkit('code', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.toggleMultiTool(toolkit, tool)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'code', tools: [tool] }),
      ])
    })

    it('should remove toolkit when last tool is deselected', () => {
      const tool = makeTool('only_tool')
      const toolkit = makeToolkit('search', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleMultiTool(toolkit, tool)
      })

      // updatedTools will be [] → toolkit removed
      expect(onToolkitsChange).toHaveBeenCalledWith([])
    })
  })

  describe('toggleAllTools', () => {
    it('should remove toolkit when allToolsSelected is true', () => {
      const tool = makeTool('tool1')
      const toolkit = makeToolkit('search', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleAllTools(toolkit, true)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([])
    })

    it('should add all toolkit tools when no tools are currently selected and allToolsSelected is false', () => {
      const tool1 = makeTool('tool1')
      const tool2 = makeTool('tool2')
      const toolkit = makeToolkit('search', [tool1, tool2])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.toggleAllTools(toolkit, false)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', tools: [tool1, tool2] }),
      ])
    })

    it('should merge missing tools when some tools are already selected', () => {
      const tool1 = makeTool('tool1')
      const tool2 = makeTool('tool2')
      const tool3 = makeTool('tool3')
      // toolkit has all three tools; existingToolkit only has tool1
      const fullToolkit = makeToolkit('search', [tool1, tool2, tool3])
      const existingToolkit = makeToolkit('search', [tool1])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [existingToolkit], onToolkitsChange })
      )

      act(() => {
        result.current.toggleAllTools(fullToolkit, false)
      })

      // Missing tools: tool2 and tool3 are prepended, then existing tool1
      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          toolkit: 'search',
          tools: expect.arrayContaining([tool1, tool2, tool3]),
        }),
      ])
    })
  })

  describe('updateToolkitSetting', () => {
    it('should update settings of an existing toolkit', () => {
      const toolkit = makeToolkit('search', [makeTool('t')])
      const setting = { key: 'api_key', value: 'secret' } as any
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolkitSetting(toolkit, setting)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', settings: setting }),
      ])
    })

    it('should set settings to undefined when null is passed', () => {
      const toolkit = makeToolkit('search', [makeTool('t')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolkitSetting(toolkit, null)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'search', settings: undefined }),
      ])
    })

    it('should not call onToolkitsChange when toolkit does not exist in selectedToolkits', () => {
      const toolkit = makeToolkit('nonexistent', [])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolkitSetting(toolkit, { key: 'x' } as any)
      })

      expect(onToolkitsChange).not.toHaveBeenCalled()
    })
  })

  describe('updateToolSetting', () => {
    it('should update settings of a specific tool within a toolkit', () => {
      const tool = makeTool('my_tool')
      const toolkit = makeToolkit('search', [tool])
      const setting = { key: 'token', value: '123' } as any
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolSetting(toolkit, tool, setting)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          toolkit: 'search',
          tools: [expect.objectContaining({ name: 'my_tool', settings: setting })],
        }),
      ])
    })

    it('should set tool settings to undefined when null is passed', () => {
      const tool = makeTool('my_tool')
      const toolkit = makeToolkit('search', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolSetting(toolkit, tool, null)
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          tools: [expect.objectContaining({ name: 'my_tool', settings: undefined })],
        }),
      ])
    })

    it('should not call onToolkitsChange when toolkit does not exist in selectedToolkits', () => {
      const tool = makeTool('my_tool')
      const toolkit = makeToolkit('nonexistent', [tool])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.updateToolSetting(toolkit, tool, { key: 'x' } as any)
      })

      expect(onToolkitsChange).not.toHaveBeenCalled()
    })
  })
})

describe('useToolkitSelection — author auto credentials lookup', () => {
  const onToolkitsChange = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('persists the toolkit-level decision', () => {
    // The toggle used to be local form state only, so "lookup off, nothing pinned" could not be
    // expressed at all — it was indistinguishable from "lookup on".
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('jira', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolkitAutoLookup(toolkit, false)
    })

    const updated = onToolkitsChange.mock.calls[0][0]
    expect(updated[0].auto_credentials_lookup).toBe(false)
  })

  it('persists the tool-level decision without touching its siblings', () => {
    const jiraTool = makeTool('generic_jira_tool')
    const otherTool = makeTool('generic_confluence_tool')
    const toolkit = makeToolkit('mixed', [jiraTool, otherTool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolAutoLookup(toolkit, jiraTool, false)
    })

    const updated = onToolkitsChange.mock.calls[0][0]
    const tools = updated[0].tools as Array<{ name: string; auto_credentials_lookup?: boolean }>
    expect(tools.find((t) => t.name === 'generic_jira_tool')?.auto_credentials_lookup).toBe(false)
    expect(
      tools.find((t) => t.name === 'generic_confluence_tool')?.auto_credentials_lookup
    ).toBeUndefined()
  })
})

describe('useToolkitSelection — enabling auto lookup clears the pinned integration atomically', () => {
  const onToolkitsChange = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets the flag and drops the tool integration in one update', () => {
    // Two separate updates would each rebuild the list from the same snapshot, so the second one
    // silently reverted the first — that is how a slot ended up stored with lookup off.
    const tool = { ...makeTool('generic_jira_tool'), settings: { id: 'int-1' } } as Tool
    const toolkit = makeToolkit('jira', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolAutoLookup(toolkit, tool, true)
    })

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    const updated = onToolkitsChange.mock.calls[0][0]
    const stored = updated[0].tools.find((t: Tool) => t.name === 'generic_jira_tool')
    expect(stored.auto_credentials_lookup).toBe(true)
    expect(stored.settings).toBeFalsy()
  })

  it('keeps the integration when auto lookup is turned off', () => {
    const tool = { ...makeTool('generic_jira_tool'), settings: { id: 'int-1' } } as Tool
    const toolkit = makeToolkit('jira', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolAutoLookup(toolkit, tool, false)
    })

    const stored = onToolkitsChange.mock.calls[0][0][0].tools[0]
    expect(stored.auto_credentials_lookup).toBe(false)
    expect(stored.settings).toEqual({ id: 'int-1' })
  })

  it('does the same for a toolkit-level slot', () => {
    const toolkit = { ...makeToolkit('jira', [makeTool('t')]), settings: { id: 'int-1' } } as never
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolkitAutoLookup(toolkit, true)
    })

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    const updated = onToolkitsChange.mock.calls[0][0][0]
    expect(updated.auto_credentials_lookup).toBe(true)
    expect(updated.settings).toBeFalsy()
  })
})

describe('pinning an integration records the auto-lookup decision', () => {
  let onToolkitsChange: Mock

  beforeEach(() => {
    onToolkitsChange = vi.fn()
  })

  const setting = { id: 'int-1', alias: 'My Jira' } as never

  it('disables automatic lookup on the tool when an integration is pinned', () => {
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('Project Management', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolSetting(toolkit, tool, setting, { recordAutoLookup: true })
    })

    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        tools: [expect.objectContaining({ settings: setting, auto_credentials_lookup: false })],
      }),
    ])
  })

  it('disables automatic lookup on the toolkit when an integration is pinned', () => {
    const toolkit = makeToolkit('Project Management', [makeTool('generic_jira_tool')])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolkitSetting(toolkit, setting, { recordAutoLookup: true })
    })

    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({ settings: setting, auto_credentials_lookup: false }),
    ])
  })

  it('records the decision when a tool integration is cleared from a surface with the switch', () => {
    // Clearing the dropdown means "no integration", not "resolve one for me". The slot may carry no
    // flag at all (rebuilt from a workflow configuration) or a legacy true, so the decision has to
    // be written rather than assumed to be there already.
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('Project Management', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolSetting(toolkit, tool, null, { recordAutoLookup: true })
    })

    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        tools: [expect.objectContaining({ settings: undefined, auto_credentials_lookup: false })],
      }),
    ])
  })

  it('records the decision when a toolkit integration is cleared from a surface with the switch', () => {
    const toolkit = {
      ...makeToolkit('Project Management', [makeTool('generic_jira_tool')]),
      auto_credentials_lookup: true,
    } as never
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolkitSetting(toolkit, null, { recordAutoLookup: true })
    })

    expect(onToolkitsChange).toHaveBeenCalledWith([
      expect.objectContaining({ settings: undefined, auto_credentials_lookup: false }),
    ])
  })

  it('leaves the flag untouched for surfaces that offer no automatic-lookup switch', () => {
    // The plugin panel shares these callbacks but renders no switch, so it must not record a
    // decision the user was never offered and cannot undo there.
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('Plugin', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
    )

    act(() => {
      result.current.updateToolSetting(toolkit, tool, setting)
    })

    const updatedTool = onToolkitsChange.mock.calls[0][0][0].tools[0]
    expect(updatedTool.settings).toEqual(setting)
    expect('auto_credentials_lookup' in updatedTool).toBe(false)
  })
})

describe('toggleDefaultTool', () => {
  let onToolkitsChange: Mock

  beforeEach(() => {
    onToolkitsChange = vi.fn()
  })

  it('adds the tool name to disabledContextTools when it is not already there', () => {
    const toolkit = makeToolkit('codebase', [makeTool('get_repository_file_tree')])
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, toolkit.tools[0]))

    expect(onDisabledContextToolsChange).toHaveBeenCalledWith(['get_repository_file_tree'])
  })

  it('removes the tool name and deselects its selected "with filtering" pair', () => {
    const standard = makeTool('get_repository_file_tree')
    standard.label = 'Get Repo Tree'
    const filtering = makeTool('get_repository_file_tree_v2')
    filtering.label = 'Get Repo Tree with filtering (Experimental)'
    const toolkit = makeToolkit('codebase', [standard, filtering])
    const selected = { ...toolkit, tools: [filtering] }
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [selected],
        onToolkitsChange,
        disabledContextTools: ['get_repository_file_tree'],
        onDisabledContextToolsChange,
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, standard))

    expect(onDisabledContextToolsChange).toHaveBeenCalledWith([])
    expect(onToolkitsChange).toHaveBeenCalledWith([])
  })

  it('drops a copy stored in the toolkit list when unticking with a datasource attached', () => {
    const tree = makeTool('get_repository_file_tree')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('codebase', [tree, other])
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [tree, other] }],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, tree))

    expect(onDisabledContextToolsChange).toHaveBeenCalledWith(['get_repository_file_tree'])
    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    expect(onToolkitsChange).toHaveBeenCalledWith([{ ...toolkit, tools: [other] }])
  })

  it('does not touch the toolkit list when no copy of the tool is stored there', () => {
    const tree = makeTool('get_repository_file_tree')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('codebase', [tree, other])
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [other] }],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange: vi.fn(),
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, tree))

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })

  it('drops the stored copy and the selected pair in a single update when re-enabling', () => {
    const standard = makeTool('get_repository_file_tree')
    const filtering = makeTool('get_repository_file_tree_v2')
    const toolkit = makeToolkit('codebase', [standard, filtering])
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [standard, filtering] }],
        onToolkitsChange,
        disabledContextTools: ['get_repository_file_tree'],
        onDisabledContextToolsChange: vi.fn(),
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, standard))

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    expect(onToolkitsChange).toHaveBeenCalledWith([])
  })
})

describe('toggleAllTools with default tools tracked in the deselected list', () => {
  it('select-all drops stored copies of tools tracked in the deselected list', () => {
    const tree = makeTool('get_repository_file_tree')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('codebase', [tree, other])
    const onToolkitsChange = vi.fn()
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [tree] }],
        onToolkitsChange,
        disabledContextTools: ['get_repository_file_tree'],
        onDisabledContextToolsChange,
      })
    )

    act(() =>
      result.current.toggleAllTools(toolkit, false, [tree, other], ['get_repository_file_tree'])
    )

    expect(onToolkitsChange).toHaveBeenCalledWith([{ ...toolkit, tools: [other] }])
    expect(onDisabledContextToolsChange).toHaveBeenCalledWith([])
  })
})

describe('toggleToolAndSyncDefaults', () => {
  let onToolkitsChange: Mock

  beforeEach(() => {
    onToolkitsChange = vi.fn()
  })

  it('selecting the "with filtering" variant deselects its default-tool pair', () => {
    const standard = makeTool('search_code_repo')
    standard.label = 'Search Code'
    const filtering = makeTool('search_code_repo_v2')
    filtering.label = 'Search Code with filtering (Experimental)'
    const toolkit = makeToolkit('codebase', [standard, filtering])
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
      })
    )

    act(() => result.current.toggleToolAndSyncDefaults(toolkit, filtering, false))

    expect(onDisabledContextToolsChange).toHaveBeenCalledWith(['search_code_repo'])
  })

  it('does not touch disabledContextTools for a tool with no default pair', () => {
    const tool = makeTool('search_jira')
    const toolkit = makeToolkit('jira', [tool])
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
      })
    )

    act(() => result.current.toggleToolAndSyncDefaults(toolkit, tool, false))

    expect(onDisabledContextToolsChange).not.toHaveBeenCalled()
  })
})

describe('toggleAllTools with default datasource tools', () => {
  const tree = makeTool('get_repository_file_tree')
  const treeV2 = makeTool('get_repository_file_tree_v2')
  const search = makeTool('search_code_repo')
  const readFiles = makeTool('read_files')
  const toolkit = makeToolkit('codebase', [tree, treeV2, search, readFiles])
  const attachedDefaults = ['get_repository_file_tree', 'search_code_repo']

  it('select all stores only regular tools and re-enables the attached defaults', () => {
    const onToolkitsChange = vi.fn()
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [treeV2] }],
        onToolkitsChange,
        disabledContextTools: attachedDefaults,
        onDisabledContextToolsChange,
      })
    )

    act(() =>
      result.current.toggleAllTools(toolkit, false, [tree, search, readFiles], attachedDefaults)
    )

    expect(onToolkitsChange).toHaveBeenCalledWith([
      { ...toolkit, tools: [readFiles], settings: undefined },
    ])
    expect(onDisabledContextToolsChange).toHaveBeenCalledWith([])
  })

  it('unselect all clears regular tools and deselects the attached defaults', () => {
    const onToolkitsChange = vi.fn()
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [{ ...toolkit, tools: [readFiles] }],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
      })
    )

    act(() =>
      result.current.toggleAllTools(toolkit, true, [tree, search, readFiles], attachedDefaults)
    )

    expect(onToolkitsChange).toHaveBeenCalledWith([])
    expect(onDisabledContextToolsChange).toHaveBeenCalledWith(attachedDefaults)
  })
})

describe('useToolkitSelection — Smart Tools mode', () => {
  let onToolkitsChange: Mock

  beforeEach(() => {
    onToolkitsChange = vi.fn()
  })

  // Scenario 4: OFF-mode characterization. Locks the manual-selection baseline.
  it('Scenario 4: preserves manual selection behavior when smart mode is OFF', () => {
    const tool = makeTool('search_tool')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('search', [tool, other])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [], onToolkitsChange, smartToolsEnabled: false })
    )

    act(() => result.current.toggleMultiTool(toolkit, tool))
    expect(onToolkitsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ toolkit: 'search', tools: [tool] }),
    ])

    act(() => result.current.toggleAllTools(toolkit, false))
    expect(onToolkitsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ toolkit: 'search', tools: [tool, other] }),
    ])
  })

  it('toggles normally when smartToolsEnabled is false', () => {
    const tool = makeTool('search_tool')
    const toolkit = makeToolkit('search', [tool])
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: [], onToolkitsChange, smartToolsEnabled: false })
    )

    act(() => result.current.toggleSingleTool(toolkit, tool))
    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
  })

  it('does not mutate selected toolkits through UI actions in smart mode', () => {
    const tool = makeTool('search_tool')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('search', [tool, other])
    const selected = [makeToolkit('search', [tool])]
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: selected, onToolkitsChange, smartToolsEnabled: true })
    )

    act(() => result.current.toggleSingleTool(toolkit, tool))
    act(() => result.current.toggleMultiTool(toolkit, other))
    act(() => result.current.toggleAllTools(toolkit, false))
    act(() => result.current.toggleAllTools(toolkit, true))
    act(() => result.current.updateToolkitAutoLookup(toolkit, true))
    act(() => result.current.updateToolAutoLookup(toolkit, tool, true))

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })

  it('settings re-sync leaves tool membership unchanged in smart mode', () => {
    const tool = makeTool('search_tool')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('search', [tool, other])
    const selected = [makeToolkit('search', [tool])]
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: selected, onToolkitsChange, smartToolsEnabled: true })
    )

    act(() => result.current.updateToolkitSetting(toolkit, undefined))

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    const [next] = onToolkitsChange.mock.calls[0]
    expect(next.map((tk: AssistantToolkit) => tk.tools.map((t: Tool) => t.name))).toEqual([
      ['search_tool'],
    ])
  })
})

describe('useToolkitSelection — default-tool toggles in Smart Tools mode', () => {
  it('toggleDefaultTool and toggleToolAndSyncDefaults write nothing when Smart Tools is on', () => {
    const standard = makeTool('get_repository_file_tree')
    const filtering = makeTool('get_repository_file_tree_v2')
    const toolkit = makeToolkit('codebase', [standard, filtering])
    const onToolkitsChange = vi.fn()
    const onDisabledContextToolsChange = vi.fn()
    const { result } = renderHook(() =>
      useToolkitSelection({
        selectedToolkits: [makeToolkit('codebase', [standard])],
        onToolkitsChange,
        disabledContextTools: [],
        onDisabledContextToolsChange,
        smartToolsEnabled: true,
      })
    )

    act(() => result.current.toggleDefaultTool(toolkit, standard))
    act(() => result.current.toggleToolAndSyncDefaults(toolkit, filtering, false))
    act(() => result.current.toggleToolAndSyncDefaults(toolkit, filtering, true))

    expect(onToolkitsChange).not.toHaveBeenCalled()
    expect(onDisabledContextToolsChange).not.toHaveBeenCalled()
  })
})

describe('useToolkitSelection — Smart Tools switched on after mount (CR-001)', () => {
  it('auto-lookup writes are no-ops once Smart Tools turns on without a toolkit change', () => {
    const onToolkitsChange = vi.fn()
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('jira', [tool])
    // Same array reference across renders, so only smartToolsEnabled changes.
    const selected = [makeToolkit('jira', [tool])]
    const { result, rerender } = renderHook(
      ({ smart }: { smart: boolean }) =>
        useToolkitSelection({
          selectedToolkits: selected,
          onToolkitsChange,
          smartToolsEnabled: smart,
        }),
      { initialProps: { smart: false } }
    )

    rerender({ smart: true })
    act(() => result.current.updateToolkitAutoLookup(toolkit, true))
    act(() => result.current.updateToolAutoLookup(toolkit, tool, true))

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })
})

describe('useToolkitSelection — integration pins while Smart Tools is on (CR-003)', () => {
  it('applies a pinned integration without recording an auto-lookup decision', () => {
    const onToolkitsChange = vi.fn()
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('jira', [tool])
    const selected = [makeToolkit('jira', [tool])]
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: selected, onToolkitsChange, smartToolsEnabled: true })
    )
    const pin = { id: 'int-1' } as never

    act(() => result.current.updateToolkitSetting(toolkit, pin, { recordAutoLookup: true }))
    act(() => result.current.updateToolSetting(toolkit, tool, pin, { recordAutoLookup: true }))

    expect(onToolkitsChange).toHaveBeenCalledTimes(2)
    const [toolkitNext] = onToolkitsChange.mock.calls[0]
    expect(toolkitNext[0].settings).toEqual(pin)
    expect(toolkitNext[0].auto_credentials_lookup).toBeUndefined()
    const [toolNext] = onToolkitsChange.mock.calls[1]
    expect(toolNext[0].tools[0].settings).toEqual(pin)
    expect(toolNext[0].tools[0].auto_credentials_lookup).toBeUndefined()
  })

  it('does not touch a tool that is not selected (CR-001)', () => {
    const onToolkitsChange = vi.fn()
    const selectedTool = makeTool('generic_jira_tool')
    const otherTool = makeTool('other_tool')
    const toolkit = makeToolkit('jira', [selectedTool, otherTool])
    const selected = [makeToolkit('jira', [selectedTool])]
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: selected, onToolkitsChange, smartToolsEnabled: true })
    )

    act(() => result.current.updateToolSetting(toolkit, otherTool, { id: 'int-1' } as never))

    expect(onToolkitsChange).not.toHaveBeenCalled()
  })

  it('still lets a settings re-sync refresh credentials without recording a decision', () => {
    const onToolkitsChange = vi.fn()
    const tool = makeTool('generic_jira_tool')
    const toolkit = makeToolkit('jira', [tool])
    const selected = [makeToolkit('jira', [tool])]
    const { result } = renderHook(() =>
      useToolkitSelection({ selectedToolkits: selected, onToolkitsChange, smartToolsEnabled: true })
    )

    act(() => result.current.updateToolkitSetting(toolkit, { id: 'int-1' } as never))

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    const [next] = onToolkitsChange.mock.calls[0]
    expect(next[0].auto_credentials_lookup).toBeUndefined()
  })
})

describe('useToolkitSelection — Smart Tools turned on then off without saving', () => {
  it('restores editable controls and leaves the prior selection intact', () => {
    const onToolkitsChange = vi.fn()
    const tool = makeTool('search_tool')
    const other = makeTool('other_tool')
    const toolkit = makeToolkit('search', [tool, other])
    const selected = [makeToolkit('search', [tool])]
    const { result, rerender } = renderHook(
      ({ smart }) =>
        useToolkitSelection({
          selectedToolkits: selected,
          onToolkitsChange,
          smartToolsEnabled: smart,
        }),
      { initialProps: { smart: false } }
    )

    rerender({ smart: true })
    act(() => result.current.toggleMultiTool(toolkit, other))
    act(() => result.current.toggleAllTools(toolkit, false))
    expect(onToolkitsChange).not.toHaveBeenCalled()
    expect(selected[0].tools).toEqual([tool])

    rerender({ smart: false })
    act(() => result.current.toggleMultiTool(toolkit, other))

    expect(onToolkitsChange).toHaveBeenCalledTimes(1)
    expect(onToolkitsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ toolkit: 'search', tools: [tool, other] }),
    ])
  })
})
