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
  collectBlockedPolicyItems,
  PolicyBlockedItem,
  reconcileBlockedToolkits,
  stripBlockedToolkits,
} from '@/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits'
import { AssistantToolkit } from '@/types/entity/assistant'
import { Setting } from '@/types/entity/setting'
import { AssistantTool, WorkflowConfiguration } from '@/types/workflowEditor/configuration'
import { getToolkitsFromConfiguration } from '@/utils/workflows'

export interface WorkflowFixableBlockedItem extends PolicyBlockedItem {
  assistantId: string
}

export interface WorkflowUnfixableBlockedItem extends PolicyBlockedItem {
  toolId: string
}

interface WorkflowToolMeta {
  id: string
  toolkit?: string
}

interface WorkflowAssistantToolMeta {
  name: string
  toolkit?: string
}

interface WorkflowAssistantMeta {
  id: string
  tools?: WorkflowAssistantToolMeta[]
}

/**
 * Sibling metadata from GET /workflows/id/{id} (outside yaml_config) that resolves a tool's real
 * toolkit name even for actors saved before `toolkit` was added to the config shape, or after
 * that toolkit was un-approved and dropped from the live catalog — same metadata
 * ToolForm.tsx/VirtualAssistantForm.tsx already thread through for display.
 */
export interface WorkflowPolicyMeta {
  tools?: WorkflowToolMeta[]
  assistants?: WorkflowAssistantMeta[]
}

const resolveAssistantTools = (
  tools: AssistantTool[],
  assistantId: string,
  meta?: WorkflowPolicyMeta
): AssistantTool[] => {
  const assistantMeta = meta?.assistants?.find((a) => a.id === assistantId)
  if (!assistantMeta?.tools?.length) return tools

  return tools.map((tool) => ({
    ...tool,
    toolkit: tool.toolkit ?? assistantMeta.tools?.find((t) => t.name === tool.name)?.toolkit,
  }))
}

const isInternal = (toolkit: AssistantToolkit) => !toolkit.is_external

/**
 * Resolves tools against the full catalog so provider (external) tools land in their real
 * toolkit rather than a synthetic one, then keeps only the internal toolkits — the only ones
 * policy covers, same as usePolicyErrorsModal's `internalSelected`.
 */
const getInternalSelection = (
  tools: AssistantTool[],
  catalog: AssistantToolkit[],
  settings: Record<string, Setting[]>
): AssistantToolkit[] => getToolkitsFromConfiguration(tools, catalog, settings).filter(isInternal)

export interface WorkflowPolicyBlockedItems {
  // Blocked because they live inside an assistant actor's tool list — safe to strip, same as
  // AssistantForm/SkillForm, since it only shrinks that actor's own tools array.
  fixable: WorkflowFixableBlockedItem[]
  // Blocked because they are a standalone Tool node, which one or more states reference by
  // tool_id. Auto-removing the node would orphan those states/edges, so these are surfaced for
  // the author to resolve manually on the canvas instead of being stripped.
  unfixable: WorkflowUnfixableBlockedItem[]
}

/**
 * Finds every policy-blocked tool across a workflow's assistant actors and standalone tool
 * actors. Reuses the same `getToolkitsFromConfiguration`/`reconcileBlockedToolkits` pipeline
 * already powering the assistant/skill forms so a tool missing from the (policy-filtered)
 * catalog is detected identically everywhere. `catalog` is the full catalog, external
 * toolkits included; provider tools are resolved against it and then left out of the check.
 */
export const collectWorkflowBlockedItems = (
  config: WorkflowConfiguration,
  catalog: AssistantToolkit[],
  settings: Record<string, Setting[]>,
  meta?: WorkflowPolicyMeta
): WorkflowPolicyBlockedItems => {
  const fixable: WorkflowFixableBlockedItem[] = []
  const unfixable: WorkflowUnfixableBlockedItem[] = []
  const internalCatalog = catalog.filter(isInternal)

  ;(config.assistants ?? []).forEach((assistant) => {
    if (!assistant.tools?.length) return

    const tools = resolveAssistantTools(assistant.tools, assistant.id, meta)
    const selected = getInternalSelection(tools, catalog, settings)
    const { blockedReasons } = reconcileBlockedToolkits(internalCatalog, selected)
    collectBlockedPolicyItems(blockedReasons, selected).forEach((item) => {
      fixable.push({ ...item, fixable: true, assistantId: assistant.id })
    })
  })
  ;(config.tools ?? []).forEach((toolConfig) => {
    // Mirrors ToolForm.tsx's own check: an MCP-backed tool node has no `tool` name to police.
    if (!toolConfig.tool || toolConfig.mcp_server) return

    const toolMeta = meta?.tools?.find((t) => t.id === toolConfig.id)
    const asTool: AssistantTool[] = [
      {
        name: toolConfig.tool,
        integration_alias: toolConfig.integration_alias,
        toolkit: toolConfig.toolkit ?? toolMeta?.toolkit,
      },
    ]
    const selected = getInternalSelection(asTool, catalog, settings)
    const { blockedReasons } = reconcileBlockedToolkits(internalCatalog, selected)
    collectBlockedPolicyItems(blockedReasons, selected).forEach((item) => {
      unfixable.push({ ...item, fixable: false, toolId: toolConfig.id })
    })
  })

  return { fixable, unfixable }
}

/**
 * Strips every fixable blocked item from the assistant actors that own them, converting the
 * sanitized toolkit tree back to the flat `tools` shape the workflow config saves (same mapping
 * AssistantTab.tsx uses when it writes a virtual assistant's toolkits back to its config).
 * Assistants with nothing blocked, and all standalone tool actors, pass through untouched.
 * Resolving against the full `catalog` keeps an assistant's provider and plugin tools in place.
 */
export const stripFixableBlockedItems = (
  config: WorkflowConfiguration,
  fixableItems: WorkflowFixableBlockedItem[],
  catalog: AssistantToolkit[],
  settings: Record<string, Setting[]>,
  meta?: WorkflowPolicyMeta
): WorkflowConfiguration => {
  if (fixableItems.length === 0) return config

  const itemsByAssistant = new Map<string, PolicyBlockedItem[]>()
  fixableItems.forEach((item) => {
    const list = itemsByAssistant.get(item.assistantId) ?? []
    list.push(item)
    itemsByAssistant.set(item.assistantId, list)
  })

  const assistants = (config.assistants ?? []).map((assistant) => {
    const blockedForAssistant = itemsByAssistant.get(assistant.id)
    if (!blockedForAssistant || !assistant.tools?.length) return assistant

    const resolvedTools = resolveAssistantTools(assistant.tools, assistant.id, meta)
    const selected = getToolkitsFromConfiguration(resolvedTools, catalog, settings)
    const sanitizedToolkits = stripBlockedToolkits(selected, blockedForAssistant)

    const tools: AssistantTool[] = sanitizedToolkits.flatMap((toolkit) =>
      toolkit.tools.map((tool) => ({
        name: tool.name,
        integration_alias: tool.settings?.alias ?? toolkit.settings?.alias,
        toolkit: toolkit.toolkit,
      }))
    )

    return { ...assistant, tools }
  })

  return { ...config, assistants }
}
