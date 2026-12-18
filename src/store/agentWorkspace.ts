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

import { MAX_FILE_SIZE_BYTES } from '@/constants'
import {
  AgentWorkspace,
  AgentWorkspaceFile,
  AgentWorkspaceFileContent,
  WorkspaceFileView,
  WorkspaceRefusal,
  WorkspaceView,
} from '@/types/entity'
import api from '@/utils/api'
import {
  parseWorkspaceRefusal,
  toWorkspaceView,
  workspaceCapabilities,
} from '@/utils/sandboxWorkspaceAdapter'
import toaster from '@/utils/toaster'
import { workspaceSupportsFiles } from '@/utils/workspaceSupportsFiles'

import { clearOldRuntimeLock, setOldRuntimeLock } from './oldRuntimeLock'
import { setChatSupportsFiles, workspaceSupportStore } from './workspaceSupport'

/** Endpoint paths of the workspace files, in one place */
const WORKSPACE_FILE_ENDPOINTS = {
  files: (workspaceId: string) => `v1/workspaces/${workspaceId}/files`,
}

export interface WorkspaceUploadResult {
  uploaded: string[]
  refusals: { file: string; refusal: WorkspaceRefusal }[]
  failed: string[]
  /** Files never posted because an old-runtime refusal stopped the upload */
  notUploaded: string[]
}

const EMPTY_VIEW: WorkspaceView = { sandboxBacked: false, files: [] }

interface AgentWorkspaceStoreType {
  /** Bumped by every open, conversation switch and reset: an async call from an older epoch is stale */
  epoch: number
  workspace: AgentWorkspace | null
  files: AgentWorkspaceFile[]
  /** The workspace as the UI reads it; the only source of the panel's list and actions */
  view: WorkspaceView
  selectedFilePath: string | null
  selectedFile: AgentWorkspaceFileContent | null
  selectedFilePreviewUrl: string | null
  currentConversationId: string | null
  isWorkspaceLoading: boolean
  isFilesLoading: boolean
  isUploading: boolean
  isPreviewLoading: boolean
  isDownloading: boolean
  isDownloadingAll: boolean
  isContentLoading: boolean
  contentError: string | null
  error: string | null
  openForConversation: (conversationId: string, name?: string) => Promise<void>
  listFiles: (workspaceId: string) => Promise<AgentWorkspaceFile[]>
  refetch: () => Promise<void>
  uploadFiles: (files: File[]) => Promise<WorkspaceUploadResult>
  selectFile: (filePath: string) => Promise<void>
  readFileContent: (filePath: string) => Promise<AgentWorkspaceFileContent | null>
  downloadSelectedFile: () => Promise<boolean>
  downloadAllFiles: () => Promise<boolean>
  reset: () => void
}

const isWorkspaceLookupMiss = (error: any) => {
  return error?.status === 400 || error?.status === 404
}

const getErrorMessage = (error: any, fallback: string) => {
  return error?.parsedError?.message ?? error?.message ?? fallback
}

const IMAGE_PREVIEWABLE_EXTENSIONS = [
  'apng',
  'avif',
  'bmp',
  'gif',
  'ico',
  'jpeg',
  'jpg',
  'png',
  'svg',
  'webp',
] as const

const getFileExtension = (path: string) => {
  return path.split('.').pop()?.toLowerCase() ?? ''
}

const isPreviewableImage = (filePath: string, mimeType?: string | null) => {
  return (
    mimeType?.toLowerCase().startsWith('image/') ??
    IMAGE_PREVIEWABLE_EXTENSIONS.includes(
      getFileExtension(filePath) as (typeof IMAGE_PREVIEWABLE_EXTENSIONS)[number]
    )
  )
}

const revokePreviewUrl = (previewUrl: string | null) => {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl)
  }
}

// Each list request takes the next id; only the newest one may commit
let latestListRequest = 0

/** Drops the open file: its content, its preview and any preview still loading for it */
const clearSelection = (store: AgentWorkspaceStoreType) => {
  revokePreviewUrl(store.selectedFilePreviewUrl)
  store.selectedFilePath = null
  store.selectedFile = null
  store.selectedFilePreviewUrl = null
  store.isPreviewLoading = false
}

/** An upload is stale once the popup was reset, or another chat or workspace is open */
const isUploadStale = (
  store: AgentWorkspaceStoreType,
  epoch: number,
  conversationId: string,
  workspaceId: string
) =>
  store.epoch !== epoch ||
  store.currentConversationId !== conversationId ||
  store.workspace?.id !== workspaceId

