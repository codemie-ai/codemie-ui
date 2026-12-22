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

import { useMemo } from 'react'

import { isRunningLikeWorkflowStatus } from '@/constants/workflows'
import { ExtendedWorkflowExecutionState, WorkflowExecutionStatus } from '@/types/entity'
import { WorkflowEdge, WorkflowNode } from '@/types/workflowEditor/base'
import { StateConfiguration } from '@/types/workflowEditor/configuration'
import { END_NODE_ID, START_NODE_ID } from '@/utils/workflowEditor/constants'
import { findParents } from '@/utils/workflowEditor/helpers'

import {
  applyExecutionStates,
  removeNonExistingStates,
} from '../../../../utils/workflowEditor/helpers/executions'
import {
  buildIterationStatsMap,
  buildIterationSummariesMap,
  IterationStatsMap,
  IterationSummariesMap,
} from '../../../../utils/workflowEditor/helpers/executions/buildIterationMaps'
import { groupIterationStates } from '../../../../utils/workflowEditor/helpers/executions/groupIterationStates'

import type { NodeFindings } from '../nodes/NodeFindingsCount'

export type StatesStatusMap = Map<string, WorkflowExecutionStatus>
export type EdgeStatusMap = Map<string, WorkflowExecutionStatus>
export type HandlesStatusMap = Map<string, Map<string, WorkflowExecutionStatus | null>>

interface UseWorkflowEditorExecutionParams {
  executionEnabled: boolean | undefined
  executionStates: ExtendedWorkflowExecutionState[] | undefined
  executionActiveStateId: string | null | undefined
  overallExecutionStatus?: WorkflowExecutionStatus | null
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  configStates: StateConfiguration[]
  findingsByNode?: Map<string, NodeFindings>
}

export interface UseWorkflowEditorExecutionReturn {
  statesStatusMap: StatesStatusMap
  edgesStatusMap: EdgeStatusMap
  handlesStatusMap: HandlesStatusMap
  iterationStatsMap: IterationStatsMap
  iterationSummariesMap: IterationSummariesMap
  activeStateId?: string | null
  isEnabled: boolean
  getNodeExecutionData: (nodeId: string) => NodeExecutionData
  processedNodes: WorkflowNode[]
  processedEdges: WorkflowEdge[]
}

export interface NodeExecutionData {
  status?: WorkflowExecutionStatus
  isActive: boolean
  iterationStats?: {
    success: number
    failures: number
  }
  totalItems?: number
  findings?: NodeFindings
}

const createBoundaryState = (
  id: string,
  status: WorkflowExecutionStatus,
  executionId: string,
  precedingStateIds: string[] | null
): ExtendedWorkflowExecutionState => ({
  id,
  name: id,
  status,
  resolvedId: id,
  date: null,
  update_date: null,
  execution_id: executionId,
  task: null,
  started_at: null,
  completed_at: null,
  output: null,
  error: null,
  thoughts: [],
  preceding_state_ids: precedingStateIds,
  state_id: id,
})

/** A succeeded START state in front, followed by the first executed state. */
const addStartState = (
  executionStates: ExtendedWorkflowExecutionState[]
): ExtendedWorkflowExecutionState[] => {
  const hasStart = executionStates.some((s) => s.resolvedId === START_NODE_ID)
  if (executionStates.length === 0 || hasStart) return [...executionStates]

  const firstState = executionStates.find(
    (s) => !s.preceding_state_ids || s.preceding_state_ids.length === 0
  )
  return [
    createBoundaryState(START_NODE_ID, 'Succeeded', executionStates[0].execution_id || '', null),
    ...executionStates.map((s) =>
      s.id === firstState?.id ? { ...s, preceding_state_ids: [START_NODE_ID] } : s
    ),
  ]
}

/** The END state, once the execution is over and a parent of the END node was executed. */
const createEndState = (
  executionStates: ExtendedWorkflowExecutionState[],
  configStates: StateConfiguration[],
  overallStatus: WorkflowExecutionStatus | null | undefined
): ExtendedWorkflowExecutionState | null => {
  const isOver =
    overallStatus && !isRunningLikeWorkflowStatus(overallStatus) && overallStatus !== 'Interrupted'
  if (!isOver) return null

  const executedIds = new Set(executionStates.map((s) => s.resolvedId))
  const hasExecutedParent = findParents(END_NODE_ID, configStates).some((id) => executedIds.has(id))
  if (executedIds.has(END_NODE_ID) || !hasExecutedParent) return null

  const lastStateId = executionStates.findLast((s) => s.resolvedId !== START_NODE_ID)?.resolvedId
  return createBoundaryState(
    END_NODE_ID,
    overallStatus,
    executionStates[0]?.execution_id || '',
    lastStateId ? [lastStateId] : null
  )
}

