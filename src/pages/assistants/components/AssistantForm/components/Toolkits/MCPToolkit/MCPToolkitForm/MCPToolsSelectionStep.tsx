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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import RefreshIcon from '@/assets/icons/refresh.svg?react'
import Button from '@/components/Button'
import { Checkbox } from '@/components/form/Checkbox'
import InfoBox from '@/components/form/InfoBox/InfoBox'
import InfoWarning from '@/components/InfoWarning/InfoWarning'
import Spinner from '@/components/Spinner'
import { ButtonSize, ButtonType, InfoWarningType } from '@/constants'
import { useMCPAuthPrompt } from '@/hooks/useMCPAuthPrompt'
import AssistantAuthGateRow from '@/pages/chat/components/AssistantAuthGate/AssistantAuthGateRow'
import { assistantsStore } from '@/store/assistants'
import { Tool } from '@/types/entity/assistant'
import { MCPServerRequest } from '@/types/entity/mcp'

import { useSavedAssistantId } from '../useSavedAssistantId'
import { useSavedSkillId } from '../useSavedSkillId'

const MCP_TOOLS_STATUS = {
  PENDING: 'pending',
  LOADING: 'loading',
  LOADED: 'loaded',
  ERROR: 'error',
} as const

type ToolsStatus = (typeof MCP_TOOLS_STATUS)[keyof typeof MCP_TOOLS_STATUS]

interface MCPToolsSelectionStepProps {
  isEditing: boolean
  mcpServer: MCPServerRequest
  selectedTools: Tool[]
  onToolsChange: (tools: Tool[]) => void
  onBack: () => void
  onCancel: () => void
  onSave: () => void
  singleToolSelection?: boolean
  /** Smart Tools is on: tool picks stay editable and still limit which tools of this server can run. */
  smartToolsEnabled?: boolean
}

