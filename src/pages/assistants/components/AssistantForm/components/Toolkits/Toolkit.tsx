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

import { useContext } from 'react'

import { Checkbox } from '@/components/form/Checkbox'
import StatusBadge, { StatusEnum } from '@/components/StatusBadge'
import TooltipButton from '@/components/TooltipButton'
import type { SettingUpdateOptions } from '@/hooks/useToolkitSelection'
import { WorkflowContext } from '@/pages/workflows/editor/hooks/useWorkflowContext'
import { AssistantContext, AssistantToolkit, Tool } from '@/types/entity/assistant'
import { Setting } from '@/types/entity/setting'
import {
  isDefaultToolContextAttached,
  getBulkSelectableTools,
  isDefaultToolName,
} from '@/utils/defaultDatasourceTools'
import { getCredentialType } from '@/utils/settings'
import { highlightText } from '@/utils/textUtils'
import { isAutoLookupEnabled } from '@/utils/toolkit'
import { cn } from '@/utils/utils'

import { AutoCredentialsSwitch } from './AutoCredentialsSwitch'
import { IntegrationSelectDropdown } from './IntegrationSelectDropdown'
import IntegrationSelector from './IntegrationSelector'
import ToolkitIcon from '../../../ToolkitIcon'

export interface DefaultToolsState {
  context: AssistantContext[]
  disabledContextTools: string[]
  toggleDefaultTool: (toolkit: AssistantToolkit, tool: Tool) => void
}

interface ToolkitProps {
  toolkit: AssistantToolkit
  selectedToolkits: AssistantToolkit[]
  settings: Record<string, Setting[]>
  toggleTool: (toolkit: AssistantToolkit, tool: Tool) => void
  toggleAllTools: (
    toolkit: AssistantToolkit,
    allToolsSelected: boolean,
    bulkTools?: Tool[],
    deselectListNames?: string[]
  ) => void
  updateToolSetting: (
    toolkit: AssistantToolkit,
    tool: Tool,
    setting?: Setting,
    options?: SettingUpdateOptions
  ) => void
  updateToolkitSetting: (
    toolkit: AssistantToolkit,
    setting?: Setting,
    options?: SettingUpdateOptions
  ) => void
  updateToolkitAutoLookup?: (toolkit: AssistantToolkit, enabled: boolean) => void
  updateToolAutoLookup?: (toolkit: AssistantToolkit, tool: Tool, enabled: boolean) => void
  singleToolSelection?: boolean
  /** Smart Tools is on: tool picks and auto-lookup are shown but cannot be changed. */
  smartToolsEnabled?: boolean
  onAddSettingClick: (credentialType: string) => void
  searchQuery?: string
  isChatConfig?: boolean
  hideCredentialAffordances?: boolean
  getBlockedReason?: (toolkitId: string, toolName?: string) => string | undefined
  defaultTools?: DefaultToolsState
}

