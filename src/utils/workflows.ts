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

import yaml from 'js-yaml'

import { TOOLKITS, ToolkitType } from '@/constants/assistants'
import { MCPServerDetails } from '@/types/entity'
import { AssistantToolkit } from '@/types/entity/assistant'
import { ConfigItem } from '@/types/entity/configuration'
import { Setting } from '@/types/entity/setting'
import { AssistantTool } from '@/types/workflowEditor'
import { SETTING_TYPE_USER } from '@/utils/settings'

import { applyToolkitSettings } from './toolkit'

export const getToolkitsFromConfiguration = (
  tools: AssistantTool[],
  availableToolkits: AssistantToolkit[],
  settings: Record<string, Setting[]>
): AssistantToolkit[] => {
  const toolsByToolkit = new Map<string, { toolName: string; integrationAlias?: string }[]>()

  // Builds a placeholder tool for a saved tool reference that no longer exists in the
  // catalog's tool list — either because its toolkit was dropped entirely, or because the
  // toolkit is still approved but no longer advertises this particular tool.
  const buildSyntheticTool = (toolData: { toolName: string; integrationAlias?: string }) => {
    const tool: any = {
      name: toolData.toolName,
      label: toolData.toolName,
      description: '',
      settings_config: false,
    }

    if (toolData.integrationAlias) {
      const allSettings = Object.values(settings).flat()
      const matchingSetting = allSettings.find(
        (setting) => setting.alias === toolData.integrationAlias
      )

      if (matchingSetting) {
        tool.settings = matchingSetting
      }
    }

    return tool
  }

  // Find which toolkit each tool belongs to by searching through available toolkits
  tools.forEach((configTool) => {
    let foundInToolkit = false

    // Search through all available toolkits to find which one contains this tool
    for (const availableToolkit of availableToolkits) {
      const foundTool = availableToolkit.tools.find((t) => t.name === configTool.name)

      if (foundTool) {
        // Group tools by their toolkit
        if (!toolsByToolkit.has(availableToolkit.toolkit)) {
          toolsByToolkit.set(availableToolkit.toolkit, [])
        }
        toolsByToolkit.get(availableToolkit.toolkit)?.push({
          toolName: configTool.name,
          integrationAlias: configTool.integration_alias,
        })
        foundInToolkit = true
        break // Found the toolkit, no need to search further
      }
    }

    // If tool not found in any toolkit, assign it to its own toolkit name when the backend
    // provided one (e.g. after that toolkit was un-approved and dropped from availableToolkits);
    // otherwise fall back to the generic 'Plugin' bucket.
    if (!foundInToolkit) {
      const fallbackToolkitName = configTool.toolkit || TOOLKITS.Plugin
      if (!toolsByToolkit.has(fallbackToolkitName)) {
        toolsByToolkit.set(fallbackToolkitName, [])
      }
      toolsByToolkit.get(fallbackToolkitName)?.push({
        toolName: configTool.name,
        integrationAlias: configTool.integration_alias,
      })
    }
  })

  // Build AssistantToolkit objects from available toolkits
  const selectedToolkits: AssistantToolkit[] = []

  toolsByToolkit.forEach((toolsData, toolkitName) => {
    const availableToolkit = availableToolkits.find((tk) => tk.toolkit === toolkitName)

    if (!availableToolkit) {
      // Toolkit could not be resolved from the catalog at all — either a generic Plugin
      // fallback, or a real toolkit name reported directly by the backend (e.g. unapproved
      // toolkit dropped entirely from availableToolkits).
      selectedToolkits.push({
        toolkit: toolkitName as ToolkitType,
        tools: toolsData.map(buildSyntheticTool),
        label: toolkitName === TOOLKITS.Plugin ? '' : toolkitName,
        settings_config: false,
        is_external: false,
      })
    } else {
      const matchedTools = availableToolkit.tools
        .filter((tool) => toolsData.some((td) => td.toolName === tool.name))
        .map((tool) => {
          const toolData = toolsData.find((td) => td.toolName === tool.name)
          const toolCopy = { ...tool }

          // For per-tool integrations only; toolkit-level integrations are handled below
          if (toolData?.integrationAlias && !availableToolkit.settings_config) {
            const allSettings = Object.values(settings).flat()
            const matchingSetting = allSettings.find(
              (setting) => setting.alias === toolData.integrationAlias
            )

            if (matchingSetting) {
              toolCopy.settings = matchingSetting
            }
          }

          return toolCopy
        })

      // The toolkit itself is still in the catalog, but it may no longer advertise every
      // tool it did when the workflow was saved (e.g. the tool was dropped from the toolkit).
      // Keep those as synthetic placeholders instead of silently dropping the whole toolkit.
      const orphanedToolData = toolsData.filter(
        (toolData) => !availableToolkit.tools.some((tool) => tool.name === toolData.toolName)
      )
      const selectedTools = [...matchedTools, ...orphanedToolData.map(buildSyntheticTool)]

      if (selectedTools.length > 0) {
        const allSettings = Object.values(settings).flat()
        const toolkitAlias = availableToolkit.settings_config
          ? toolsData[0]?.integrationAlias
          : undefined
        selectedToolkits.push({
          ...availableToolkit,
          tools: selectedTools,
          settings: toolkitAlias ? allSettings.find((s) => s.alias === toolkitAlias) : undefined,
        })
      }
    }
  })

  return selectedToolkits
}