/** A refused file is listed with its reason; any other failure is listed by name only */
const recordUploadFailure = (
  result: WorkspaceUploadResult,
  file: string,
  refusal: WorkspaceRefusal | null
) => {
  if (refusal) result.refusals.push({ file, refusal })
  else result.failed.push(file)
}

/** Every in-flight call belongs to an epoch that has ended, so no flag may stay set */
const clearBusyFlags = (store: AgentWorkspaceStoreType) => {
  store.isWorkspaceLoading = false
  store.isFilesLoading = false
  store.isUploading = false
  store.isPreviewLoading = false
  store.isDownloading = false
  store.isDownloadingAll = false
  store.isContentLoading = false
}

/** The record of an open path in a view, when the view holds it */
const recordAt = (view: WorkspaceView, path: string | null): WorkspaceFileView | undefined =>
  path ? view.files.find((file) => file.path === path) : undefined

/** A changed version or checksum at the same path: the content shown is no longer the content on the server */
const contentChanged = (previous: WorkspaceFileView, next: WorkspaceFileView): boolean =>
  previous.version !== next.version || previous.checksum !== next.checksum

/** Each content request takes the next id; only the newest one may commit, so an older one resolving last changes nothing */
let latestPreviewRequest = 0

/** The object URL of an image's bytes; null for a file that is not an image; false when the file was left meanwhile */
const fetchImagePreviewUrl = async (
  workspaceId: string,
  filePath: string,
  content: AgentWorkspaceFileContent,
  isCurrent: () => boolean
): Promise<string | null | false> => {
  if (content.content || !isPreviewableImage(filePath, content.mime_type)) return null
  const response = await api.get(`v1/workspaces/${workspaceId}/files/download`, {
    params: { file_path: filePath },
    skipErrorHandling: true,
  })
  const blob = await response.blob()
  // No object URL for a blob that arrived after the file was left: nothing would ever revoke it
  if (!isCurrent()) return false
  return URL.createObjectURL(blob)
}

/**
 * Loads the content, and the image preview, of the open file. A pick (`reload` false) starts from an empty
 * preview and reports its failure to the caller. A reload keeps what is shown until the new content lands,
 * swaps the preview URL and revokes the old one, and reports its own failure once here.
 */
const loadPreview = async (
  store: AgentWorkspaceStoreType,
  workspaceId: string,
  filePath: string,
  reload: boolean
) => {
  const { epoch } = store
  latestPreviewRequest += 1
  const requestId = latestPreviewRequest
  // Still the open file of the same epoch, and no newer content request started since
  const isCurrent = () =>
    epoch === store.epoch &&
    requestId === latestPreviewRequest &&
    store.selectedFilePath === filePath

  try {
    const response = await api.get(`v1/workspaces/${workspaceId}/files/content`, {
      params: {
        file_path: filePath,
      },
      skipErrorHandling: true,
    })
    const content = (await response.json()) as AgentWorkspaceFileContent
    if (!isCurrent()) return
    store.selectedFile = content

    const previewUrl = await fetchImagePreviewUrl(workspaceId, filePath, content, isCurrent)
    if (previewUrl === false) return
    const previousUrl = store.selectedFilePreviewUrl
    store.selectedFilePreviewUrl = previewUrl
    if (previousUrl !== previewUrl) revokePreviewUrl(previousUrl)
  } catch (error: any) {
    if (!isCurrent()) return
    const message = getErrorMessage(error, 'Failed to load file preview')
    store.error = message
    toaster.error(message)
    if (!reload) throw error
  } finally {
    if (isCurrent()) store.isPreviewLoading = false
  }
}

/** Frame batches of a running turn refetch the list at most once per window */
const THROTTLED_REFETCH_WINDOW_MS = 2000

/** The open window of throttled refetches, and whether a batch inside it waits for its trailing refetch */
let refetchWindow: ReturnType<typeof setTimeout> | null = null
let refetchPending = false

/** Drops the window and the trailing refetch it was holding */
const cancelThrottledRefetch = () => {
  if (refetchWindow) clearTimeout(refetchWindow)
  refetchWindow = null
  refetchPending = false
}

/** What the workspace answered for one file: taken, or refused (`refusal` is null for any other failure) */
interface FileOutcome {
  uploaded: boolean
  refusal: WorkspaceRefusal | null
}

