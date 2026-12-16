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

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'
import { ValidationError } from 'yup'

import { hostedRoutes } from '@/pages/applications/hosted/hostedRoutes'
import { agentWorkspaceStore } from '@/store/agentWorkspace'
import { chatsStore } from '@/store/chats'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { userStore } from '@/store/user'
import type { HostedApplication } from '@/types/entity/hostedApplication'
import {
  keepsSendKey,
  toHostedSendFailure,
  type HostedSendFailure,
  type HostedSendRequest,
} from '@/types/entity/hostedSend'
import toaster from '@/utils/toaster'

import { selectedPathsSchema, workspaceSendSchema } from './hostedSendSchema'
import { settleSendKey, unresolvedSendKey } from './workspaceSendKeys'
import {
  commonFolder,
  filesUnder,
  findSiblingReferences,
  isExcludedFromSend,
  type SendTarget,
} from './workspaceTree'

export type SendMode = 'new_app' | 'new_version'
export type FieldErrors = Partial<Record<'name' | 'description' | 'project' | 'appId', string>>

const fileName = (path: string) => path.split('/').pop() ?? path
const stripExtension = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

const mergeApps = (current: HostedApplication[] | null, items: HostedApplication[]) => {
  const known = new Set((current ?? []).map((app) => app.id))
  return [...(current ?? []), ...items.filter((app) => !known.has(app.id))]
}

/** Files the user uploaded to the chat and files the packer drops start unselected. */
const initiallyUnselected = (files: SendTarget['files'], folder: string) =>
  new Set(
    files
      .filter((file) => file.uploaded_to_chat || isExcludedFromSend(file.path, folder))
      .map((file) => file.path)
  )