/**
 * The `{name, integration_alias}` list the backend stores for the tools picked in a toolkit editor
 * (a workflow assistant's `tools`, a script step's `tool_access`). A tool without an alias
 * runs under the automatic lookup.
 */
export const getToolsFromToolkits = (toolkits: AssistantToolkit[] = []): AssistantTool[] =>
  toolkits.flatMap(
    (toolkit) =>
      toolkit.tools?.map((tool) => ({
        name: tool.name,
        integration_alias: tool.settings?.alias || toolkit.settings?.alias,
        toolkit: toolkit.toolkit,
      })) || []
  )

export const getMCPServersFromConfiguration = (
  mcpServerConfigs: { name: string; integration_alias?: string }[],
  settings: Record<string, Setting[]>
): MCPServerDetails[] => {
  return mcpServerConfigs.map((config) => {
    const mcpServer: MCPServerDetails = {
      ...config,
    }

    // If server has an integration_alias, find the corresponding setting
    if (config.integration_alias) {
      const allSettings = Object.values(settings).flat()
      const matchingSetting = allSettings.find(
        (setting) => setting.alias === config.integration_alias
      )

      if (matchingSetting) {
        mcpServer.settings = matchingSetting
      }
    }

    return mcpServer
  })
}

export const isVisualEditorEnabled = (_: ConfigItem[]): boolean => {
  return true
}

const isUserAlias = (alias: string | undefined, allSettings: Setting[]): boolean => {
  if (!alias) return false
  const match = allSettings.find((s) => s.alias === alias)
  return match?.setting_type === SETTING_TYPE_USER
}

const hasUserAliasInTopLevelTools = (tools: any[], allSettings: Setting[]): boolean => {
  return tools.some(
    (tool) =>
      isUserAlias(tool.integration_alias, allSettings) ||
      isUserAlias(tool.mcp_server?.integration_alias, allSettings)
  )
}

const hasUserAliasInAssistant = (assistant: any, allSettings: Setting[]): boolean => {
  const toolsMatch =
    Array.isArray(assistant.tools) &&
    assistant.tools.some((tool: any) => isUserAlias(tool.integration_alias, allSettings))

  const mcpServersMatch =
    Array.isArray(assistant.mcp_servers) &&
    assistant.mcp_servers.some((server: any) => isUserAlias(server.integration_alias, allSettings))

  return toolsMatch || mcpServersMatch
}

export const hasUserIntegrationInYamlConfig = (
  yamlConfig: string,
  settings: Record<string, Setting[]>
): boolean => {
  try {
    const parsed = yaml.load(yamlConfig) as any
    const allSettings = Object.values(settings).flat()

    if (Array.isArray(parsed?.tools) && hasUserAliasInTopLevelTools(parsed.tools, allSettings)) {
      return true
    }

    if (
      Array.isArray(parsed?.assistants) &&
      parsed.assistants.some((assistant: any) => hasUserAliasInAssistant(assistant, allSettings))
    ) {
      return true
    }

    return false
  } catch (error) {
    console.error('Failed to parse yaml config:', error)
    return false
  }
}

export const normalizeToolkitSettingsForToolForm = (
  toolkits: AssistantToolkit[]
): AssistantToolkit[] => {
  return toolkits.map((toolkit) => {
    const toolkitCopy = { ...toolkit }

    const normalizedTools = toolkit.tools.map((tool) => {
      if (!tool.settings) {
        return tool
      }

      const { toolkit: updatedToolkit, tool: updatedTool } = applyToolkitSettings(
        toolkitCopy,
        tool,
        tool.settings
      )

      if (updatedToolkit.settings) {
        toolkitCopy.settings = updatedToolkit.settings
      }

      if (!updatedTool) {
        return tool
      }

      if (updatedTool.settings_config !== true) {
        return { ...updatedTool, settings: null }
      }

      return updatedTool
    })

    return {
      ...toolkitCopy,
      tools: normalizedTools,
    }
  })
}