/** One request for one file; the file name is sent as its `file_path` and the record it answers with is not read */
const postWorkspaceFile = async (workspaceId: string, file: File): Promise<FileOutcome> => {
  const body = new FormData()
  body.append('file', file, file.name)
  body.append('file_path', file.name)
  try {
    await api.postMultipart(WORKSPACE_FILE_ENDPOINTS.files(workspaceId), body)
    return { uploaded: true, refusal: null }
  } catch (error) {
    return { uploaded: false, refusal: parseWorkspaceRefusal(error) }
  }
}

/** Books one file's outcome into the upload; true when an old runtime stops the rest of the upload */
const settleUpload = (
  result: WorkspaceUploadResult,
  conversationId: string,
  file: string,
  outcome: FileOutcome
): boolean => {
  if (outcome.uploaded) {
    result.uploaded.push(file)
    clearOldRuntimeLock(conversationId)
    return false
  }
  recordUploadFailure(result, file, outcome.refusal)
  if (outcome.refusal?.kind !== 'old_runtime') return false
  setOldRuntimeLock(conversationId)
  return true
}

/**
 * Posts the files one by one: each may be refused on its own, the conversation is re-checked before the
 * next, and an old runtime's refusal stops the upload with the rest listed as not uploaded
 */
const postInOrder = async (
  workspaceId: string,
  conversationId: string,
  files: File[],
  isStale: () => boolean,
  result: WorkspaceUploadResult
) => {
  for (const [index, file] of files.entries()) {
    if (isStale()) break
    // biome-ignore lint/performance/noAwaitInLoops: requests must run sequentially
    const outcome = await postWorkspaceFile(workspaceId, file)
    if (settleUpload(result, conversationId, file.name, outcome)) {
      result.notUploaded.push(...files.slice(index + 1).map((rest) => rest.name))
      break
    }
  }
}

/** Files over the shared limit are refused here, so no request is sent for them */
const oversizeRefusals = (files: File[]) => {
  const refusal: WorkspaceRefusal = { kind: 'size_limit', limit: MAX_FILE_SIZE_BYTES }
  return files
    .filter((file) => file.size > MAX_FILE_SIZE_BYTES)
    .map((file) => ({ file: file.name, refusal }))
}

/** Each workspace lookup takes the next id of its chat: only the newest lookup of a chat writes that chat's record */
const latestLookupRequest: Record<string, number> = {}

/**
 * Reads the workspace of a conversation without creating one, and writes the chat's support record when the answer
 * carries a boolean. `current` is true only for the newest lookup of its chat, and only while the epoch, the open
 * conversation and the open workspace are still the ones the lookup started from.
 */
const lookupWorkspace = async (store: AgentWorkspaceStoreType, chatId: string) => {
  const { epoch, currentConversationId, workspace: started } = store
  latestLookupRequest[chatId] = (latestLookupRequest[chatId] ?? 0) + 1
  const requestId = latestLookupRequest[chatId]
  const response = await api.get(`v1/workspaces/conversations/${chatId}`, {
    skipErrorHandling: true,
  })
  const workspace = (await response.json()) as AgentWorkspace
  const isNewest = requestId === latestLookupRequest[chatId]
  const supportsFiles = workspaceSupportsFiles(workspace)
  if (isNewest && supportsFiles !== undefined) setChatSupportsFiles(chatId, supportsFiles)
  const unchanged =
    epoch === store.epoch &&
    currentConversationId === store.currentConversationId &&
    started?.id === store.workspace?.id
  return { workspace, current: isNewest && unchanged }
}

