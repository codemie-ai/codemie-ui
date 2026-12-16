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

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  WORKSPACE_FILE_REFUSED_TEXT,
  WORKSPACE_OLD_RUNTIME_TEXT,
  workspaceSizeLimitText,
  workspaceSyncLimitText,
} from '@/constants'
import { oldRuntimeLockStore } from '@/store/oldRuntimeLock'
import { WorkspaceView } from '@/types/entity/agentWorkspace'

import AgentWorkspaceBrowserPopup from '../AgentWorkspaceBrowserPopup'

const { mockAgentWorkspaceStore } = vi.hoisted(() => ({
  mockAgentWorkspaceStore: {
    workspace: null,
    files: [],
    view: { sandboxBacked: false, files: [] } as WorkspaceView,
    selectedFilePath: null,
    selectedFile: null,
    selectedFilePreviewUrl: null,
    currentConversationId: 'chat-123',
    epoch: 0,
    isWorkspaceLoading: false,
    isFilesLoading: false,
    isUploading: false,
    isPreviewLoading: false,
    isDownloading: false,
    error: null,
    openForConversation: vi.fn(),
    selectFile: vi.fn(),
    downloadSelectedFile: vi.fn(),
    uploadFiles: vi.fn(),
  },
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
}))

vi.mock('@/store/agentWorkspace', () => ({
  agentWorkspaceStore: mockAgentWorkspaceStore,
}))

const { mockCodeMinionsEnabled } = vi.hoisted(() => ({ mockCodeMinionsEnabled: { value: true } }))
vi.mock('@/pages/chat/hooks/useAssistantFeatures', async (orig) => {
  const actual = await orig<typeof import('@/pages/chat/hooks/useAssistantFeatures')>()
  return { ...actual, useCodeMinionsEnabled: () => mockCodeMinionsEnabled.value }
})

const { mockPopup } = vi.hoisted(() => ({ mockPopup: { props: null as any } }))
vi.mock('@/components/Popup', () => ({
  default: (props: any) => {
    const { visible, header, children, footerContent } = props
    // The component also renders a nested confirm Popup; only the workspace popup is captured
    if (header === 'Agent workspace') mockPopup.props = props
    return visible ? (
      <div>
        <div>{header}</div>
        {children}
        {footerContent}
      </div>
    ) : null
  },
}))

vi.mock('@/components/Spinner/Spinner', () => ({
  default: () => <div>Loading</div>,
}))

const sandboxView = (files: WorkspaceView['files']): WorkspaceView => ({
  sandboxBacked: true,
  files,
})

const renderPopup = () =>
  render(<AgentWorkspaceBrowserPopup visible conversationId="chat-123" onHide={vi.fn()} />)

const listOf = () => within(screen.getByTestId('workspace-file-list'))

const sizeNotice = workspaceSizeLimitText(1048576, 'big.bin')

const uploadWith = (container: HTMLElement, names: string[]) => {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: names.map((name) => new File(['x'], name)) } })
}