const Toolkit = ({
  toolkit,
  selectedToolkits,
  settings,
  toggleTool,
  toggleAllTools,
  updateToolSetting,
  updateToolkitSetting,
  updateToolkitAutoLookup,
  updateToolAutoLookup,
  singleToolSelection = false,
  smartToolsEnabled = false,
  onAddSettingClick,
  searchQuery = '',
  isChatConfig: _isChatConfig,
  hideCredentialAffordances = false,
  getBlockedReason,
  defaultTools,
}: ToolkitProps) => {
  const workflowContext = useContext(WorkflowContext)

  const selectedToolkit = selectedToolkits.find(
    (selectedToolkit) => selectedToolkit.toolkit === toolkit.toolkit
  )
  // Without defaultTools (ToolSelector, SkillForm) default tools behave like any other tool.
  // Attached datasource: default tool state is in disabledContextTools; otherwise in toolkits.
  const usesDeselectedList = (toolName: string) =>
    isDefaultToolName(toolName) &&
    !!defaultTools &&
    isDefaultToolContextAttached(toolName, defaultTools.context)

  const isToolSelected = (tool: Tool) => {
    if (usesDeselectedList(tool.name)) {
      return !(defaultTools?.disabledContextTools ?? []).includes(tool.name)
    }

    return !!selectedToolkit?.tools.find((selectedTool) => tool.name === selectedTool.name)
  }

  const toolkitSettingsOptions = settings[getCredentialType(toolkit.toolkit)]

  // Only forms that model default datasource tools restrict what "Select all" acts on; everywhere
  // else the bulk set is the whole toolkit.
  const bulkTools = defaultTools !== undefined ? getBulkSelectableTools(toolkit) : undefined
  const deselectListNames = (bulkTools ?? [])
    .filter((tool) => usesDeselectedList(tool.name))
    .map((tool) => tool.name)
  const bulkScope = bulkTools ?? toolkit.tools
  const allToolsSelected = bulkScope.length > 0 && bulkScope.every((tool) => isToolSelected(tool))
  const someToolsSelected = !allToolsSelected && bulkScope.some((tool) => isToolSelected(tool))

  const getToolFieldData = (toolName: string): { error?: string; onChange: () => void } | null => {
    if (!workflowContext || !selectedToolkit) return null
    const toolExists = selectedToolkit.tools.some((t) => t.name === toolName)
    if (!toolExists) return null

    const issue = workflowContext.getToolIssue({
      toolkit: toolkit.toolkit,
      tool: toolName,
      path: 'tools',
    })
    if (!issue) return null

    return { error: issue.fieldError, onChange: issue.onChange }
  }

  const getToolkitFieldData = (): { error?: string; onChange: () => void } | null => {
    if (!workflowContext || !selectedToolkit) return null

    const issue = workflowContext.getToolIssue({
      toolkit: toolkit.toolkit,
      path: 'tools',
    })
    if (!issue) return null

    return { error: issue.fieldError, onChange: issue.onChange }
  }

  const markAllToolIssuesDirty = () => {
    if (!workflowContext?.getToolIssue || !selectedToolkit) return

    toolkit.tools.forEach((tool) => {
      const integrationField = getToolFieldData(tool.name)
      integrationField?.onChange()
    })
  }

  // Derive the toggles from the form data instead of keeping them in local state: the form mounts
  // before the assistant's toolkits arrive, so a state initialised once would stay on its initial
  // value and a saved "lookup off" would keep showing as enabled. A pinned integration decides on
  // its own — see isAutoLookupEnabled.
  const toolkitAutoMode = isAutoLookupEnabled(selectedToolkit)

  const isToolAutoMode = (toolName: string) =>
    isAutoLookupEnabled(selectedToolkit?.tools.find((t) => t.name === toolName))

  const handleToolAutoModeChange = (toolName: string, isAuto: boolean) => {
    const tool = toolkit.tools.find((t) => t.name === toolName)!
    // Single update: it stores the decision and, when enabling lookup, clears the pinned
    // integration in the same pass. Two calls would rebuild the list from one snapshot and the
    // second would revert the first.
    updateToolAutoLookup?.(toolkit, tool, isAuto)
  }

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="h-[86px] flex items-center gap-4 px-6 bg-surface-base-chat border-b border-border-structural max-sm:px-4">
        <div className="flex justify-center items-center size-8 min-w-8 rounded-lg bg-accordion-icon-bg border border-border-specific-icon-outline">
          <ToolkitIcon toolkitType={toolkit.toolkit} />
        </div>
        <div className="flex flex-col">
          <h2 className="font-medium text-text-primary">{toolkit.label || toolkit.toolkit}</h2>
        </div>
      </div>

      {/* Narrow screens stack the integration selector below the tools list. */}
      <div className="flex gap-6 p-6 w-full max-md:flex-col max-sm:p-4">
        {/* Left: tools list */}
        <div className="flex flex-col gap-4 flex-1 min-w-0">
          <h3 className="text-xs text-text-tertiary overflow-hidden overflow-ellipsis text-nowrap">
            Features to use
          </h3>
          {!singleToolSelection && (
            <>
              <Checkbox
                label="Select all"
                hint="Select all tools"
                checked={allToolsSelected}
                mixed={someToolsSelected}
                id={toolkit.toolkit}
                disabled={smartToolsEnabled}
                onChange={() => {
                  toggleAllTools(toolkit, allToolsSelected, bulkTools, deselectListNames)
                  markAllToolIssuesDirty()
                }}
              />
              <hr className="border-border-structural" />
            </>
          )}
          {toolkit.tools.map((tool) => {
            const integrationField = getToolFieldData(tool.name)
            const description = tool.user_description ?? tool.description
            const lastSpaceIdx = description ? tool.label.lastIndexOf(' ') : -1
            let toolLabel: React.ReactNode
            if (!description) {
              toolLabel = highlightText(tool.label, searchQuery)
            } else if (lastSpaceIdx === -1) {
              toolLabel = (
                <span className="whitespace-nowrap">
                  {highlightText(tool.label, searchQuery)}
                  <TooltipButton className="inline-block align-middle ml-2" content={description} />
                </span>
              )
            } else {
              toolLabel = (
                <>
                  {highlightText(tool.label.slice(0, lastSpaceIdx), searchQuery)}{' '}
                  <span className="whitespace-nowrap">
                    {highlightText(tool.label.slice(lastSpaceIdx + 1), searchQuery)}
                    <TooltipButton
                      className="inline-block align-middle ml-2"
                      content={description}
                    />
                  </span>
                </>
              )
            }
            const showIntegration =
              isToolSelected(tool) &&
              tool.settings_config &&
              !toolkit.is_external &&
              !hideCredentialAffordances
            const toolValue = selectedToolkit?.tools.find((tl) => tool.name === tl.name)?.settings
            const isAutoMode = isToolAutoMode(tool.name)
            const blockedReason = getBlockedReason?.(toolkit.toolkit, tool.name)

            return (
              <div key={tool.name} className="flex flex-col gap-3">
                <div className="flex items-center gap-4">
                  <div className="min-w-0">
                    <Checkbox
                      label={toolLabel}
                      checked={isToolSelected(tool)}
                      disabled={smartToolsEnabled}
                      onChange={() => {
                        if (defaultTools && usesDeselectedList(tool.name)) {
                          defaultTools.toggleDefaultTool(toolkit, tool)
                        } else {
                          toggleTool(toolkit, tool)
                        }
                        integrationField?.onChange()
                      }}
                    />
                  </div>
                  {blockedReason && (
                    <StatusBadge
                      status={StatusEnum.Warning}
                      text="Blocked by policy"
                      showDot={false}
                    />
                  )}
                </div>
                {/* Shown regardless of the author's own integrations: the toggle is about looking
                    credentials up per consuming user, which does not depend on what the author
                    happens to have. */}
                {showIntegration && (
                  <AutoCredentialsSwitch
                    isAutoMode={isAutoMode}
                    disabled={smartToolsEnabled}
                    onChange={(auto) => handleToolAutoModeChange(tool.name, auto)}
                  />
                )}
                {showIntegration && (
                  <IntegrationSelectDropdown
                    isAutoMode={isAutoMode}
                    value={toolValue}
                    settingsDefinitions={settings[getCredentialType(tool.name)]}
                    onAddSettingClick={() => onAddSettingClick(getCredentialType(tool.name))}
                    onChange={(setting) => {
                      // This surface shows the switch, so a pick or a clear here settles the
                      // automatic-lookup question for the slot.
                      updateToolSetting(toolkit, tool, setting, { recordAutoLookup: true })
                      integrationField?.onChange()
                    }}
                    error={integrationField?.error}
                  />
                )}
              </div>
            )
          })}
        </div>

        {/* Right: integration selector (always reserved to keep left column width stable) */}
        <div
          className={cn(
            'shrink-0',
            selectedToolkit &&
              toolkit.settings_config &&
              !toolkit.is_external &&
              toolkitSettingsOptions?.length
              ? 'w-80'
              : 'min-w-[50px] max-w-[180px]',
            'max-md:w-full max-md:max-w-full max-md:empty:hidden'
          )}
        >
          {toolkit.settings_config &&
            selectedToolkit &&
            !toolkit.is_external &&
            !hideCredentialAffordances &&
            (() => {
              const field = getToolkitFieldData()
              return (
                <div>
                  <div
                    className={cn(
                      'flex flex-col',
                      toolkitSettingsOptions?.length
                        ? cn('justify-between', toolkitAutoMode ? 'h-[50px]' : 'h-[90px]')
                        : 'gap-2'
                    )}
                  >
                    <span className="font-geist-mono text-xs text-text-tertiary">Integrations</span>
                    <IntegrationSelector
                      value={selectedToolkit.settings}
                      tooltipPosition="left"
                      settingsDefinitions={toolkitSettingsOptions}
                      showAutoCredentials
                      autoCredentialsDisabled={smartToolsEnabled}
                      onAddSettingClick={() =>
                        onAddSettingClick(getCredentialType(toolkit.toolkit))
                      }
                      onChange={(setting) => {
                        updateToolkitSetting(toolkit, setting, { recordAutoLookup: true })
                        field?.onChange()
                      }}
                      autoMode={toolkitAutoMode}
                      onAutoModeChange={(auto) => updateToolkitAutoLookup?.(toolkit, auto)}
                      error={field?.error}
                    />
                  </div>
                </div>
              )
            })()}
        </div>
      </div>
    </div>
  )
}

export default Toolkit