export const agentWorkspaceStore = proxy<AgentWorkspaceStoreType>({
  epoch: 0,
  workspace: null,
  files: [],
  view: { ...EMPTY_VIEW, files: [] },
  selectedFilePath: null,
  selectedFile: null,
  selectedFilePreviewUrl: null,
  currentConversationId: null,
  isWorkspaceLoading: false,
  isFilesLoading: false,
  isUploading: false,
  isPreviewLoading: false,
  isDownloading: false,
  isDownloadingAll: false,
  isContentLoading: false,
  contentError: null,
  error: null,

  async openForConversation(conversationId: string, name?: string) {
    this.epoch += 1
    const { epoch } = this
    clearBusyFlags(this)
    this.isWorkspaceLoading = true
    this.error = null
    const previousConversationId = this.currentConversationId
    if (previousConversationId && previousConversationId !== conversationId) {
      this.workspace = null
      this.view = { ...EMPTY_VIEW, files: [] }
      cancelThrottledRefetch()
    }
    this.currentConversationId = conversationId
    clearSelection(this)

    try {
      let workspace: AgentWorkspace

      try {
        workspace = (await lookupWorkspace(this, conversationId)).workspace
      } catch (error: any) {
        if (!isWorkspaceLookupMiss(error)) {
          throw error
        }

        const response = await api.post(
          'v1/workspaces',
          {
            conversation_id: conversationId,
            name,
          },
          { skipErrorHandling: true }
        )
        workspace = (await response.json()) as AgentWorkspace
      }
      if (epoch !== this.epoch) return

      this.workspace = workspace
      await this.listFiles(workspace.id)
    } catch (error: any) {
      if (epoch !== this.epoch) return
      const message = getErrorMessage(error, 'Failed to open agent workspace')
      this.error = message
      toaster.error(message)
      throw error
    } finally {
      if (epoch === this.epoch) this.isWorkspaceLoading = false
    }
  },

  async listFiles(workspaceId: string) {
    const { currentConversationId: conversationId, epoch } = this
    latestListRequest += 1
    const requestId = latestListRequest
    // Stale: another epoch, a newer list, or another conversation or workspace than the one open now
    const isCurrent = () =>
      epoch === this.epoch &&
      requestId === latestListRequest &&
      this.currentConversationId === conversationId &&
      this.workspace?.id === workspaceId
    this.isFilesLoading = true
    this.error = null

    try {
      const response = await api.get(WORKSPACE_FILE_ENDPOINTS.files(workspaceId), {
        params: {
          recursive: true,
        },
        skipErrorHandling: true,
      })
      const raw: unknown = await response.json()
      const files = Array.isArray(raw) ? (raw as AgentWorkspaceFile[]) : []
      if (!isCurrent()) return files
      const selectedPath = this.selectedFilePath
      // The open file's record as it was before this list: read before the view is replaced
      const previous = recordAt(this.view, selectedPath)
      this.view = toWorkspaceView(raw, this.workspace?.source)
      this.files = files
      // A refetch that removed the open file also removes what is shown for it
      const next = recordAt(this.view, selectedPath)
      if (selectedPath && !next) {
        clearSelection(this)
      } else if (selectedPath && previous && next && contentChanged(previous, next)) {
        // The content of the open file changed at the same path: reload it, and let the reload own its failure
        loadPreview(this, workspaceId, selectedPath, true).catch(() => {})
      }
      return files
    } catch (error: any) {
      if (!isCurrent()) return []
      const message = getErrorMessage(error, 'Failed to load workspace files')
      this.error = message
      toaster.error(message)
      throw error
    } finally {
      if (isCurrent()) this.isFilesLoading = false
    }
  },

  /** Lists the open workspace again; a failed list is already reported by `listFiles` */
  async refetch() {
    const { workspace } = this
    if (!workspace) return
    try {
      await this.listFiles(workspace.id)
    } catch {
      // reported by listFiles
    }
  },

  async uploadFiles(files: File[]) {
    const { workspace } = this
    const { currentConversationId: conversationId } = this
    const result: WorkspaceUploadResult = {
      uploaded: [],
      refusals: [],
      failed: [],
      notUploaded: [],
    }
    if (!workspace || !conversationId || !workspaceCapabilities(this.view).canUpload) {
      return result
    }

    const { epoch } = this
    // The popup was reset, or another chat or workspace is open now: nothing more is sent for this upload
    const isStale = () => isUploadStale(this, epoch, conversationId, workspace.id)
    this.isUploading = true
    try {
      result.refusals.push(...oversizeRefusals(files))
      const sendable = files.filter((file) => file.size <= MAX_FILE_SIZE_BYTES)
      await postInOrder(workspace.id, conversationId, sendable, isStale, result)
      if (result.uploaded.length > 0 && !isStale()) await this.refetch()
      return result
    } finally {
      // A refresh may swap the workspace object mid-upload; only a reset or newer epoch hands the flag on
      if (this.epoch === epoch) this.isUploading = false
    }
  },

  async readFileContent(filePath: string) {
    if (!this.workspace) return null

    this.isContentLoading = true
    this.contentError = null

    try {
      const response = await api.get(`v1/workspaces/${this.workspace.id}/files/content`, {
        params: { file_path: filePath },
        skipErrorHandling: true,
      })
      return (await response.json()) as AgentWorkspaceFileContent
    } catch (error: any) {
      this.contentError = getErrorMessage(error, 'Failed to read file content')
      return null
    } finally {
      this.isContentLoading = false
    }
  },

  async selectFile(filePath: string) {
    if (!this.workspace) return

    this.selectedFilePath = filePath
    this.selectedFile = null
    revokePreviewUrl(this.selectedFilePreviewUrl)
    this.selectedFilePreviewUrl = null
    this.isPreviewLoading = true
    this.error = null

    await loadPreview(this, this.workspace.id, filePath, false)
  },

  async downloadSelectedFile() {
    if (!this.workspace || !this.selectedFilePath) return false

    const { epoch } = this
    this.isDownloading = true

    try {
      const fileName = this.selectedFilePath.split('/').pop() || undefined
      return await api.downloadFileStream(
        `v1/workspaces/${this.workspace.id}/files/download?file_path=${encodeURIComponent(
          this.selectedFilePath
        )}`,
        undefined,
        fileName
      )
    } finally {
      if (epoch === this.epoch) this.isDownloading = false
    }
  },

  async downloadAllFiles() {
    if (!this.workspace || this.isDownloadingAll) return false

    const { epoch } = this
    this.isDownloadingAll = true

    try {
      const onSuccessHeaders = (headers: Headers) => {
        const skippedCount = Number(headers.get('x-workspace-skipped-count'))
        if (skippedCount > 0 && epoch === this.epoch) {
          toaster.info(
            `${skippedCount} file(s) were skipped. See _SKIPPED_FILES.txt in the archive for details.`
          )
        }
      }

      return await api.downloadFileStream(
        `v1/workspaces/${this.workspace.id}/files/download-all`,
        undefined,
        'workspace-files.zip',
        onSuccessHeaders
      )
    } finally {
      if (epoch === this.epoch) this.isDownloadingAll = false
    }
  },

  reset() {
    this.epoch += 1
    cancelThrottledRefetch()
    revokePreviewUrl(this.selectedFilePreviewUrl)
    this.workspace = null
    this.files = []
    this.view = { ...EMPTY_VIEW, files: [] }
    this.selectedFilePath = null
    this.selectedFile = null
    this.selectedFilePreviewUrl = null
    this.currentConversationId = null
    clearBusyFlags(this)
    this.contentError = null
    this.error = null
  },
})