describe('AgentWorkspaceBrowserPopup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAgentWorkspaceStore.view = { sandboxBacked: false, files: [] }
    mockAgentWorkspaceStore.workspace = null
    oldRuntimeLockStore.byChat = {}
    mockCodeMinionsEnabled.value = true
    mockAgentWorkspaceStore.isUploading = false
    mockAgentWorkspaceStore.isFilesLoading = false
    mockAgentWorkspaceStore.isWorkspaceLoading = false
    mockAgentWorkspaceStore.epoch = 0
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: [],
      refusals: [],
      failed: [],
      notUploaded: [],
    })
  })

  // AC7: Browse files lists workspace artifacts by their full workspace path.
  it('lists an artifact under its full workspace path', () => {
    mockAgentWorkspaceStore.view = {
      sandboxBacked: false,
      files: [{ path: 'artifacts/t1/report.csv', syncState: 'synced' }],
    }

    renderPopup()

    expect(listOf().getByText('artifacts/t1/report.csv')).toBeInTheDocument()
  })

  it('renders a non-sandbox workspace with no upload or pending elements', () => {
    mockAgentWorkspaceStore.view = {
      sandboxBacked: false,
      files: [{ path: 'a.txt', syncState: 'synced' }],
    }

    renderPopup()

    expect(screen.queryByRole('button', { name: 'Upload files' })).not.toBeInTheDocument()
    expect(screen.queryByText(/will be passed on the next turn/i)).not.toBeInTheDocument()
  })

  it('lists the records of a sandbox-backed workspace flat, in order', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'b.txt', syncState: 'synced' },
      { path: 'notes/a.txt', syncState: 'synced' },
    ])

    const { container } = renderPopup()

    const shown = Array.from(container.querySelectorAll('[data-testid="workspace-file-list"] code'))
    expect(shown.map((node) => node.textContent)).toEqual(['b.txt', 'notes/a.txt'])
  })

  it('marks only a pending record as passed on the next turn', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'pending.txt', syncState: 'pending_put' },
      { path: 'sent.txt', syncState: 'synced' },
    ])

    renderPopup()

    expect(screen.getAllByText(/will be passed on the next turn/i)).toHaveLength(1)
  })

  it('lists two records with the same path without a duplicate-key warning', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'report.md', syncState: 'synced' },
      { path: 'report.md', syncState: 'pending_put' },
    ])

    renderPopup()

    expect(screen.getAllByTitle('report.md')).toHaveLength(2)
    expect(errorSpy.mock.calls.flat().join(' ')).not.toMatch(/same key/)
    errorSpy.mockRestore()
  })

  it('marks a record waiting to be deleted on the minion as passed on the next turn', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'gone.txt', syncState: 'pending_delete' }])

    renderPopup()

    expect(screen.getByText(/will be passed on the next turn/i)).toBeInTheDocument()
  })

  it('shows neither the next-turn text for an unknown sync state nor for a synced record', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'other.txt', syncState: 'synced' },
      { path: 'unknown.txt', syncState: 'something_new' as 'synced' },
    ])

    renderPopup()

    expect(screen.queryByText(/will be passed on the next turn/i)).not.toBeInTheDocument()
  })

  it('names the sync limit and its size for a refused record that carries a limit', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      {
        path: 'big.bin',
        syncState: 'refused',
        reason: 'sync_limit',
        limitBytes: 1048576,
      },
    ])

    renderPopup()

    expect(listOf().getByText(workspaceSyncLimitText(1048576, 'big.bin'))).toBeInTheDocument()
  })

  it('names the sync limit without a size for a refused record that carries no limit', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'big.bin', syncState: 'refused', reason: 'sync_limit' },
    ])

    renderPopup()

    expect(listOf().getByText(workspaceSyncLimitText(undefined, 'big.bin'))).toBeInTheDocument()
  })

  it('shows one generic text for a refused record with a missing or unknown reason, never the raw reason', () => {
    mockAgentWorkspaceStore.view = sandboxView([
      { path: 'a.bin', syncState: 'refused' },
      { path: 'b.bin', syncState: 'refused', reason: 'disk_on_fire' },
    ])

    renderPopup()

    expect(screen.getAllByText(WORKSPACE_FILE_REFUSED_TEXT)).toHaveLength(2)
    expect(screen.queryByText(/disk_on_fire/)).not.toBeInTheDocument()
  })

  it('offers upload even when a sandbox-backed workspace is empty', () => {
    mockAgentWorkspaceStore.view = sandboxView([])

    renderPopup()

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeEnabled()
  })

  it('hides upload on a sandbox workspace while code minions is off, keeping the files and download', () => {
    mockCodeMinionsEnabled.value = false
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])

    renderPopup()

    expect(screen.queryByRole('button', { name: 'Upload files' })).not.toBeInTheDocument()
    expect(listOf().getByText('a.txt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download all workspace files' })).toBeInTheDocument()
  })

  it('keeps upload on a sandbox workspace while code minions is on', () => {
    mockCodeMinionsEnabled.value = true
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])

    renderPopup()

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeEnabled()
  })

  it('offers no edit action in any case', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])

    renderPopup()

    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument()
  })

  it('disables upload with the old-runtime text while the lock is set', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])
    oldRuntimeLockStore.byChat = { 'chat-123': true }

    renderPopup()

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeDisabled()
    expect(screen.getByText(WORKSPACE_OLD_RUNTIME_TEXT)).toBeInTheDocument()
  })

  it('locks upload up front when the workspace says the session takes no files', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])
    mockAgentWorkspaceStore.workspace = { id: 'ws-1', supports_files: false } as any

    renderPopup()

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeDisabled()
    expect(screen.getByText(WORKSPACE_OLD_RUNTIME_TEXT)).toBeInTheDocument()
  })

  it('locks upload while open when a lookup replaces the workspace with one that takes no files', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])
    mockAgentWorkspaceStore.workspace = { id: 'ws-1', supports_files: true } as any
    const { rerender } = renderPopup()
    expect(screen.getByRole('button', { name: 'Upload files' })).toBeEnabled()

    mockAgentWorkspaceStore.workspace = { id: 'ws-1', supports_files: false } as any
    rerender(<AgentWorkspaceBrowserPopup visible conversationId="chat-123" onHide={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeDisabled()
    expect(screen.getByText(WORKSPACE_OLD_RUNTIME_TEXT)).toBeInTheDocument()
  })

  it('does not apply the lock of another conversation', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])
    oldRuntimeLockStore.byChat = { 'chat-999': true }

    renderPopup()

    expect(screen.getByRole('button', { name: 'Upload files' })).toBeEnabled()
    expect(screen.queryByText(WORKSPACE_OLD_RUNTIME_TEXT)).not.toBeInTheDocument()
  })

  it('uploads the chosen files and shows the size refusal of one of them', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: [],
      refusals: [{ file: 'big.bin', refusal: { kind: 'size_limit', limit: 1048576 } }],
      failed: [],
      notUploaded: [],
    })

    const { container } = renderPopup()
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const big = new File(['x'], 'big.bin')
    fireEvent.change(input, { target: { files: [big] } })

    await waitFor(() =>
      expect(screen.getByText(workspaceSizeLimitText(1048576, 'big.bin'))).toBeInTheDocument()
    )
    expect(mockAgentWorkspaceStore.uploadFiles).toHaveBeenCalledWith([big])
  })

  it('shows no spinner and keeps the listed files while a refetch runs', () => {
    mockAgentWorkspaceStore.view = sandboxView([{ path: 'a.txt', syncState: 'synced' }])
    mockAgentWorkspaceStore.isFilesLoading = true

    renderPopup()

    expect(screen.queryByText('Loading')).not.toBeInTheDocument()
    expect(listOf().getByText('a.txt')).toBeInTheDocument()
  })

  it('clears the notices when the popup is closed and opened again', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: [],
      refusals: [{ file: 'big.bin', refusal: { kind: 'size_limit', limit: 1048576 } }],
      failed: [],
      notUploaded: [],
    })
    const { container, rerender } = renderPopup()
    uploadWith(container, ['big.bin'])
    await waitFor(() => expect(screen.getByText(sizeNotice)).toBeInTheDocument())

    rerender(
      <AgentWorkspaceBrowserPopup visible={false} conversationId="chat-123" onHide={vi.fn()} />
    )
    rerender(<AgentWorkspaceBrowserPopup visible conversationId="chat-123" onHide={vi.fn()} />)

    expect(screen.queryByText(sizeNotice)).not.toBeInTheDocument()
  })

  it('clears the notices when the conversation changes', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: [],
      refusals: [{ file: 'big.bin', refusal: { kind: 'size_limit', limit: 1048576 } }],
      failed: [],
      notUploaded: [],
    })
    const { container, rerender } = renderPopup()
    uploadWith(container, ['big.bin'])
    await waitFor(() => expect(screen.getByText(sizeNotice)).toBeInTheDocument())

    rerender(<AgentWorkspaceBrowserPopup visible conversationId="chat-999" onHide={vi.fn()} />)

    expect(screen.queryByText(sizeNotice)).not.toBeInTheDocument()
  })

  it('renders duplicate notices without a key warning', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refusal = { kind: 'size_limit' as const, limit: 1048576 }
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: [],
      refusals: [
        { file: 'big.bin', refusal },
        { file: 'big.bin', refusal },
      ],
      failed: [],
      notUploaded: [],
    })

    const { container } = renderPopup()
    uploadWith(container, ['big.bin', 'big.bin'])

    await waitFor(() => expect(screen.getAllByText(sizeNotice)).toHaveLength(2))
    const keyWarnings = errorSpy.mock.calls.filter((args) =>
      String(args[0]).includes('unique "key"')
    )
    expect(keyWarnings).toHaveLength(0)
    errorSpy.mockRestore()
  })

  it('lists the file the old runtime refused and the files not sent after it as not uploaded', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockResolvedValue({
      uploaded: ['a.txt'],
      refusals: [{ file: 'b.txt', refusal: { kind: 'old_runtime' } }],
      failed: [],
      notUploaded: ['c.txt'],
    })

    const { container } = renderPopup()
    uploadWith(container, ['a.txt', 'b.txt', 'c.txt'])

    await waitFor(() => expect(screen.getByText('c.txt was not uploaded.')).toBeInTheDocument())
    expect(screen.getByText(WORKSPACE_OLD_RUNTIME_TEXT)).toBeInTheDocument()
  })

  it('shows a failed notice when the upload request rejects', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockRejectedValue(new Error('Network down'))

    const { container } = renderPopup()
    uploadWith(container, ['report.csv'])

    await waitFor(() =>
      expect(screen.getByText('report.csv could not be uploaded.')).toBeInTheDocument()
    )
  })

  it('drops the notices of an upload that finished after the conversation changed', async () => {
    mockAgentWorkspaceStore.view = sandboxView([])
    mockAgentWorkspaceStore.uploadFiles.mockImplementation(async () => {
      mockAgentWorkspaceStore.epoch += 1
      return {
        uploaded: [],
        refusals: [{ file: 'big.bin', refusal: { kind: 'size_limit', limit: 1048576 } }],
        failed: [],
      }
    })

    const { container } = renderPopup()
    uploadWith(container, ['big.bin'])

    await waitFor(() => expect(mockAgentWorkspaceStore.epoch).toBe(1))
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
    expect(screen.queryByText(sizeNotice)).not.toBeInTheDocument()
  })

  it('keeps the popup open and Close disabled while an upload runs', () => {
    mockAgentWorkspaceStore.isUploading = true
    const onHide = vi.fn()
    render(<AgentWorkspaceBrowserPopup visible conversationId="chat-123" onHide={onHide} />)

    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(mockPopup.props.dismissableMask).toBe(false)

    // Escape and the header close go through the Popup's onHide
    mockPopup.props.onHide()
    expect(onHide).not.toHaveBeenCalled()
  })

  it('closes through the parent handler once the upload has ended', () => {
    mockAgentWorkspaceStore.isUploading = false
    const onHide = vi.fn()
    render(<AgentWorkspaceBrowserPopup visible conversationId="chat-123" onHide={onHide} />)

    expect(mockPopup.props.dismissableMask).toBe(true)
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onHide).toHaveBeenCalledTimes(1)

    mockPopup.props.onHide()
    expect(onHide).toHaveBeenCalledTimes(2)
  })
})
