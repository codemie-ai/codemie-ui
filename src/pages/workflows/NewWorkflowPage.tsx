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

import React, { useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import RunSvg from '@/assets/icons/run-wf-small.svg?react'
import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout/PageLayout'
import Sidebar from '@/components/Sidebar'
import { FormIDs } from '@/constants/formIds'
import { EDIT_WORKFLOW, WORKFLOWS_ALL, WORKFLOWS_MY } from '@/constants/routes'
import { history } from '@/hooks/appLevel/useHistoryStack'
import { useWorkflowAIEnabled } from '@/hooks/useFeatureFlags'
import { useUnsavedChanges } from '@/hooks/useUnsavedChangesWarning'
import { useVueRoute, useVueRouter } from '@/hooks/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { applyOutcome, clearOutcome, handOverIssues } from '@/store/contractOutcome'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import { ERROR_FORMAT_JSON, workflowsStore } from '@/store/workflows'
import { WorkflowIssue } from '@/types/entity'
import { GenerateWorkflowResponse } from '@/types/entity/workflow'
import toaster from '@/utils/toaster'
import {
  hasSaveWarnings,
  parseContractOutcome,
} from '@/utils/workflowEditor/helpers/contractProtocol'
import { serialize } from '@/utils/workflowEditor/serialization'
import { notifyAboutWarnings } from '@/utils/workflowWarnings'

import GenerateWorkflowPopup from './components/GenerateWorkflowPopup'
import WorkflowForm, { WorkflowFormRef, WorkflowSubmitOutcome } from './components/WorkflowForm'
import WorkflowPlaceholderValuesPopup from './components/WorkflowPlaceholderValuesPopup'
import WorkflowsNavigation from './components/WorkflowsNavigation'
import { mapConversationStarters } from './components/workflowSchema'
import WorkflowStartExecutionPopup from './details/popups/WorkflowStartExecutionPopup'
import { useContractCheck } from './editor/hooks/useContractCheck'
import { readJsonBody, useIssuesOutcome } from './editor/hooks/useIssuesOutcome'
import { goBackWorkflows } from './utils/goBackWorkflows'

const DEFAULT_HEADLINE = 'Create Workflow'
const DEFAULT_SUBMIT = 'Save'
const CLONE_HEADLINE = 'Clone Workflow'
const CLONE_SUBMIT = 'Save'
const FROM_TEMPLATE_HEADLINE = 'Create Workflow from Template'
const FROM_TEMPLATE_ROUTE = 'new-workflow-from-template'
const NEW_OUTCOME_KEY = 'new'
const UNREADABLE_CREATE_RESULT_MESSAGE =
  "Workflow created, but its validation result couldn't be read. Open it from the list and run Check."

interface WorkflowTemplate {
  id?: string | null
  name?: string | null
  yaml_config?: string
  [key: string]: any
}

const toCloneTemplate = (workflow: WorkflowTemplate): WorkflowTemplate => ({
  ...workflow,
  id: null,
  is_global: false,
  // Without a project the form falls back to the user's default one.
  project: userStore.isUserVisibleProject(workflow.project) ? workflow.project : null,
  name: null,
})

const NewWorkflowPage: React.FC = () => {
  const router = useVueRouter()
  const route = useVueRoute()
  const { id, slug } = route.params as { id?: string; slug?: string }
  const formRef = useRef<WorkflowFormRef>(null)

  const [isCloning] = useState(!!id)
  const [loading, setLoading] = useState(true)
  const [template, setTemplate] = useState<WorkflowTemplate | null>(null)
  const [showPlaceholderPopup, setShowPlaceholderPopup] = useState(false)
  const [placeholders, setPlaceholders] = useState<string[]>([])
  const [pendingTemplateData, setPendingTemplateData] = useState<WorkflowTemplate | null>(null)
  const [placeholderError, setPlaceholderError] = useState<string | null>(null)
  const [showExecutionPopup, setShowExecutionPopup] = useState(false)
  const [createdWorkflowId, setCreatedWorkflowId] = useState<string>('')
  const [issues, setIssues] = useState<WorkflowIssue[] | null>(null)

  // Once a create has succeeded the page only waits to be left: Save stays locked until unmount.
  const [isCreated, setIsCreated] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const createdRef = useRef(false)
  // A create that answers after the page is gone is accepted by the server but shown nowhere.
  const mountedRef = useRef(true)
  const runStartedRef = useRef(false)

  const { unblockTransition, blockTransition } = useUnsavedChanges({
    formId: FormIDs.WORKFLOW_CREATE_PAGE,
  })

  const { check, isChecking } = useContractCheck({
    formRef,
    outcomeKey: NEW_OUTCOME_KEY,
    setIssues,
  })

  const { beginSave, showSaveFailure } = useIssuesOutcome({
    formRef,
    outcomeKey: NEW_OUTCOME_KEY,
    setIssues,
  })

  const { selectedProject } = useSnapshot(projectsStore)

  const isFromTemplate =
    route.path.includes(FROM_TEMPLATE_ROUTE) || route.path.includes('from-template')

  const [workflowAIEnabled] = useWorkflowAIEnabled()
  const [showGeneratePopup, setShowGeneratePopup] = useState(
    workflowsStore.loadShowNewWorkflowAIPopup() && !isCloning && !isFromTemplate
  )
  const [templateKey, setTemplateKey] = useState(0)
  const [headline, setHeadline] = useState(DEFAULT_HEADLINE)
  const [_submitName, setSubmitName] = useState(DEFAULT_SUBMIT)
  const materializeGenerationRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearOutcome(NEW_OUTCOME_KEY)
    }
  }, [])

  // Make /v1/llm_models project-aware for this page so backend applies project.default_model.
  useEffect(() => {
    let cancelled = false
    let restoreSharedLists: (() => void) | null = null

    const applyProjectScopedModels = async () => {
      // Backend resolves project by "name" (e.g. zoo_2) even though param is called project_id.
      const projectName =
        (selectedProject as any)?.name ??
        (selectedProject as any)?.slug ??
        (selectedProject as any)?.key

      if (!projectName) return

      const models = await appInfoStore.getProjectLLMModels(projectName)
      if (cancelled) return

      const { llmModels, llmRouters } = appInfoStore
      restoreSharedLists = () => {
        appInfoStore.llmModels = llmModels
        appInfoStore.llmRouters = llmRouters
        // After a page refresh the project's list can arrive before the shared ones.
        if (!llmModels.length) appInfoStore.getLLMModels()
      }

      // Override global lists so workflow editor uses correct default model.
      appInfoStore.llmModels = models.filter((model) => !model.isRouter)
      appInfoStore.llmRouters = appInfoStore.projectLlmRouters[projectName] ?? []
    }

    applyProjectScopedModels()

    return () => {
      cancelled = true
      // Restore to avoid affecting other pages.
      restoreSharedLists?.()
    }
  }, [selectedProject])

  useEffect(() => {
    const controller = new AbortController()

    const resetPlaceholderState = () => {
      setShowPlaceholderPopup(false)
      setPendingTemplateData(null)
      setPlaceholders([])
      setPlaceholderError(null)
    }

    const fetchData = async () => {
      resetPlaceholderState()
      setTemplate(null)
      setLoading(true)

      try {
        if (isCloning && id) {
          resetPlaceholderState()
          setHeadline(CLONE_HEADLINE)
          setSubmitName(CLONE_SUBMIT)

          const data = await workflowsStore.getWorkflow(id)
          if (controller.signal.aborted) return
          setTemplate(toCloneTemplate(data))
          setLoading(false)
        } else if (isFromTemplate && slug) {
          setHeadline(FROM_TEMPLATE_HEADLINE)
          setSubmitName(DEFAULT_SUBMIT)

          const data = await workflowsStore.getWorkflowTemplateBySlug(slug, controller.signal)
          if (controller.signal.aborted) return
          if (data.required_variables?.length) {
            setPendingTemplateData({ ...data, name: '' })
            setPlaceholders(data.required_variables)
            setPlaceholderError(null)
            setShowPlaceholderPopup(true)
          } else {
            resetPlaceholderState()
            setTemplate({ ...data, name: '' })
            setLoading(false)
          }
        } else {
          resetPlaceholderState()
          setTemplate({
            project: selectedProject?.id || null,
          })
          setLoading(false)
        }
      } catch (error: any) {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        toaster.error('Failed to load workflow data')
        setLoading(false)
      }
    }

    fetchData()
    return () => {
      controller.abort()
      materializeGenerationRef.current += 1
    }
  }, [isCloning, isFromTemplate, id, slug])

  const handleSave = async () => {
    if (!formRef.current || createdRef.current) return

    const validation = formRef.current.validateWorkflow()

    if (!validation?.isValid) {
      formRef.current.triggerValidation()
      return
    }

    await formRef.current.save(false)
  }

  const handleSaveAndRun = async () => {
    if (!formRef.current || createdRef.current) return

    const validation = formRef.current.validateWorkflow()

    if (!validation?.isValid) {
      formRef.current.triggerValidation()
      return
    }

    await formRef.current.save(true)
  }

  const handleGenerated = (data: GenerateWorkflowResponse) => {
    const { workflow_config } = data
    const yaml_config =
      workflow_config.yaml_config ??
      serialize({ states: workflow_config.states ?? [], assistants: workflow_config.assistants })
    setTemplate({ ...workflow_config, yaml_config })
    setTemplateKey((k) => k + 1)
  }

  const handlePlaceholderSubmit = async (values: Record<string, string>) => {
    if (!pendingTemplateData || !slug) return
    materializeGenerationRef.current += 1
    const generation = materializeGenerationRef.current
    try {
      const seed = await workflowsStore.materializeWorkflowTemplate(slug, values)
      if (generation !== materializeGenerationRef.current) return
      if (typeof seed?.yaml_config !== 'string' || seed.yaml_config === '') {
        throw new Error('Failed to materialize template')
      }
      setPlaceholderError(null)
      setTemplate({ ...pendingTemplateData, ...seed, name: '' })
      setTemplateKey((k) => k + 1)
      setShowPlaceholderPopup(false)
      setLoading(false)
    } catch (error: any) {
      if (generation !== materializeGenerationRef.current) return
      const message = error?.parsedError?.message || 'Failed to materialize template'
      toaster.error(message)
      setPlaceholderError(message)
    }
  }

  const handlePlaceholderCancel = () => {
    materializeGenerationRef.current += 1
    setShowPlaceholderPopup(false)
    setPlaceholderError(null)
    if (history.stack.length > 1) {
      goBackWorkflows()
    } else {
      router.push({ name: WORKFLOWS_ALL })
    }
  }

  const onBack = () => {
    if (history.stack.length > 1) {
      goBackWorkflows()
    } else {
      router.push({ name: WORKFLOWS_ALL })
    }
  }

  // Leaves the finished create page for the created workflow's edit page, keeping the author's work.
  const replaceWithEditPage = (workflowId: string) => {
    unblockTransition()
    router.replace({ name: EDIT_WORKFLOW, params: { id: workflowId } })
    blockTransition()
  }

  const handleExecutionPopupHide = () => {
    setShowExecutionPopup(false)
    // Starting a run also hides the popup, and the popup moves the route on by itself; only a plain
    // close is ours to handle. `onStart` follows `onHide` in the same tick.
    queueMicrotask(() => {
      if (runStartedRef.current || !mountedRef.current) return
      replaceWithEditPage(createdWorkflowId)
    })
  }

  const submit = async (
    values: any,
    shouldOpenExecution = false
  ): Promise<WorkflowSubmitOutcome> => {
    try {
      beginSave()

      const response = await workflowsStore.createWorkflow(
        { ...values, conversation_starters: mapConversationStarters(values.conversation_starters) },
        ERROR_FORMAT_JSON,
        true
      )
      if (!mountedRef.current) return 'navigated'

      // Created on the server from here on: a second Save would make a duplicate, whatever the body says.
      createdRef.current = true
      setIsCreated(true)

      const { readable, body } = await readJsonBody(response)
      const createdId = (body as any)?.data?.id
      const parsed = parseContractOutcome(body)
      const hasWarnings = hasSaveWarnings(parsed)

      if (createdId === undefined && (!readable || hasWarnings || shouldOpenExecution)) {
        // Without the id there is no edit page to hand findings to and no workflow to run.
        toaster.info(UNREADABLE_CREATE_RESULT_MESSAGE)
        goBackWorkflows()
        return 'navigated'
      }

      if (hasWarnings) {
        // The edit page shows the single "saved with warnings" toast once it has taken the outcome over.
        notifyAboutWarnings({ warnings: parsed.otherWarnings }, { prefixSaved: true })
        applyOutcome(parsed, 'created', createdId)
        handOverIssues(createdId, parsed.issues)
        // Restores the unsaved-changes guard for the edit page after the replace.
        replaceWithEditPage(createdId)
        return 'navigated'
      }

      toaster.info('Workflow has been created successfully!')
      // Slots whose integration is left to whoever runs the workflow do not block the save, but the
      // author should know they depend on each user's own setup — on creation as well as on update.
      notifyAboutWarnings({ warnings: parsed.otherWarnings }, { prefixSaved: true })

      if (shouldOpenExecution) {
        setCreatedWorkflowId(createdId)
        setShowExecutionPopup(true)
        return 'stayed'
      }
      if (isFromTemplate) {
        router.push({ name: WORKFLOWS_MY })
      } else {
        goBackWorkflows()
      }
      return 'navigated'
    } catch (error: any) {
      if (!mountedRef.current) return 'navigated'
      showSaveFailure(error)
      return 'error'
    }
  }

  return (
    <div className="flex h-full">
      <Sidebar title="Workflows" description="Browse and run available AI-powered workflows">
        <WorkflowsNavigation />
      </Sidebar>

      <PageLayout
        showBack
        limitWidth={false}
        isLoading={loading}
        title={headline}
        onBack={onBack}
        childrenClassName="px-0"
        rightContent={
          <div className="flex gap-5">
            <Button type="secondary" onClick={onBack}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isChecking || isSaving || isCreated}>
              Save
            </Button>
            <Button onClick={handleSaveAndRun} disabled={isChecking || isSaving || isCreated}>
              <RunSvg /> Save and Run
            </Button>
          </div>
        }
      >
        {!loading && template != null && (
          <WorkflowForm
            key={templateKey}
            ref={formRef}
            issues={issues}
            setIssues={setIssues}
            outcomeKey="new"
            onCheck={check}
            isChecking={isChecking}
            isCheckLocked={isSaving || isCreated}
            onSubmit={submit}
            onSavingChange={setIsSaving}
            workflow={template}
            isEditing={false}
          />
        )}
      </PageLayout>

      {createdWorkflowId && (
        <WorkflowStartExecutionPopup
          isVisible={showExecutionPopup}
          onHide={handleExecutionPopupHide}
          onStart={() => {
            runStartedRef.current = true
          }}
          workflowId={createdWorkflowId}
          startHint={formRef.current?.getFormValues()?.start_hint}
        />
      )}

      {workflowAIEnabled && (
        <GenerateWorkflowPopup
          visible={showGeneratePopup}
          onHide={() => setShowGeneratePopup(false)}
          onGenerated={handleGenerated}
        />
      )}

      <WorkflowPlaceholderValuesPopup
        visible={showPlaceholderPopup}
        placeholders={placeholders}
        error={placeholderError}
        onSubmit={handlePlaceholderSubmit}
        onHide={handlePlaceholderCancel}
      />
    </div>
  )
}

export default NewWorkflowPage