/**
 * A turn's end reads the chat's support again: the record always, and the open workspace only when this chat is
 * still the open one and the lookup is current. A failed lookup changes nothing and shows nothing.
 */
const refreshSupportsFiles = async (chatId: string) => {
  try {
    const { workspace, current } = await lookupWorkspace(agentWorkspaceStore, chatId)
    if (current && agentWorkspaceStore.currentConversationId === chatId) {
      agentWorkspaceStore.workspace = workspace
    }
  } catch {
    // The chat keeps the support it had
  }
}

/**
 * Lists the files of the open workspace again, and only when `chatId` is the open chat: the one
 * place that decides it. Throttled (a turn's frame batches): a batch refetches at once unless a
 * window is open, and the batches inside the window leave one trailing refetch for its end. Unthrottled
 * (a turn's end): refetches at once and cancels the waiting trailing refetch.
 */
export const refreshWorkspaceFor = (chatId: string, { throttled }: { throttled: boolean }) => {
  // Only a chat that has a support record or an open workspace is looked up: an ordinary chat never asks
  if (
    !throttled &&
    (workspaceSupportStore.byChat[chatId] !== undefined ||
      agentWorkspaceStore.currentConversationId === chatId)
  ) {
    refreshSupportsFiles(chatId)
  }
  if (agentWorkspaceStore.currentConversationId !== chatId) return
  if (!throttled) {
    cancelThrottledRefetch()
    agentWorkspaceStore.refetch()
    return
  }
  if (refetchWindow) {
    refetchPending = true
    return
  }
  agentWorkspaceStore.refetch()
  refetchWindow = setTimeout(() => {
    refetchWindow = null
    if (!refetchPending) return
    refetchPending = false
    // A throttled trailing refetch reads no support: only a turn's end looks it up
    if (agentWorkspaceStore.currentConversationId === chatId) agentWorkspaceStore.refetch()
  }, THROTTLED_REFETCH_WINDOW_MS)
}
