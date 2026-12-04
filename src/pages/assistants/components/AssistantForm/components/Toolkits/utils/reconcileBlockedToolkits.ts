// src/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits.ts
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

import { TOOLKITS } from '@/constants/assistants'
import { AssistantToolkit } from '@/types/entity/assistant'

export interface ReconciledToolkits {
  toolkits: AssistantToolkit[]
  blockedReasons: Map<string, string>
}

const toolBlockKey = (toolkitId: string, toolName: string) => `${toolkitId}::${toolName}`

/**
 * A toolkit/tool an assistant already has saved can disappear from the (policy-filtered) catalog
 * once it's no longer approved. Without this, it would silently vanish from the tree instead of
 * showing as blocked — this reconstructs the backend's own message format so the reason is exact
 * without an extra round-trip.
 */
export const reconcileBlockedToolkits = (
  catalogToolkits: AssistantToolkit[],
  selectedToolkits: AssistantToolkit[]
): ReconciledToolkits => {
  const catalogByToolkit = new Map(catalogToolkits.map((tk) => [tk.toolkit, tk]))
  const blockedReasons = new Map<string, string>()
  const merged = [...catalogToolkits]

  selectedToolkits.forEach((selected) => {
    const catalogToolkit = catalogByToolkit.get(selected.toolkit)

    if (!catalogToolkit) {
      blockedReasons.set(
        selected.toolkit,
        `Toolkit '${selected.toolkit}' is not approved by platform policy.`
      )
      merged.push(selected)
      return
    }

    // Individual plugin tools are fetched per integration (PluginToolkit's getPluginTools), never
    // listed in the catalog's Plugin entry, so a tool-level check would flag every one of them.
    if (selected.toolkit === TOOLKITS.Plugin) return

    const catalogToolNames = new Set(catalogToolkit.tools.map((tool) => tool.name))
    const missingTools = selected.tools.filter((tool) => !catalogToolNames.has(tool.name))
    if (missingTools.length === 0) return

    missingTools.forEach((tool) => {
      blockedReasons.set(
        toolBlockKey(selected.toolkit, tool.name),
        `Tool '${tool.name}' in toolkit '${selected.toolkit}' is not approved by platform policy.`
      )
    })

    const mergedIndex = merged.findIndex((tk) => tk.toolkit === selected.toolkit)
    merged[mergedIndex] = {
      ...merged[mergedIndex],
      tools: [...merged[mergedIndex].tools, ...missingTools],
    }
  })

  return { toolkits: merged, blockedReasons }
}

/** Omit `toolName` to check the toolkit-level key; pass it to check the tool-level key. */
export const getBlockedReason = (
  blockedReasons: Map<string, string>,
  toolkitId: string,
  toolName?: string
): string | undefined =>
  toolName ? blockedReasons.get(toolBlockKey(toolkitId, toolName)) : blockedReasons.get(toolkitId)

export interface PolicyBlockedItem {
  toolkitId: string
  toolkitLabel: string
  toolName?: string
  toolLabel?: string
  reason: string
  // Whether "Remove Blocked & Save" can strip this item automatically. Defaults to true when
  // omitted — every caller except the workflow editor's standalone-tool-node case leaves it
  // unset, since all of their blocked items are safe to strip from a flat toolkits array.
  fixable?: boolean
}

/**
 * Flattens `blockedReasons` into a display-ready list, one entry per blocked toolkit or
 * tool. A toolkit-level block supersedes its tools' own entries — the whole toolkit is
 * already gone, so per-tool reasons would be redundant.
 */
export const collectBlockedPolicyItems = (
  blockedReasons: Map<string, string>,
  selectedToolkits: AssistantToolkit[]
): PolicyBlockedItem[] => {
  const items: PolicyBlockedItem[] = []

  selectedToolkits.forEach((toolkit) => {
    const toolkitReason = getBlockedReason(blockedReasons, toolkit.toolkit)
    if (toolkitReason) {
      items.push({
        toolkitId: toolkit.toolkit,
        toolkitLabel: toolkit.label || toolkit.toolkit,
        reason: toolkitReason,
      })
      return
    }

    toolkit.tools.forEach((tool) => {
      const toolReason = getBlockedReason(blockedReasons, toolkit.toolkit, tool.name)
      if (!toolReason) return
      items.push({
        toolkitId: toolkit.toolkit,
        toolkitLabel: toolkit.label || toolkit.toolkit,
        toolName: tool.name,
        toolLabel: tool.label || tool.name,
        reason: toolReason,
      })
    })
  })

  return items
}

/**
 * Removes every blocked toolkit/tool named in `blockedItems` from `toolkits`. A toolkit
 * left with no tools after stripping is dropped entirely — an internal toolkit with
 * nothing selected has no reason to stay in the list. Toolkits not referenced by
 * `blockedItems` (including external ones, which policy never covers) pass through
 * untouched.
 */
export const stripBlockedToolkits = (
  toolkits: AssistantToolkit[],
  blockedItems: PolicyBlockedItem[]
): AssistantToolkit[] => {
  const blockedToolkitIds = new Set(
    blockedItems.filter((item) => !item.toolName).map((item) => item.toolkitId)
  )
  const blockedToolKeys = new Set(
    blockedItems
      .filter((item) => item.toolName)
      .map((item) => toolBlockKey(item.toolkitId, item.toolName!))
  )

  if (blockedToolkitIds.size === 0 && blockedToolKeys.size === 0) return toolkits

  return toolkits
    .filter((toolkit) => !blockedToolkitIds.has(toolkit.toolkit))
    .map((toolkit) => {
      if (
        !toolkit.tools.some((tool) => blockedToolKeys.has(toolBlockKey(toolkit.toolkit, tool.name)))
      )
        return toolkit

      return {
        ...toolkit,
        tools: toolkit.tools.filter(
          (tool) => !blockedToolKeys.has(toolBlockKey(toolkit.toolkit, tool.name))
        ),
      }
    })
    .filter((toolkit) => toolkit.tools.length > 0)
}
