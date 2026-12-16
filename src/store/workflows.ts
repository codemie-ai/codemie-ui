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

import { proxy } from 'valtio'

import {
  WORKFLOW_LIST_SCOPE,
  INITIAL_WORKFLOWS_PAGINATION,
  INITIAL_WORKFLOWS_FILTERS,
} from '@/pages/workflows/constants'
import { Pagination } from '@/types/common'
import {
  Workflow,
  WorkflowTemplate,
  WorkflowTemplateMaterializeSeed,
  WorkflowExecution,
  CreateWorkflowExecutionRequest,
  WorkflowPublishValidationResponse,
  GenerateWorkflowResponse,
  WorkflowAIRefineFields,
  WorkflowAIRefineResponse,
} from '@/types/entity/workflow'
import { CustomNodeSchemaResponse } from '@/types/workflowEditor/configuration'
import api from '@/utils/api'
import { cleanObject } from '@/utils/helpers'
import { makeCleanObject } from '@/utils/utils'

import { userStore } from './user'

export const MAX_RECENT_WORKFLOWS = 3
const WORKFLOWS_FETCH_BATCH_SIZE = 50

export const ERROR_FORMAT_STRING = 'string' as const
export const ERROR_FORMAT_JSON = 'json' as const

export interface ValidateWorkflowConfigParams {
  /** Present on the edit page and restore (`/{id}/validate`); absent on the new page (`/validate`). */
  id?: string | number
  body: Record<string, any>
  signal?: AbortSignal
}

export type ErrorFormat = typeof ERROR_FORMAT_STRING | typeof ERROR_FORMAT_JSON

const SHOW_NEW_WORKFLOW_AI_POPUP = 'codemie-new-workflow-ai-popup'

interface WorkflowsFilters {
  [key: string]: any
}

interface WorkflowsStore {
  workflows: Workflow[]
  workflowsScope: string
  workflowsPagination: Pagination
  workflowsFilters: WorkflowsFilters
  workflowsLoading: boolean
  workflowsTemplatesLoading: boolean
  workflowsTemplatesLoaded: boolean
  workflowTemplates: WorkflowTemplate[]
  workflowTemplate: WorkflowTemplate | null
  workflowTemplateLoading: boolean
  currentWorkflow: Workflow | null
  currentWorkflowLoading: boolean
  currentWorkflowError: string | null
  workflowExecutions: WorkflowExecution[]
  workflowExecutionsPagination: Pagination
  workflowExecutionsLoading: boolean
  recentWorkflows: Workflow[]
  chatWorkflows: Workflow[]
  indexWorkflows: (page?: number, perPage?: number) => Promise<void>
  setWorkflowsFilters: (filters: WorkflowsFilters) => void
  setWorkflowsScope: (scope: string) => void
  clearWorkflowsFilters: () => void
  setWorkflowsPagination: (page?: number, perPage?: number) => void
  fetchWorkflow: (id: string | number) => Promise<Workflow>
  getWorkflow: (id: string | number, skipErrorHandling?: boolean) => Promise<Workflow>
  workflowTemplatesPagination: Pagination
  indexWorkflowTemplates: (page?: number, perPage?: number, name?: string) => Promise<void>

