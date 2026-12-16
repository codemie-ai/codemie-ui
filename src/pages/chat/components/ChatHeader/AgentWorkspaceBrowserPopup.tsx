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

import { ChangeEvent, FC, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import DownloadSvg from '@/assets/icons/download.svg?react'
import ExpandSvg from '@/assets/icons/expand.svg?react'
import FileSvg from '@/assets/icons/file.svg?react'
import FolderSvg from '@/assets/icons/folder.svg?react'
import ShareSvg from '@/assets/icons/share.svg?react'
import Button from '@/components/Button'
import CodeBlock from '@/components/CodeBlock'
import { FileExtension } from '@/components/CodeBlock/fileExtensions'
import ExpandedYamlShell from '@/components/ExpandedYaml/ExpandedYamlShell'
import Markdown from '@/components/markdown/Markdown'
import Popup from '@/components/Popup'
import Spinner from '@/components/Spinner/Spinner'
import {
  WORKSPACE_OLD_RUNTIME_TEXT,
  workspaceRecordRefusalText,
  workspaceSizeLimitText,
  workspaceSyncLimitText,
} from '@/constants'
import { useCodeMinionsEnabled } from '@/pages/chat/hooks/useAssistantFeatures'
import { agentWorkspaceStore, type WorkspaceUploadResult } from '@/store/agentWorkspace'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { oldRuntimeLockStore } from '@/store/oldRuntimeLock'
import { AgentWorkspaceFileContent, WorkspaceRefusal } from '@/types/entity/agentWorkspace'
import { workspaceCapabilities } from '@/utils/sandboxWorkspaceAdapter'
import { cn } from '@/utils/utils'
import { workspaceSupportsFiles } from '@/utils/workspaceSupportsFiles'

import HostedSendDialog from './HostedSendDialog'
import {
  buildTextPreview,
  canPreviewAsImage,
  formatFileSize,
  getImagePreviewSrc,
  getPathExtension,
  getPreviewKind,
  PreviewKind,
} from './workspacePreview'
import { buildFolders, filesUnder, isHtmlPath, type SendTarget } from './workspaceTree'

interface AgentWorkspaceBrowserPopupProps {
  visible: boolean
  conversationId: string
  onHide: () => void
}

interface MarkdownPreviewProps {
  frontMatter: string | null
  body: string
  // Fill the expanded popup instead of the inline minimum height
  fill?: boolean
}

const MarkdownPreview: FC<MarkdownPreviewProps> = ({ frontMatter, body, fill }) => (
  <div
    data-testid="workspace-preview"
    className={cn(
      'overflow-auto rounded-lg border border-border-specific-panel-outline bg-surface-base-secondary p-4 shadow-block',
      fill ? 'min-h-0 flex-1' : 'min-h-[240px]'
    )}
  >
    {frontMatter !== null && (
      <pre
        data-testid="workspace-preview-frontmatter"
        className="m-0 mb-4 whitespace-pre-wrap break-words border-b border-border-structural pb-4 font-ui-code text-xs leading-5 text-text-primary"
      >
        {frontMatter}
      </pre>
    )}
    <div data-testid="workspace-preview-markdown">
      <Markdown content={body} />
    </div>
  </div>
)

interface ImagePreviewProps {
  path: string
  file: AgentWorkspaceFileContent | null
  previewUrl: string | null
  // Fill the expanded popup instead of the inline 60vh cap
  fill?: boolean
}

const ImagePreview: FC<ImagePreviewProps> = ({ path, file, previewUrl, fill }) => (
  <div
    data-testid="workspace-preview"
    className={cn(
      'flex items-center justify-center overflow-auto rounded-lg border border-border-specific-panel-outline bg-surface-base-secondary p-4 shadow-block',
      fill ? 'min-h-0 flex-1' : 'min-h-[240px]'
    )}
  >
    <img
      data-testid="workspace-preview-image"
      src={
        previewUrl ||
        getImagePreviewSrc({
          path,
          content: file?.content ?? '',
          mimeType: file?.mime_type,
          isBinary: file?.is_binary ?? true,
        })
      }
      alt={path.split('/').pop() ?? 'Selected workspace file preview'}
      className={cn('max-w-full rounded-md object-contain', fill ? 'max-h-full' : 'max-h-[60vh]')}
    />
  </div>
)

// A file name is shown as plain text; a long one is cut here, the full path stays in the title
const MAX_DISPLAY_PATH_LENGTH = 200

const displayPath = (path: string) =>
  path.length > MAX_DISPLAY_PATH_LENGTH ? `${path.slice(0, MAX_DISPLAY_PATH_LENGTH)}...` : path

const refusalNotice = (file: string, refusal: WorkspaceRefusal): string => {
  if (refusal.kind === 'sync_limit') return workspaceSyncLimitText(refusal.limit, refusal.file)
  if (refusal.kind === 'size_limit') return workspaceSizeLimitText(refusal.limit, file)
  return WORKSPACE_OLD_RUNTIME_TEXT
}

const uploadNotices = (result: WorkspaceUploadResult): string[] => [
  ...result.refusals.map(({ file, refusal }) => refusalNotice(file, refusal)),
  ...result.failed.map((file) => `${file} could not be uploaded.`),
  ...result.notUploaded.map((file) => `${file} was not uploaded.`),
]

const AgentWorkspaceBrowserPopup: FC<AgentWorkspaceBrowserPopupProps> = ({
  visible,
  conversationId,
  onHide,
}) => {
  const {
    workspace,
    view,
    files: storedFiles,
    selectedFilePath,
    selectedFile,
    selectedFilePreviewUrl,
    isWorkspaceLoading,
    isFilesLoading,
    isUploading,
    isPreviewLoading,
    isDownloading,
    isDownloadingAll,
    error,
  } = useSnapshot(agentWorkspaceStore)
  const { byChat: oldRuntimeLocks } = useSnapshot(oldRuntimeLockStore)

  // Actions come only from the capabilities of the view; the list is the view's records
  const codeMinionsEnabled = useCodeMinionsEnabled()
  const capabilities = codeMinionsEnabled
    ? workspaceCapabilities(view)
    : { ...workspaceCapabilities(view), canUpload: false }
  const { files } = view
  // The session refuses file changes: a refusal already seen here, or the workspace lookup saying so up front
  const isLocked =
    Boolean(oldRuntimeLocks[conversationId]) || workspaceSupportsFiles(workspace) === false
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [notices, setNotices] = useState<string[]>([])

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (picked.length === 0) return

    const { epoch } = agentWorkspaceStore
    try {
      const result = await agentWorkspaceStore.uploadFiles(picked)
      // The popup moved on (closed, or another conversation opened) while the upload ran: its notices are stale
      if (agentWorkspaceStore.epoch !== epoch) return
      setNotices(uploadNotices(result))
    } catch {
      if (agentWorkspaceStore.epoch !== epoch) return
      setNotices(picked.map((file) => `${file.name} could not be uploaded.`))
    }
  }

  const { capabilities: hostedCapabilities, capabilitiesStatus } =
    useSnapshot(hostedApplicationsStore)
  const [sendTarget, setSendTarget] = useState<SendTarget | null>(null)
  const canSend = capabilitiesStatus === 'ready' && !!hostedCapabilities?.create
  // A file over the sync limit has no content to send, and the backend refuses it
  const sendableFiles = storedFiles
    .filter((file) => file.sync_state !== 'refused')
    .map((file) => ({ ...file }))

  useEffect(() => {
    setNotices([])
    if (!visible || !conversationId) return

    agentWorkspaceStore.openForConversation(conversationId)
    hostedApplicationsStore.ensureCapabilities()
  }, [conversationId, visible])

  const folders = useMemo(() => buildFolders([...storedFiles]), [storedFiles])
  // With sending on: root-level files first, then each folder followed by the files directly inside it.
  // Without it the list stays flat, as before hosted applications.
  const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))
  const rows = useMemo(
    () =>
      canSend
        ? [
            ...files
              .filter((file) => !file.path.includes('/'))
              .map((file) => ({ file, folder: null })),
            ...folders.flatMap((folder) => [
              { file: null, folder },
              ...files
                .filter((file) => folderOf(file.path) === folder)
                .map((file) => ({ file, folder })),
            ]),
          ]
        : files.map((file) => ({ file, folder: null })),
    [files, folders, canSend]
  )

  const sendButton = (target: SendTarget, label: string) => (
    <Button
      variant="secondary"
      aria-label={`Send ${label} to hosted applications`}
      title="Send to hosted applications"
      data-testid={`send-to-hosted-${target.kind === 'root' ? 'root' : target.path}`}
      onClick={() => setSendTarget(target)}
    >
      <ShareSvg aria-hidden="true" />
    </Button>
  )

  const selectedContent = selectedFile?.content
  const previewKind =
    !!selectedFilePath && !selectedFile?.is_binary && typeof selectedContent === 'string'
      ? getPreviewKind(selectedFilePath)
      : null

  const textPreview = useMemo(
    () => buildTextPreview(previewKind, selectedContent),
    [previewKind, selectedContent]
  )

  const isImagePreviewAvailable = canPreviewAsImage({
    path: selectedFilePath,
    hasData: !!selectedFilePreviewUrl || typeof selectedContent === 'string',
    mimeType: selectedFile?.mime_type,
  })

  const hasImagePreview = isImagePreviewAvailable && !!(selectedFilePreviewUrl || selectedContent)

  // Markdown and images expand here; text and JSON expand through their CodeBlock
  const canExpand =
    !isPreviewLoading && (textPreview ? textPreview.kind === PreviewKind.MARKDOWN : hasImagePreview)

  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    if (!canExpand || !visible) setIsExpanded(false)
  }, [canExpand, visible])

  const footerContent = (
    <div className="flex w-full justify-end">
      <Button variant="secondary" disabled={isUploading} onClick={onHide}>
        Close
      </Button>
    </div>
  )

  const renderPreview = () => {
    if (isPreviewLoading) {
      return <Spinner inline rootClassName="min-h-[240px]" className="h-5 w-5" />
    }

    if (!selectedFilePath) {
      return (
        <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-dashed border-border-structural px-6 text-center text-sm text-text-quaternary">
          Select a file from the list to see its preview.
        </div>
      )
    }

    if (textPreview?.kind === PreviewKind.MARKDOWN) {
      return <MarkdownPreview frontMatter={textPreview.frontMatter} body={textPreview.body} />
    }

    if (textPreview) {
      return (
        <div data-testid="workspace-preview">
          <CodeBlock
            text={textPreview.body}
            // Text and JSON kinds are only given to FILE_EXTENSIONS values
            language={getPathExtension(selectedFilePath) as FileExtension}
            expandable
            expandLabel={selectedFilePath}
            hideDownload
          />
        </div>
      )
    }

    if (hasImagePreview) {
      return (
        <ImagePreview
          path={selectedFilePath}
          file={selectedFile}
          previewUrl={selectedFilePreviewUrl}
        />
      )
    }

    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-dashed border-border-structural px-6 text-center text-sm text-text-quaternary">
        Preview is available for Markdown, JSON, text and source code files, and common image
        formats.
      </div>
    )
  }

  return (
    <Popup
      visible={visible}
      onHide={() => !isUploading && onHide()}
      dismissableMask={!isUploading}
      header="Agent workspace"
      footerContent={footerContent}
      isFullWidth
      className="max-w-[1100px]"
      bodyClassName="overflow-hidden"
    >
      <div className="grid h-[65vh] min-h-[420px] grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div
          data-testid="workspace-file-panel"
          className="flex min-h-0 flex-col rounded-lg border border-border-structural bg-surface-base-primary"
        >
          <div className="border-b border-border-structural px-4 py-3 text-sm font-semibold text-text-primary">
            Files
            {capabilities.canUpload && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  data-testid="workspace-upload-input"
                  onChange={handleUpload}
                />
                <Button
                  variant="secondary"
                  aria-label="Upload files"
                  disabled={isLocked || isUploading}
                  isLoading={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              aria-label="Download all workspace files"
              data-testid="workspace-download-all"
              disabled={files.length === 0 || isDownloadingAll}
              isLoading={isDownloadingAll}
              onClick={() => agentWorkspaceStore.downloadAllFiles()}
            >
              <DownloadSvg aria-hidden="true" />
              Download all
            </Button>
          </div>

          {isLocked && (
            <div className="border-b border-border-structural px-4 py-2 text-xs text-text-quaternary">
              {WORKSPACE_OLD_RUNTIME_TEXT}
            </div>
          )}
          {notices.map((notice, index) => (
            <output
              key={`${index}-${notice}`}
              className="block border-b border-border-structural px-4 py-2 text-xs text-failed-secondary"
            >
              {notice}
            </output>
          ))}

          <div
            data-testid="workspace-file-list"
            className="min-h-0 flex-1 overflow-y-auto px-2 py-2"
          >
            {/* Only while nothing is listed yet: a refetch keeps the shown files in place */}
            {(isWorkspaceLoading || isFilesLoading) && files.length === 0 && (
              <Spinner inline rootClassName="min-h-[160px]" className="h-5 w-5" />
            )}

            {!isWorkspaceLoading && !isFilesLoading && files.length === 0 && (
              <div className="px-2 py-4 text-sm text-text-quaternary">No files found.</div>
            )}

            {!isWorkspaceLoading && !isFilesLoading && canSend && (
              <div className="mb-1 flex items-center gap-2 py-1 pl-3 text-sm text-text-primary">
                <span className="min-w-0 flex-1 truncate">Workspace root</span>
                {sendButton({ kind: 'root', path: '', files: sendableFiles }, 'workspace')}
              </div>
            )}

            {rows.map(({ file, folder }, index) => {
              if (!file) {
                return (
                  <div
                    key={`folder:${folder}`}
                    className="mb-1 mt-2 flex items-center gap-2 py-1 pl-3 text-sm font-semibold text-text-primary"
                  >
                    <FolderSvg className="shrink-0 text-text-accent" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-all">{folder}</span>
                    {canSend &&
                      sendButton(
                        { kind: 'folder', path: folder, files: filesUnder(sendableFiles, folder) },
                        folder
                      )}
                  </div>
                )
              }

              const isSelected = selectedFilePath === file.path
              const sendable = sendableFiles.find((stored) => stored.path === file.path)

              return (
                // The list has no record id, and a path can appear twice (the live file and a staged same-name upload)
                <div
                  key={`${file.path}|${file.syncState}|${index}`}
                  className="mb-1 flex items-start gap-1"
                >
                  <button
                    type="button"
                    className={cn(
                      'flex min-w-0 flex-1 items-start gap-2 rounded-md border px-3 py-2 text-left text-sm transition',
                      isSelected
                        ? 'border-border-tertiary bg-surface-specific-secondary-button-hover text-text-primary'
                        : 'border-transparent bg-transparent text-text-quaternary hover:border-border-structural hover:bg-surface-base-secondary hover:text-text-primary'
                    )}
                    onClick={() => agentWorkspaceStore.selectFile(file.path)}
                    title={file.path}
                  >
                    <FileSvg className="mt-0.5 shrink-0 text-text-accent" aria-hidden="true" />
                    <span className="min-w-0">
                      <code className="break-all font-ui-code text-xs">
                        {displayPath(file.path)}
                      </code>
                      {(file.syncState === 'pending_put' ||
                        file.syncState === 'pending_delete') && (
                        <span className="block text-xs text-text-quaternary">
                          Will be passed on the next turn
                        </span>
                      )}
                      {file.syncState === 'refused' && (
                        <span className="block text-xs text-text-quaternary">
                          {workspaceRecordRefusalText(file.path, file.reason, file.limitBytes)}
                        </span>
                      )}
                    </span>
                  </button>
                  {canSend &&
                    isHtmlPath(file.path) &&
                    file.syncState !== 'refused' &&
                    sendable &&
                    sendButton({ kind: 'file', path: file.path, files: [sendable] }, file.path)}
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-lg border border-border-structural bg-surface-base-primary">
          <div className="flex items-center justify-between gap-4 border-b border-border-structural px-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-text-primary">Preview</div>
              <div className="truncate text-xs text-text-quaternary">
                {selectedFilePath ?? workspace?.name ?? 'No file selected'}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canExpand && (
                <Button
                  variant="secondary"
                  data-testid="workspace-preview-expand"
                  onClick={() => setIsExpanded(true)}
                >
                  <ExpandSvg aria-hidden="true" />
                  Expand
                </Button>
              )}
              <Button
                variant="secondary"
                aria-label="Download selected file"
                disabled={!selectedFilePath || isDownloading}
                isLoading={isDownloading}
                onClick={() => agentWorkspaceStore.downloadSelectedFile()}
              >
                <DownloadSvg aria-hidden="true" />
                Download
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {error && (
              <div className="mb-4 shrink-0 rounded-lg border border-failed-secondary bg-failed-secondary/10 px-4 py-3 text-sm text-failed-secondary">
                {error}
              </div>
            )}

            {selectedFile && (
              <div className="mb-4 grid shrink-0 grid-cols-1 gap-2 rounded-lg border border-border-structural bg-surface-base-secondary px-4 py-3 text-xs text-text-quaternary md:grid-cols-2">
                <div>Type: {selectedFile.mime_type}</div>
                <div>Version: {selectedFile.version}</div>
                <div>Size: {formatFileSize(selectedFile.size)}</div>
                <div>{selectedFile.is_binary ? 'Binary file' : 'Text file'}</div>
              </div>
            )}

            {renderPreview()}
          </div>
        </div>
      </div>

      {sendTarget && (
        <HostedSendDialog
          target={sendTarget}
          conversationId={conversationId}
          onClose={() => setSendTarget(null)}
        />
      )}

      {/* The same popup CodeBlock's Expand opens, for previews that are not code */}
      {selectedFilePath && (
        <ExpandedYamlShell
          visible={isExpanded && canExpand && visible}
          onCollapse={() => setIsExpanded(false)}
          label={selectedFilePath}
        >
          {textPreview ? (
            <MarkdownPreview frontMatter={textPreview.frontMatter} body={textPreview.body} fill />
          ) : (
            <ImagePreview
              path={selectedFilePath}
              file={selectedFile}
              previewUrl={selectedFilePreviewUrl}
              fill
            />
          )}
        </ExpandedYamlShell>
      )}
    </Popup>
  )
}

export default AgentWorkspaceBrowserPopup