/**
 * Hook for managing workflow execution data (statuses, iterations, active state)
 * Provides a unified interface for execution-related features
 *
 * @param executionEnabled - Whether execution features are enabled
 * @param executionStatuses - Array of state status mappings
 * @param executionStates - Iteration execution states for iterator nodes
 * @param executionActiveStateId - ID of currently active/running state
 * @param nodes - Workflow nodes for processing
 * @param configStates - State configurations for special node handling
 * @returns Context with execution data and helper methods
 */
export const useWorkflowEditorExecution = ({
  executionEnabled,
  executionStates: executionStates2 = [],
  executionActiveStateId,
  overallExecutionStatus,
  configStates,
  edges,
  nodes,
  findingsByNode,
}: UseWorkflowEditorExecutionParams): UseWorkflowEditorExecutionReturn => {
  const enabled = executionEnabled ?? false
  const executionStates = removeNonExistingStates(executionStates2, configStates)

  const groupedStates = useMemo(() => {
    if (!enabled) return []
    return groupIterationStates(executionStates, configStates)
  }, [enabled, executionStates, configStates])

  const iterationStatsMap: IterationStatsMap = useMemo(() => {
    if (!enabled) return new Map()
    return buildIterationStatsMap(groupedStates)
  }, [groupedStates, enabled])

  const iterationSummariesMap: IterationSummariesMap = useMemo(() => {
    if (!enabled) return new Map()
    return buildIterationSummariesMap(groupedStates)
  }, [groupedStates, enabled])

  const { processedNodes, processedEdges, statesStatusMap, edgesStatusMap, handlesStatusMap } =
    useMemo(() => {
      if (!enabled) {
        return {
          processedNodes: nodes,
          processedEdges: edges,
          statesStatusMap: new Map<string, WorkflowExecutionStatus>(),
          edgesStatusMap: new Map<string, WorkflowExecutionStatus>(),
          handlesStatusMap: new Map<string, Map<string, WorkflowExecutionStatus | null>>(),
        }
      }

      const endState = createEndState(executionStates, configStates, overallExecutionStatus)
      const result = applyExecutionStates({
        nodes,
        edges,
        configStates,
        executionStates: [...addStartState(executionStates), ...(endState ? [endState] : [])],
        debug: { showExecutionPath: false },
      })

      const statesMap = new Map<string, WorkflowExecutionStatus>()
      const edgesMap = new Map<string, WorkflowExecutionStatus>()
      const handlesMap = new Map<string, Map<string, WorkflowExecutionStatus | null>>()

      result.nodes.forEach((node) => {
        if (node.data?.status) {
          statesMap.set(node.id, node.data.status as WorkflowExecutionStatus)
        }
      })

      result.edges.forEach((edge) => {
        if (edge.data?.status) {
          edgesMap.set(edge.id, edge.data.status as WorkflowExecutionStatus)
        }
      })

      result.edges.forEach((edge) => {
        const edgeStatus = edgesMap.get(edge.id)
        if (edgeStatus) {
          const nodeId = edge.source
          const handleId = edge.sourceHandle ?? 'default'
          const nodeStatus = statesMap.get(nodeId)

          if (!handlesMap.has(nodeId)) {
            handlesMap.set(nodeId, new Map())
          }

          if (nodeStatus) {
            handlesMap.get(nodeId)!.set(handleId, nodeStatus)
          }
        }
      })

      return {
        processedNodes: result.nodes,
        processedEdges: result.edges,
        statesStatusMap: statesMap,
        edgesStatusMap: edgesMap,
        handlesStatusMap: handlesMap,
      }
    }, [enabled, nodes, edges, configStates, executionStates, overallExecutionStatus])

  const getNodeExecutionData = useMemo(
    () =>
      (nodeId: string): NodeExecutionData => {
        return {
          status: statesStatusMap.get(nodeId),
          isActive:
            executionActiveStateId === undefined ? false : nodeId === executionActiveStateId,
          iterationStats: iterationStatsMap.get(nodeId),
          totalItems: iterationSummariesMap.get(nodeId),
          findings: enabled ? findingsByNode?.get(nodeId) : undefined,
        }
      },
    [
      enabled,
      statesStatusMap,
      iterationStatsMap,
      iterationSummariesMap,
      executionActiveStateId,
      findingsByNode,
    ]
  )

  return {
    statesStatusMap,
    edgesStatusMap,
    handlesStatusMap,
    iterationStatsMap,
    iterationSummariesMap,
    activeStateId: executionActiveStateId,
    isEnabled: enabled,
    getNodeExecutionData,
    processedNodes,
    processedEdges,
  }
}