  getWorkflowTemplate: (slug: string) => Promise<void>
  getWorkflowTemplateBySlug: (slug: string, signal?: AbortSignal) => Promise<WorkflowTemplate>
  materializeWorkflowTemplate: (
    slug: string,
    variables: Record<string, string>
  ) => Promise<WorkflowTemplateMaterializeSeed>
  getWorkflowOptions: (params?: {
    search?: string
    project?: string
    ids?: string[]
  }) => Promise<Workflow>
  getSelectableWorkflows: (params?: { search?: string; project?: string }) => Promise<Workflow[]>
  createWorkflow: (values: any, errorFormat?: ErrorFormat, ownErrors?: boolean) => Promise<any>
  updateWorkflow: (
    id: string | number,
    values: any,
    errorFormat?: ErrorFormat,
    ownErrors?: boolean
  ) => Promise<any>
  validateWorkflowConfig: (params: ValidateWorkflowConfigParams) => Promise<Response>
  deleteWorkflow: (id: string | number) => Promise<void>
  getWorkflowDiagram: (payload: any) => Promise<any>
  clearCurrentWorkflow: () => void
  refreshCurrentWorkflowHistory: (id: string) => Promise<void>
  createWorkflowExecution: (
    workflowId: string | number,
    message: string,
    fileNames?: string[]
  ) => Promise<any>
  loadWorkflowExecutions: (
    workflowId: string | number,
    page?: number,
    perPage?: number
  ) => Promise<void>
  exportWorkflowExecution: (
    workflow: Workflow,
    execution: WorkflowExecution,
    options: { output_format: string; combined: boolean }
  ) => Promise<void>
  getRecentWorkflows: () => Promise<void>
  fetchWorkflowsByIds: (ids: string[]) => Promise<void>
  updateRecentWorkflows: (workflow: Workflow) => void
  deleteRecentWorkflow: (id: string) => void
  getCustomNodeSchema: (customNodeId: string) => Promise<CustomNodeSchemaResponse | null>
  validateWorkflowForMarketplace: (
    id: string,
    signal?: AbortSignal
  ) => Promise<{
    data?: WorkflowPublishValidationResponse
    error?: { message?: string; details?: string }
  }>
  publishWorkflowToMarketplace: (
    id: string,
    categories: string[]
  ) => Promise<{ error?: { message?: string; details?: string } }>
  unpublishWorkflowFromMarketplace: (id: string) => Promise<void>
  generateWorkflow: (text: string, includeTools: boolean) => Promise<GenerateWorkflowResponse>
  showNewWorkflowAIPopup: boolean
  setShowNewWorkflowAIPopup: (show?: boolean) => void
  loadShowNewWorkflowAIPopup: () => boolean
  refineWorkflowWithAI: (
    id: string,
    fields: WorkflowAIRefineFields
  ) => Promise<WorkflowAIRefineResponse>
}

let workflowTemplatesAbortController: AbortController | null = null