const MCPToolsSelectionStep = ({
  isEditing,
  mcpServer,
  selectedTools,
  onToolsChange,
  onBack,
  onCancel,
  onSave,
  singleToolSelection = false,
  smartToolsEnabled = false,
}: MCPToolsSelectionStepProps) => {
  const assistantId = useSavedAssistantId()
  const skillId = useSavedSkillId()
  const [toolsStatus, setToolsStatus] = useState<ToolsStatus>(MCP_TOOLS_STATUS.PENDING)
  const [tools, setTools] = useState<Tool[]>([])
  const [error, setError] = useState<string | null>(null)
  const [brokerLoginUrl, setBrokerLoginUrl] = useState<string | null>(null)
  const [useAllTools, setUseAllTools] = useState(false)
  const [initialSelectedTools, setInitialSelectedTools] = useState<Tool[]>([])
  const isRetryingRef = useRef(false)
  const handleAuthRequiredErrorRef = useRef<(error: unknown) => Promise<boolean>>(() =>
    Promise.resolve(false)
  )

  const isToolSelected = (tool: Tool) => {
    return selectedTools.some((t) => t.name === tool.name)
  }

  const unavailableTools = useMemo(
    () =>
      initialSelectedTools.filter(
        (tool) => !tools.some((loadedTool) => loadedTool.name === tool.name)
      ),
    [initialSelectedTools, tools]
  )

  const getStatusText = () => {
    if (singleToolSelection) {
      return selectedTools.length > 0 ? 'Select a tool (1 selected)' : 'Select a tool'
    }
    if (useAllTools) {
      return 'All available tools will be used'
    }
    return `Select tools to include (${selectedTools.length} selected)`
  }

  const handleToggleUseAll = () => {
    const newUseAllState = !useAllTools
    setUseAllTools(newUseAllState)
    onToolsChange([])
  }

  const handleToggleToolSingle = (tool: Tool) => {
    setUseAllTools(false)
    if (isToolSelected(tool)) {
      onToolsChange([])
    } else {
      onToolsChange([tool])
    }
  }

  const handleToggleToolMulti = (tool: Tool) => {
    setUseAllTools(false)
    if (isToolSelected(tool)) {
      onToolsChange(selectedTools.filter((t) => t.name !== tool.name))
    } else {
      onToolsChange([...selectedTools, tool])
    }
  }

  const fetchTools = useCallback(async () => {
    setToolsStatus(MCP_TOOLS_STATUS.LOADING)
    setError(null)
    setBrokerLoginUrl(null)

    try {
      const toolkits = await assistantsStore.getMcpTools(mcpServer, assistantId, skillId)
      const fetchedTools = toolkits[0]?.tools ?? []
      setTools(fetchedTools)
      setToolsStatus(MCP_TOOLS_STATUS.LOADED)
    } catch (err) {
      const handled = await handleAuthRequiredErrorRef.current(err)
      if (handled) {
        setTools([])
        setToolsStatus(MCP_TOOLS_STATUS.PENDING)
        return
      }
      if (err instanceof Response) {
        const loginUrl = err.headers.get('x-user-mcp-auth-location')
        if (loginUrl) {
          setBrokerLoginUrl(loginUrl)
          setTools([])
          setToolsStatus(MCP_TOOLS_STATUS.PENDING)
          return
        }
      }
      console.error('Error fetching MCP tools:', err)
      const { details, message } = (err as any).parsedError || {}
      setError(message ? `${message}\n${details || ''}` : 'Failed to fetch tools')
      setTools([])
      setToolsStatus(MCP_TOOLS_STATUS.ERROR)
    }
  }, [mcpServer, assistantId, skillId])

  const {
    rows: authRows,
    handleAuthRequiredError,
    initiate,
    continue: continueAuth,
    cancel: cancelAuth,
    clearRows: clearAuthRows,
  } = useMCPAuthPrompt({
    onAllAuthenticated: () => {
      if (isRetryingRef.current) return
      isRetryingRef.current = true
      fetchTools().finally(() => {
        isRetryingRef.current = false
      })
    },
  })

  handleAuthRequiredErrorRef.current = handleAuthRequiredError

  // An unavailable server never signs in, so the automatic re-fetch never runs. Treat it like a
  // fetch error: keep the tool controls and Retry reachable so the user can still add the server.
  const isServerUnavailable =
    toolsStatus === MCP_TOOLS_STATUS.PENDING &&
    authRows.length > 0 &&
    authRows.some((row) => row.status === 'discovery_failed')
  const showToolControls =
    toolsStatus === MCP_TOOLS_STATUS.LOADED ||
    toolsStatus === MCP_TOOLS_STATUS.ERROR ||
    isServerUnavailable

  const handleRetry = () => {
    if (authRows.every((row) => row.status === 'discovery_failed')) clearAuthRows()
    fetchTools()
  }

  // Runs on mount and again if the saved assistant or skill id arrives or changes after mount.
  useEffect(() => {
    if (mcpServer) {
      fetchTools()
    }
  }, [assistantId, skillId])

  useEffect(() => {
    if (selectedTools.length > 0) {
      setInitialSelectedTools(selectedTools)
    }
  }, [])

  useEffect(() => {
    if (isEditing && selectedTools.length === 0) {
      setUseAllTools(true)
    } else if (selectedTools.length > 0) {
      setUseAllTools(false)
    }
  }, [selectedTools.length, isEditing])

  return (
    <>
      <div className="flex flex-col gap-4 min-h-[200px]">
        {toolsStatus === MCP_TOOLS_STATUS.ERROR && (
          <InfoWarning type={InfoWarningType.ERROR} message={error || 'Failed to fetch tools'} />
        )}

        {toolsStatus === MCP_TOOLS_STATUS.PENDING && authRows.length === 0 && !brokerLoginUrl && (
          <div className="flex flex-col items-center justify-center flex-1">
            <p className="text-text-secondary">Preparing to load tools...</p>
          </div>
        )}

        {toolsStatus === MCP_TOOLS_STATUS.LOADING && (
          <div className="flex flex-col items-center justify-center flex-1">
            <Spinner inline rootClassName="pt-2" />
            <p className="text-text-secondary mt-4">Loading tools from MCP server...</p>
          </div>
        )}

        {showToolControls && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-text-secondary">{getStatusText()}</p>

            {smartToolsEnabled && (
              <InfoBox>
                Smart Tools is on: only the tools picked here can run, and your credentials are not
                used for the others.
              </InfoBox>
            )}

            {!singleToolSelection && (
              <Checkbox
                label="Use all available tools"
                hint="The assistant will have access to all tools provided by this MCP server"
                checked={useAllTools}
                onChange={handleToggleUseAll}
              />
            )}

            {toolsStatus === MCP_TOOLS_STATUS.LOADED && (
              <>
                {tools.length === 0 ? (
                  <div className="flex items-center justify-center py-8">
                    <p className="text-text-secondary">No tools available</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto show-scroll">
                    {tools.map((tool) => (
                      <div key={tool.name} className="flex flex-col gap-1">
                        <Checkbox
                          label={tool.label || tool.name}
                          hint={tool.description || ''}
                          checked={isToolSelected(tool)}
                          onChange={() =>
                            singleToolSelection
                              ? handleToggleToolSingle(tool)
                              : handleToggleToolMulti(tool)
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {unavailableTools.length > 0 && (
              <InfoBox text={'The following tools are not reachable'} />
            )}

            {unavailableTools.map((tool) => (
              <div key={`unavailable-${tool.name}`} className="flex flex-col gap-1 opacity-80">
                <Checkbox
                  label={tool.label || tool.name}
                  hint={tool.description || ''}
                  checked={isToolSelected(tool)}
                  onChange={() =>
                    singleToolSelection ? handleToggleToolSingle(tool) : handleToggleToolMulti(tool)
                  }
                />
              </div>
            ))}

            <div className="flex justify-center gap-4 px-6">
              <Button type={ButtonType.SECONDARY} onClick={handleRetry}>
                <RefreshIcon className="w-3.5 h-3.5" />
                {toolsStatus === MCP_TOOLS_STATUS.ERROR || isServerUnavailable ? 'Retry' : 'Reload'}
              </Button>
            </div>
          </div>
        )}

        {authRows.length > 0 && (
          <div className="flex flex-col gap-3">
            {authRows.map((row) => (
              <AssistantAuthGateRow
                key={`${row.mcp_config_id || row.syntheticKey}-${row.status}`}
                row={row}
                onAuthenticate={initiate}
                onContinue={continueAuth}
                onCancel={cancelAuth}
              />
            ))}
          </div>
        )}

        {brokerLoginUrl && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-text-secondary">
              Authentication required. Please log in to access the MCP server, then click Reload.
            </p>
            <div className="flex gap-3">
              <Button
                type={ButtonType.SECONDARY}
                size={ButtonSize.SMALL}
                onClick={() => window.open(brokerLoginUrl, '_blank', 'noopener,noreferrer')}
              >
                Login to MCP Server
              </Button>
              <Button type={ButtonType.SECONDARY} size={ButtonSize.SMALL} onClick={fetchTools}>
                <RefreshIcon className="w-3.5 h-3.5" />
                Reload
              </Button>
            </div>
          </div>
        )}
      </div>
      <div className="flex justify-between gap-4">
        <Button variant={ButtonType.SECONDARY} onClick={onBack}>
          Back
        </Button>
        <div className="flex gap-4">
          <Button variant={ButtonType.SECONDARY} onClick={onCancel}>
            Cancel
          </Button>

          <Button
            variant={ButtonType.PRIMARY}
            onClick={onSave}
            disabled={
              toolsStatus === MCP_TOOLS_STATUS.LOADING ||
              (!useAllTools && !selectedTools.length) ||
              (singleToolSelection && !selectedTools.length)
            }
          >
            {isEditing ? 'Save' : 'Add'}
          </Button>
        </div>
      </div>
    </>
  )
}

export default MCPToolsSelectionStep
