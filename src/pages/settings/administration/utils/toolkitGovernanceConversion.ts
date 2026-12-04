// src/pages/settings/administration/utils/toolkitGovernanceConversion.ts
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

import { AssistantToolkit } from '@/types/entity/assistant'
import { ToolkitGovernancePolicy } from '@/types/entity/toolkitGovernance'

export const policyToSelectedToolkits = (
  policy: ToolkitGovernancePolicy,
  catalog: AssistantToolkit[]
): AssistantToolkit[] => {
  const entryByToolkit = new Map(policy.approved_toolkits.map((entry) => [entry.toolkit, entry]))

  return catalog.reduce<AssistantToolkit[]>((selected, catalogToolkit) => {
    const entry = entryByToolkit.get(catalogToolkit.toolkit)
    if (!entry) return selected

    if (!entry.tools || entry.tools.length === 0) {
      selected.push(catalogToolkit)
      return selected
    }

    const approvedNames = new Set(entry.tools)
    selected.push({
      ...catalogToolkit,
      tools: catalogToolkit.tools.filter((tool) => approvedNames.has(tool.name)),
    })
    return selected
  }, [])
}

/** Toolkits approved by an explicit tool list, as opposed to toolkit-wide (future tools included). */
export const getExplicitToolkits = (policy: ToolkitGovernancePolicy): Set<string> =>
  new Set(
    policy.approved_toolkits
      .filter((entry) => entry.tools && entry.tools.length > 0)
      .map((entry) => entry.toolkit)
  )

/**
 * `explicitToolkits` keeps a toolkit approved by a list on that list even when the list happens
 * to cover every current tool, so saving never silently widens it to future tools.
 */
export const selectedToolkitsToPolicy = (
  selectedToolkits: AssistantToolkit[],
  catalog: AssistantToolkit[],
  explicitToolkits: ReadonlySet<string>
): ToolkitGovernancePolicy => {
  const catalogByToolkit = new Map(catalog.map((tk) => [tk.toolkit, tk]))

  const approved_toolkits = selectedToolkits.reduce<ToolkitGovernancePolicy['approved_toolkits']>(
    (entries, selected) => {
      if (selected.tools.length === 0) return entries

      const catalogToolkit = catalogByToolkit.get(selected.toolkit)
      const isToolkitWide =
        !!catalogToolkit &&
        selected.tools.length === catalogToolkit.tools.length &&
        !explicitToolkits.has(selected.toolkit)

      entries.push({
        toolkit: selected.toolkit,
        tools: isToolkitWide ? null : selected.tools.map((tool) => tool.name),
      })
      return entries
    },
    []
  )

  return { approved_toolkits }
}