export const workflowsStore = proxy<WorkflowsStore>({
  workflows: [],
  workflowsScope: WORKFLOW_LIST_SCOPE.ALL,
  workflowsPagination: { ...INITIAL_WORKFLOWS_PAGINATION },
  workflowsFilters: { ...INITIAL_WORKFLOWS_FILTERS },
  workflowsLoading: true,
  workflowsTemplatesLoading: true,
  workflowsTemplatesLoaded: false,
  workflowTemplates: [],
  workflowTemplatesPagination: { page: 0, perPage: 12, totalPages: 0, totalCount: 0 },
  workflowTemplate: null,
  workflowTemplateLoading: false,
  currentWorkflow: null,
  currentWorkflowLoading: false,
  currentWorkflowError: null,
  workflowExecutions: [],
  workflowExecutionsPagination: { page: 0, perPage: 10, totalPages: 0, totalCount: 0 },
  workflowExecutionsLoading: false,
  recentWorkflows: [],
  chatWorkflows: [],

  async indexWorkflows(
    this: WorkflowsStore,
    page = this.workflowsPagination.page,
    perPage = this.workflowsPagination.perPage
  ) {
    this.workflowsLoading = true
    const filterString = encodeURIComponent(JSON.stringify(makeCleanObject(this.workflowsFilters)))
    const isUserScope = this.workflowsScope === WORKFLOW_LIST_SCOPE.MY
    const isMarketplaceScope = this.workflowsScope === WORKFLOW_LIST_SCOPE.MARKETPLACE

    const baseUrl = `v1/workflows?filter_by_user=${isUserScope}&page=${page}&per_page=${perPage}&filters=${filterString}`
    const url = isMarketplaceScope ? `${baseUrl}&scope=marketplace` : baseUrl

    try {
      const response = await api.get(url).then((res) => res.json())
      const { data, pagination } = response

      this.workflows = data
      this.workflowsPagination = {
        page: pagination.page,
        perPage: pagination.per_page,
        totalPages: pagination.pages,
        totalCount: pagination.total,
      }
    } finally {
      this.workflowsLoading = false
    }
  },

  setWorkflowsFilters(filters = {}) {
    this.workflowsFilters = { ...this.workflowsFilters, ...filters }
  },

  setWorkflowsScope(scope = WORKFLOW_LIST_SCOPE.ALL) {
    this.workflowsScope = scope
  },

  clearWorkflowsFilters() {
    this.workflowsFilters = { ...INITIAL_WORKFLOWS_FILTERS }
    this.workflowsPagination = { ...INITIAL_WORKFLOWS_PAGINATION }
  },

  setWorkflowsPagination(
    this: WorkflowsStore,
    page = this.workflowsPagination.page,
    perPage = this.workflowsPagination.perPage
  ) {
    this.workflowsPagination.page = page
    this.workflowsPagination.perPage = perPage
  },

  async fetchWorkflow(id: string | number) {
    this.currentWorkflowLoading = true
    this.currentWorkflowError = null
    try {
      const response = await api.get(`v1/workflows/id/${id}`)
      const data = (await response.json()) as Workflow
      this.currentWorkflow = data
      return data
    } catch (error) {
      this.currentWorkflowError = error instanceof Error ? error.message : 'Failed to load workflow'
      throw error
    } finally {
      this.currentWorkflowLoading = false
    }
  },

  async getWorkflow(id: string | number, skipErrorHandling = false): Promise<Workflow> {
    const response = await api.get(`v1/workflows/id/${id}`, { skipErrorHandling })
    return response.json()
  },

  async indexWorkflowTemplates(
    this: WorkflowsStore,
    page = this.workflowTemplatesPagination.page,
    perPage = this.workflowTemplatesPagination.perPage,
    name = ''
  ) {
    workflowTemplatesAbortController?.abort()
    workflowTemplatesAbortController = new AbortController()
    const { signal } = workflowTemplatesAbortController

    this.workflowsTemplatesLoading = true
    try {
      const filtersParam = name ? `&filters=${encodeURIComponent(JSON.stringify({ name }))}` : ''
      const response = await api.get(
        `v1/workflows/prebuilt?page=${page}&per_page=${perPage}${filtersParam}`,
        { signal }
      )
      const json = await response.json()
      const isLegacyArray = Array.isArray(json)
      const data = isLegacyArray ? json : json.data ?? []
      const pagination = isLegacyArray ? null : json.pagination
      this.workflowTemplates = isLegacyArray
        ? data.slice(page * perPage, (page + 1) * perPage)
        : data
      this.workflowTemplatesPagination = {
        page: pagination?.page ?? page,
        perPage: pagination?.per_page ?? perPage,
        totalPages: pagination?.pages ?? (perPage > 0 ? Math.ceil(data.length / perPage) : 1),
        totalCount: pagination?.total ?? data.length,
      }
      this.workflowsTemplatesLoaded = true
    } catch (error) {
      if ((error as Error).name !== 'AbortError') throw error
    } finally {
      if (!signal.aborted) {
        this.workflowsTemplatesLoading = false
      }
    }
  },

  async getWorkflowTemplate(slug: string): Promise<void> {
    this.workflowTemplateLoading = true
    try {
      const response = await api.get(`v1/workflows/prebuilt/${slug}`)
      const data = await response.json()
      this.workflowTemplate = data
    } finally {
      this.workflowTemplateLoading = false
    }
  },

  async getSelectableWorkflows({ search, project } = {}) {
    const url =
      `v1/workflows/sub-workflow-candidates?per_page=12` +
      `&filters=${encodeURIComponent(JSON.stringify(cleanObject({ search, project })))}`

    return api
      .get(url)
      .then((response) => response.json())
      .then((response) => response.data ?? response)
  },

  async getWorkflowOptions({ search, project, ids } = {}) {
    const filters = {
      name: search,
      project,
      id: ids,
    }

    const url =
      `v1/workflows?per_page=12` +
      `&filters=${encodeURIComponent(JSON.stringify(cleanObject(filters)))}`

    return api
      .get(url)
      .then((response) => response.json())
      .then((response) => response.data)
  },

  async getWorkflowTemplateBySlug(slug: string, signal?: AbortSignal): Promise<WorkflowTemplate> {
    const response = await api.get(`v1/workflows/prebuilt/${slug}`, { signal })
    return response.json()
  },

  async materializeWorkflowTemplate(
    slug: string,
    variables: Record<string, string>
  ): Promise<WorkflowTemplateMaterializeSeed> {
    const response = await api.post(
      `v1/workflows/prebuilt/${slug}/materialize`,
      { variables },
      { skipErrorHandling: true }
    )
    return response.json()
  },

  /** `ownErrors`: the caller reports failures itself, so the global error toast is skipped. */
  async createWorkflow(values: any, errorFormat?: ErrorFormat, ownErrors = false) {
    let url = 'v1/workflows'
    if (errorFormat) {
      url += `?error_format=${errorFormat}`
    }
    const options =
      errorFormat === ERROR_FORMAT_JSON || ownErrors ? { skipErrorHandling: true } : {}
    return api.post(url, values, options)
  },

  async updateWorkflow(
    id: string | number,
    values: any,
    errorFormat?: ErrorFormat,
    ownErrors = false
  ) {
    let url = `v1/workflows/${id}`
    if (errorFormat) {
      url += `?error_format=${errorFormat}`
    }
    const options =
      errorFormat === ERROR_FORMAT_JSON || ownErrors ? { skipErrorHandling: true } : {}
    return api.put(url, values, options)
  },

  async validateWorkflowConfig({ id, body, signal }: ValidateWorkflowConfigParams) {
    const options = { skipErrorHandling: true, signal }
    const query = `error_format=${ERROR_FORMAT_JSON}`

    if (id !== undefined) {
      return api.post(`v1/workflows/${id}/validate?${query}`, body, options)
    }

    // The id-less endpoint takes the create body; it has no history field.
    const { yaml_config_history: _history, ...createBody } = body ?? {}
    return api.post(`v1/workflows/validate?${query}`, createBody, options)
  },

  async deleteWorkflow(id: string | number) {
    await api.delete(`v1/workflows/${id}`)
  },

  async getWorkflowDiagram(payload: any) {
    return api.post('v1/workflows/diagram', payload)
  },

  clearCurrentWorkflow() {
    this.currentWorkflow = null
    this.currentWorkflowLoading = false
    this.currentWorkflowError = null
  },

  // Re-reads the version history and start hint of the open workflow without `fetchWorkflow`,
  // which flips the loading flag and remounts the form.
  async refreshCurrentWorkflowHistory(this: WorkflowsStore, id: string) {
    const fresh = await this.getWorkflow(id, true)
    if (!this.currentWorkflow || String(this.currentWorkflow.id) !== String(id)) return
    this.currentWorkflow = {
      ...this.currentWorkflow,
      yaml_config_history: fresh.yaml_config_history,
      start_hint: fresh.start_hint,
      conversation_starters: fresh.conversation_starters,
    }
  },

  async createWorkflowExecution(
    workflowId: string | number,
    message: string,
    fileNames: string[] = []
  ) {
    const requestBody: CreateWorkflowExecutionRequest = {
      user_input: message,
      file_names: fileNames,
    }
    const response = await api.post(`v1/workflows/${workflowId}/executions`, requestBody)
    const execution = await response.json()
    this.workflowExecutions.unshift(execution)
    return execution
  },

  async loadWorkflowExecutions(workflowId: string | number, page = 0, perPage = 10) {
    this.workflowExecutionsLoading = true
    try {
      const response = await api.get(
        `v1/workflows/${workflowId}/executions?page=${page}&per_page=${perPage}`
      )
      const result = await response.json()
      const { data, pagination } = result

      this.workflowExecutions = data
      this.workflowExecutionsPagination = {
        page: pagination.page,
        perPage: pagination.per_page,
        totalPages: pagination.pages,
        totalCount: pagination.total,
      }
    } finally {
      this.workflowExecutionsLoading = false
    }
  },

  async exportWorkflowExecution(
    workflow: Workflow,
    execution: WorkflowExecution,
    options: { output_format: string; combined: boolean }
  ) {
    const response = await api.get(
      `v1/workflows/${workflow.id}/executions/${execution.execution_id}/export?output_format=${options.output_format}&combined=${options.combined}`,
      { responseType: 'blob' }
    )

    const blob = await response.blob()
    const url = window.URL.createObjectURL(blob) // nosonar
    const link = document.createElement('a')
    link.href = url
    link.download = `${workflow.name}_${execution.execution_id}.${options.output_format}`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link) // nosonar
    window.URL.revokeObjectURL(url) // nosonar
  },

  async getRecentWorkflows(this: WorkflowsStore) {
    try {
      const response = await api.get(`v1/workflows/recent?limit=${MAX_RECENT_WORKFLOWS}`)
      const data = await response.json()
      this.recentWorkflows = Array.isArray(data) ? data : []
    } catch (error) {
      console.error('Failed to fetch recent workflows:', error)
      this.recentWorkflows = []
    }
  },

  async fetchWorkflowsByIds(this: WorkflowsStore, ids: string[]) {
    const knownIds = new Set(
      [...this.workflows, ...this.recentWorkflows, ...this.chatWorkflows].map(
        (workflow) => workflow.id
      )
    )
    const missingIds = [...new Set(ids)].filter((id) => id && !knownIds.has(id))
    if (!missingIds.length) return

    const chunks: string[][] = []
    for (let i = 0; i < missingIds.length; i += WORKFLOWS_FETCH_BATCH_SIZE) {
      chunks.push(missingIds.slice(i, i + WORKFLOWS_FETCH_BATCH_SIZE))
    }
    const requestedIds = new Set(missingIds)
    const cachedIds = new Set(this.chatWorkflows.map((workflow) => workflow.id))

    const workflowChunks = await Promise.all(
      chunks.map(async (chunk): Promise<Workflow[]> => {
        try {
          const filters = encodeURIComponent(JSON.stringify({ id: chunk }))
          const url =
            `v1/workflows?page=0&per_page=${WORKFLOWS_FETCH_BATCH_SIZE}` +
            `&filters=${filters}&minimal_response=true`
          const response = await api.get(url, { skipErrorHandling: true })
          const result = await response.json()
          return Array.isArray(result.data) ? result.data : []
        } catch (error) {
          console.error('[fetchWorkflowsByIds] failed:', error)
          return []
        }
      })
    )

    for (const workflows of workflowChunks) {
      for (const workflow of workflows) {
        if (requestedIds.has(workflow.id) && !cachedIds.has(workflow.id)) {
          this.chatWorkflows.push(workflow)
          cachedIds.add(workflow.id)
        }
      }
    }
  },

  updateRecentWorkflows(this: WorkflowsStore, workflow: Workflow) {
    const present = this.recentWorkflows.find((item) => item.id === workflow.id)

    if (present) {
      const index = this.recentWorkflows.indexOf(present)
      this.recentWorkflows.splice(index, 1)
      this.recentWorkflows.unshift({
        id: workflow.id,
        slug: workflow.slug,
        name: workflow.name,
        icon_url: workflow.icon_url,
        yaml_config: workflow.yaml_config,
        update_date: workflow.update_date,
        yaml_config_history: [],
      })
    } else {
      this.recentWorkflows.unshift({
        id: workflow.id,
        slug: workflow.slug,
        name: workflow.name,
        icon_url: workflow.icon_url,
        yaml_config: workflow.yaml_config,
        update_date: workflow.update_date,
        yaml_config_history: [],
      })
    }

    if (this.recentWorkflows.length > MAX_RECENT_WORKFLOWS) {
      this.recentWorkflows.pop()
    }
  },

  deleteRecentWorkflow(this: WorkflowsStore, id: string) {
    const recentWorkflow = this.recentWorkflows.find((item) => item.id === id)
    if (recentWorkflow) {
      this.recentWorkflows.splice(this.recentWorkflows.indexOf(recentWorkflow), 1)
    }
  },

  async getCustomNodeSchema(customNodeId: string): Promise<CustomNodeSchemaResponse | null> {
    const apiNodeId = customNodeId.replace(/_node$/, '') // 'state_processor_node' -> 'state_processor'

    const response = await api.get(`v1/workflows/custom-nodes/${apiNodeId}/schema`, {
      skipErrorHandling: true,
    })
    return response.json()
  },

  validateWorkflowForMarketplace(
    id: string,
    signal?: AbortSignal
  ): Promise<{
    data?: WorkflowPublishValidationResponse
    error?: { message?: string; details?: string }
  }> {
    return api
      .post(`v1/workflows/${id}/marketplace/publish/validate`, undefined, {
        skipErrorHandling: true,
        signal,
      })
      .then((response) => response.json())
      .then((data) => ({ data }))
      .catch((errorResponse: { parsedError?: { message?: string; details?: string } }) => {
        if (errorResponse.parsedError) {
          return { error: errorResponse.parsedError }
        }
        throw errorResponse
      })
  },

  publishWorkflowToMarketplace(
    id: string,
    categories: string[]
  ): Promise<{ error?: { message?: string; details?: string } }> {
    return api
      .post(`v1/workflows/${id}/marketplace/publish`, { categories }, { skipErrorHandling: true })
      .then((response) => response.json())
      .catch((errorResponse: { parsedError?: { message?: string; details?: string } }) => {
        if (errorResponse.parsedError) {
          return { error: errorResponse.parsedError }
        }
        throw errorResponse
      })
  },

  unpublishWorkflowFromMarketplace(id: string): Promise<void> {
    return api.post(`v1/workflows/${id}/marketplace/unpublish`).then(() => undefined)
  },

  async generateWorkflow(text: string, includeTools: boolean): Promise<GenerateWorkflowResponse> {
    const response = await api.post('v1/workflows/generate', {
      text,
      include_tools: includeTools,
    })
    return response.json()
  },

  showNewWorkflowAIPopup: true,

  setShowNewWorkflowAIPopup(show = true) {
    const userId = userStore.user?.userId ?? ''
    localStorage.setItem(`${userId}_${SHOW_NEW_WORKFLOW_AI_POPUP}`, show ? 'true' : 'false')
    workflowsStore.showNewWorkflowAIPopup = show
  },

  loadShowNewWorkflowAIPopup() {
    const userId = userStore.user?.userId ?? ''
    const show = localStorage.getItem(`${userId}_${SHOW_NEW_WORKFLOW_AI_POPUP}`) !== 'false'
    workflowsStore.showNewWorkflowAIPopup = show
    return show
  },

  async refineWorkflowWithAI(
    id: string,
    fields: WorkflowAIRefineFields
  ): Promise<WorkflowAIRefineResponse> {
    return api.post(`v1/workflows/${id}/refine`, fields).then((r) => r.json())
  },
})
