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

import { useRef } from 'react'

import StatusBadge, { StatusEnum } from '@/components/StatusBadge'
import { TOOLKITS } from '@/constants/assistants'
import { useIsTruncated } from '@/hooks/useIsTruncated'
import { AssistantContext, AssistantToolkit } from '@/types/entity/assistant'
import { MCPServerDetails } from '@/types/entity/mcp'
import { isDefaultToolContextAttached, isDefaultToolName } from '@/utils/defaultDatasourceTools'
import { cn } from '@/utils/utils'

import ToolkitIcon from '../../../ToolkitIcon'

interface ToolkitHeaderProps {
  toolkit: AssistantToolkit
  selectedToolkits?: AssistantToolkit[]
  mcpServers?: MCPServerDetails[]
  singleToolSelection?: boolean
  getBlockedReason?: (toolkitId: string) => string | undefined
  context?: AssistantContext[]
  disabledContextTools?: string[]
}

const ToolkitHeader = ({
  toolkit: tk,
  selectedToolkits,
  mcpServers,
  singleToolSelection = false,
  getBlockedReason,
  context,
  disabledContextTools,
}: ToolkitHeaderProps) => {
  const storedTools = selectedToolkits?.find(
    (selectedTk) => selectedTk.toolkit === tk.toolkit
  )?.tools

  // Default tools with a matching datasource attached are tracked by `disabledContextTools`
  // (selected unless deselected), not by the toolkit list — count them from there.
  const usesDeselectedList = (toolName: string) =>
    isDefaultToolName(toolName) && isDefaultToolContextAttached(toolName, context)

  const selectedTools = [
    ...(storedTools ?? []).filter((tool) => !usesDeselectedList(tool.name)),
    ...tk.tools.filter(
      (tool) => usesDeselectedList(tool.name) && !(disabledContextTools ?? []).includes(tool.name)
    ),
  ]

  const hasEnabledTools = !!selectedTools?.length
  const isPluginToolkit = tk.toolkit === TOOLKITS.Plugin

  const getToolsDescription = () => {
    if (singleToolSelection) return hasEnabledTools ? 'A tool is selected' : 'Not selected'
    if (!hasEnabledTools) return 'No tools selected'
    if (isPluginToolkit) return `${selectedTools.length} tools selected`
    return `${selectedTools.length} of ${tk.tools.length} tools selected`
  }

  const toolsDescription = getToolsDescription()

  const enabledServers = mcpServers?.reduce((acc, ms) => (ms.enabled ? acc + 1 : acc), 0) ?? 0

  const hasEnabledServers = enabledServers > 0

  const getMcpDescription = () => {
    if (!mcpServers) return null
    if (!hasEnabledServers) return 'No servers selected'
    return `${enabledServers} of ${mcpServers.length} servers selected`
  }

  const labelRef = useRef<HTMLHeadingElement>(null)
  const isTruncated = useIsTruncated(labelRef)
  const blockedReason = getBlockedReason?.(tk.toolkit)

  return (
    <div className="flex gap-4 min-w-0 transition group-hover/header:opacity-85">
      <div className="flex justify-center items-center size-8 min-w-8 rounded-lg bg-surface-interactive-active border border-border-specific-icon-outline">
        <ToolkitIcon toolkitType={tk.toolkit} />
      </div>
      <div className="flex flex-col gap-px text-text-primary min-w-0">
        <h2
          ref={labelRef}
          data-tooltip-id={isTruncated ? 'react-tooltip' : undefined}
          data-tooltip-content={isTruncated ? tk.label || tk.toolkit : undefined}
          className={cn('font-medium truncate', `assistant-form-toolkit-${tk.toolkit}`)}
        >
          {tk.label || tk.toolkit}
        </h2>
        <div
          className={cn(
            'text-xs text-text-quaternary',
            (hasEnabledTools || hasEnabledServers) && 'text-text-accent-status'
          )}
        >
          {selectedToolkits && toolsDescription}
          {mcpServers && getMcpDescription()}
        </div>
        {blockedReason && (
          <StatusBadge status={StatusEnum.Warning} text="Blocked by policy" showDot={false} />
        )}
      </div>
    </div>
  )
}
export default ToolkitHeader