export const useHostedSend = (
  initialTarget: SendTarget,
  conversationId: string,
  onClose: () => void
) => {
  const navigate = useNavigate()
  const { files, isContentLoading, contentError } = useSnapshot(agentWorkspaceStore)
  const { workspaceSend, managedApplications } = useSnapshot(hostedApplicationsStore)
  const busy = workspaceSend.loading
  const { currentChat } = useSnapshot(chatsStore)

  const [target, setTarget] = useState(initialTarget)
  const [mode, setMode] = useState<SendMode>('new_app')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [project, setProject] = useState('')
  const projectTouched = useRef(false)
  const [appId, setAppId] = useState('')
  const [apps, setApps] = useState<HostedApplication[] | null>(null)
  const [appsCursor, setAppsCursor] = useState<string | null>(null)
  const loadingApps = useRef(false)
  const [excluded, setExcluded] = useState<Set<string>>(() =>
    initiallyUnselected(initialTarget.files, initialTarget.path)
  )
  const [htmlText, setHtmlText] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState<HostedSendFailure | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const defaultName = useMemo(() => {
    if (target.kind === 'file') return stripExtension(fileName(target.path))
    if (target.kind === 'folder') return fileName(target.path)
    return currentChat?.name ?? ''
  }, [target, currentChat?.name])
  const [nameTouched, setNameTouched] = useState(false)
  const effectiveName = nameTouched ? name : defaultName

  // The first page loads when New version is chosen; later pages load on request.
  const loadApps = (cursor: string | null) => {
    if (loadingApps.current) return
    loadingApps.current = true
    hostedApplicationsStore
      .listManagedApplications(cursor)
      .then((page) => {
        if (!alive.current) return
        setApps((current) => mergeApps(current, page.items))
        setAppsCursor(page.nextCursor)
      })
      .catch(() => undefined)
      .finally(() => {
        loadingApps.current = false
      })
  }

  useEffect(() => {
    if (mode === 'new_version' && !apps) loadApps(null)
  }, [mode, apps])

  // ProjectSelector option values are project names, as is `Conversation.project`; the selector's own
  // access rules (admins see more than their memberships) decide whether the chat's project is offered.
  const chatProject = currentChat?.project
  useEffect(() => {
    if (!chatProject) return
    userStore
      .getProjects(chatProject)
      .then((options) => {
        if (alive.current && !projectTouched.current && options.some((o) => o.name === chatProject))
          setProject(chatProject)
      })
      .catch(() => undefined)
  }, [chatProject])

  // The sibling-reference scan reads the file without touching the browser's selection and preview.
  useEffect(() => {
    if (initialTarget.kind !== 'file') return
    agentWorkspaceStore
      .readFileContent(initialTarget.path)
      .then((file) => {
        if (alive.current && file && !file.is_binary && typeof file.content === 'string')
          setHtmlText(file.content)
      })
      .catch(() => undefined)
  }, [initialTarget.kind, initialTarget.path])

  const isMultiFile = target.kind !== 'file'
  const selectedPaths = isMultiFile
    ? target.files.map((file) => file.path).filter((path) => !excluded.has(path))
    : [target.path]

  const packableCount = target.files.filter(
    (file) => !isExcludedFromSend(file.path, target.path)
  ).length
  const references = useMemo(
    () =>
      target.kind === 'file' && htmlText !== null
        ? findSiblingReferences(htmlText, target.path, files)
        : [],
    [target.kind, htmlText, target.path, files]
  )
  const checkingReferences = target.kind === 'file' && isContentLoading
  const referencesCheckFailed = target.kind === 'file' && !isContentLoading && !!contentError

  // The folder that holds the page and every file it references; broader than the page's own folder
  // when a reference such as ../assets/logo.svg lives outside it.
  const pageFolder = target.path.includes('/')
    ? target.path.slice(0, target.path.lastIndexOf('/'))
    : ''
  const folderScope = commonFolder([target.path, ...references])

  const sendFolderInstead = () => {
    const folderFiles = filesUnder(files, folderScope)
    setTarget({
      kind: folderScope ? 'folder' : 'root',
      path: folderScope,
      files: folderFiles,
    })
    setExcluded(initiallyUnselected(folderFiles, folderScope))
    setNameTouched(false)
    setFailure(null)
  }

  const toggle = (path: string) =>
    setExcluded((current) => {
      const next = new Set(current)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const payload: HostedSendRequest = {
    conversation_id: conversationId,
    mode: target.kind === 'file' ? 'file' : 'folder',
    folder: target.kind === 'folder' ? target.path : '',
    paths: selectedPaths,
    ...(mode === 'new_app'
      ? { new_app: { name: effectiveName.trim(), description: description.trim(), project } }
      : { app_id: appId }),
  }
  const sendForm = {
    mode,
    paths: selectedPaths,
    appId,
    newApp: { name: effectiveName, description, project, shared: false, categories: [] },
  }
  const canConfirm = !busy && !checkingReferences && selectedPathsSchema.isValidSync(selectedPaths)

  const clearError = (field: string) => setErrors((current) => ({ ...current, [field]: undefined }))

  // Same rules as Applications -> Create application, shown inline when Send is clicked.
  const validate = () => {
    const found: FieldErrors = {}
    try {
      workspaceSendSchema.validateSync(sendForm, { abortEarly: false, context: { creating: true } })
    } catch (cause) {
      if (!(cause instanceof ValidationError)) throw cause
      cause.inner.forEach((issue) => {
        const field = issue.path?.replace(/^newApp\./, '')
        if (field && !found[field]) found[field] = issue.message
      })
    }
    setErrors(found)
    return Object.keys(found).length === 0
  }

  const send = async () => {
    if (!canConfirm || !validate()) return
    const body = JSON.stringify(payload)
    const userId = userStore.user?.userId ?? ''
    // One key per payload and user: a retry of the same values replays, an edited one is new.
    const key = await unresolvedSendKey(userId, body)
    setFailure(null)
    try {
      const result = await hostedApplicationsStore.sendWorkspaceArtifact(payload, key)
      await settleSendKey(userId, body)
      if (result.excluded?.length)
        toaster.warning(`Not included in the application: ${result.excluded.join(', ')}`)
      if (!alive.current) return
      navigate(hostedRoutes.details(result.app_id))
      onClose()
    } catch (cause) {
      if (!keepsSendKey(cause)) await settleSendKey(userId, body)
      if (alive.current) setFailure(toHostedSendFailure(cause))
    }
  }

  return {
    target,
    mode,
    setMode,
    effectiveName,
    setName: (value: string) => {
      setNameTouched(true)
      setName(value)
    },
    description,
    setDescription,
    project,
    setProject: (value: string) => {
      projectTouched.current = true
      setProject(value)
    },
    appId,
    setAppId,
    apps,
    hasMoreApps: appsCursor !== null,
    appsLoading: managedApplications.loading,
    loadMoreApps: () => loadApps(appsCursor),
    appsError: managedApplications.error,
    excluded,
    toggle,
    errors,
    clearError,
    failure,
    busy,
    canConfirm,
    isMultiFile,
    selectedPaths,
    packableCount,
    references,
    folderScope,
    pageFolder,
    checkingReferences,
    referencesCheckFailed,
    sendFolderInstead,
    send,
  }
}
